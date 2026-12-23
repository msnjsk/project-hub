import { BadGatewayException, HttpException, HttpStatus, ServiceUnavailableException } from "@nestjs/common";

/**
 * Read-only client for the Hostinger public API (https://developers.hostinger.com).
 * It only ever sends GET requests, to that one host, so the token (which can
 * change the account) is used for reading alone. The token is never returned
 * or logged.
 */

const API = "https://developers.hostinger.com";
const TIMEOUT_MS = 20_000;
/** Waits this long at most for a 429 Retry-After before giving up. */
const MAX_RETRY_WAIT_S = 20;

export type HIpAddress = { id: number; address: string; ptr?: string | null };
export type HVirtualMachine = {
  id: number;
  subscription_id: string | null;
  data_center_id: number | null;
  plan: string | null;
  hostname: string;
  state: string;
  cpus: number;
  memory: number;
  disk: number;
  ipv4: HIpAddress[] | null;
  ipv6: HIpAddress[] | null;
  template: { id: number; name: string } | null;
  created_at: string;
};
export type HDataCenter = { id: number; name: string | null; location: string | null; city: string | null; continent: string | null };
export type HDomain = { id: number; domain: string | null; type: string; status: string; created_at: string; expires_at: string | null };
export type HDomainDetails = {
  domain: string;
  status: string;
  name_servers?: Record<string, string> | null;
  registered_at?: string | null;
  expires_at?: string | null;
};
export type HSubscription = {
  id: string;
  name: string;
  status: string;
  billing_period: number;
  billing_period_unit: string;
  currency_code: string;
  total_price: number;
  renewal_price: number;
  is_auto_renewed: boolean;
  created_at: string;
  expires_at: string | null;
  next_billing_at: string | null;
};
export type HOrder = { id: number; client_id: number; subscription_id: string | null; created_at: string; plan: { name: string } | null; status: string };
export type HWebsite = {
  domain: string | null;
  vhost_type: string | null;
  is_enabled: boolean;
  username: string | null;
  client_id: number;
  order_id: number;
  website_type: string;
  parent_domain: string | null;
};

export type HMailOrder = {
  id: string;
  status: string;
  is_trial: boolean;
  seats: number;
  domain: { id: string; name: string } | null;
  plan: { name: string; title: string } | null;
  created_at: string;
  expires_at: string | null;
};
/** Only what the sync uses from a mailbox: its address and state. Never passwords. */
export type HMailbox = { id: string; address: string; status: string };

export type HostingerSnapshot = {
  fetchedAt: string;
  virtualMachines: HVirtualMachine[];
  dataCenters: HDataCenter[];
  subscriptions: HSubscription[];
  orders: HOrder[];
  websites: HWebsite[];
  domains: HDomain[];
  domainDetails: Record<string, HDomainDetails>;
  mailOrders: HMailOrder[];
  /** Mailboxes by email order id. */
  mailboxes: Record<string, HMailbox[]>;
  warnings: string[];
};

/** At most this many per-domain detail calls in one sync (the API allows 90 requests a minute). */
export const MAX_DOMAIN_DETAILS = 50;

export class HostingerAccessError extends HttpException {}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class HostingerClient {
  constructor(
    private readonly token: string | undefined,
    private readonly fetcher: typeof fetch = fetch,
    private readonly wait: (ms: number) => Promise<void> = sleep,
  ) {}

  get configured() {
    return Boolean(this.token);
  }

  async get<T>(path: string, attempt = 0): Promise<T> {
    if (!this.token) throw new ServiceUnavailableException("Set HOSTINGER_API_TOKEN on the server to sync from Hostinger.");
    let response: Response;
    try {
      response = await this.fetcher(`${API}${path}`, {
        method: "GET",
        headers: { Accept: "application/json", Authorization: `Bearer ${this.token}`, "User-Agent": "company-project-hub-sync" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new BadGatewayException("Hostinger could not be reached. Check the server's internet connection and try again.");
    }
    if (response.ok) return (await response.json()) as T;
    if (response.status === 401) {
      throw new HostingerAccessError("Hostinger rejected HOSTINGER_API_TOKEN. Create a new token in hPanel → Profile → API and update the server setting.", HttpStatus.BAD_GATEWAY);
    }
    if (response.status === 403) {
      throw new HostingerAccessError("The Hostinger token is not allowed to read this information. Check the token's access in hPanel.", HttpStatus.BAD_GATEWAY);
    }
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after")) || 10;
      if (attempt < 2 && retryAfter <= MAX_RETRY_WAIT_S) {
        await this.wait(retryAfter * 1000);
        return this.get<T>(path, attempt + 1);
      }
      throw new HttpException(`Hostinger's rate limit is used up. Try again in about ${Math.ceil(retryAfter / 60)} minute(s).`, HttpStatus.TOO_MANY_REQUESTS);
    }
    if (response.status === 404) throw new HttpException("not-found", HttpStatus.NOT_FOUND);
    throw new BadGatewayException(`Hostinger answered with an error (${response.status}). Try again later.`);
  }

  /** Follows `meta.current_page / per_page / total` paging on endpoints that use it. */
  private async paged<T>(path: string): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; page <= 20; page++) {
      const body = await this.get<{ data: T[]; meta?: { current_page: number; per_page: number; total: number } }>(`${path}${path.includes("?") ? "&" : "?"}page=${page}&per_page=100`);
      items.push(...body.data);
      const meta = body.meta;
      if (!meta || body.data.length === 0 || meta.current_page * meta.per_page >= meta.total) break;
    }
    return items;
  }

  /** Reads everything the sync needs. A product the account does not use simply comes back empty. */
  async snapshot(): Promise<HostingerSnapshot> {
    const warnings: string[] = [];
    const optional = async <T>(label: string, load: () => Promise<T>, empty: T): Promise<T> => {
      try {
        return await load();
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() === 404) return empty;
        if (error instanceof HostingerAccessError && error.getStatus() === HttpStatus.BAD_GATEWAY && /not allowed/.test(error.message)) {
          warnings.push(`${label} could not be read with this token and were skipped.`);
          return empty;
        }
        throw error;
      }
    };

    const subscriptions = await optional("Subscriptions", () => this.get<HSubscription[]>("/api/billing/v1/subscriptions"), []);
    const virtualMachines = await optional("VPS servers", () => this.get<HVirtualMachine[]>("/api/vps/v1/virtual-machines"), []);
    const dataCenters = virtualMachines.length ? await optional("Data centres", () => this.get<HDataCenter[]>("/api/vps/v1/data-centers"), []) : [];
    const orders = await optional("Hosting plans", () => this.paged<HOrder>("/api/hosting/v1/orders"), []);
    const websites = orders.length ? await optional("Websites", () => this.paged<HWebsite>("/api/hosting/v1/websites"), []) : [];
    const domains = await optional("Domains", () => this.get<HDomain[]>("/api/domains/v1/portfolio"), []);
    const mailOrders = await optional("Business email", () => this.paged<HMailOrder>("/api/mail/v1/orders"), []);
    const mailboxes: Record<string, HMailbox[]> = {};
    for (const order of mailOrders.slice(0, 20)) {
      const boxes = await optional("Mailboxes", () => this.paged<HMailbox>(`/api/mail/v1/orders/${encodeURIComponent(order.id)}/mailboxes`), []);
      mailboxes[order.id] = boxes.map((box) => ({ id: box.id, address: box.address, status: box.status }));
    }

    const domainDetails: Record<string, HDomainDetails> = {};
    const named = domains.filter((domain) => domain.domain && domain.status !== "deleted");
    for (const domain of named.slice(0, MAX_DOMAIN_DETAILS)) {
      try {
        domainDetails[domain.domain!.toLowerCase()] = await this.get<HDomainDetails>(`/api/domains/v1/portfolio/${encodeURIComponent(domain.domain!)}`);
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS) {
          warnings.push("Hostinger's rate limit was reached while reading domain details; nameservers are missing for some domains. Sync again in a minute.");
          break;
        }
        if (!(error instanceof HttpException && error.getStatus() === 404)) throw error;
      }
    }
    if (named.length > MAX_DOMAIN_DETAILS) warnings.push(`Nameservers were read for the first ${MAX_DOMAIN_DETAILS} domains only.`);

    return { fetchedAt: new Date().toISOString(), virtualMachines, dataCenters, subscriptions, orders, websites, domains, domainDetails, mailOrders, mailboxes, warnings };
  }
}
