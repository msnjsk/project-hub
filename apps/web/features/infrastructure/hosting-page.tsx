"use client";

import { ExternalLink, Plus, Search, Server, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field, orNull, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toDateInput } from "@/features/projects/api";
import { useApi } from "@/hooks/use-api";

import { hostingApi, type HostingAccount, type HostingServiceItem, type ProjectLink } from "./api";
import {
  BILLING_CYCLE_LABELS,
  BILLING_CYCLES,
  SERVICE_STATUS_LABELS,
  SERVICE_STATUS_TONES,
  SERVICE_STATUSES,
  SERVICE_TYPE_LABELS,
  SERVICE_TYPES,
  type BillingCycle,
  type ServiceStatus,
  type ServiceType,
} from "./constants";
import { HostingerSyncButton } from "./hostinger-sync";
import { EmptyState, ExpiryBadge, fieldErrors, formatDay, formatMoney, PageHeader, ProjectLinksEditor, reportError, SECRET_HINT, StatCard } from "./shared";

export function HostingPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [view, setView] = useState<"services" | "accounts">(params.get("account") ? "accounts" : "services");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [expiry, setExpiry] = useState<"expired" | "due" | null>(null);
  const [version, setVersion] = useState(0);
  const [serviceDialog, setServiceDialog] = useState<{ open: boolean; service: HostingServiceItem | null }>({ open: false, service: null });
  const [accountDialog, setAccountDialog] = useState<{ open: boolean; account: HostingAccount | null }>({ open: false, account: null });

  const overview = useApi(`hosting:overview:${version}`, hostingApi.overview);
  const services = useApi(`hosting:services:${search}:${status}:${expiry}:${version}`, () => hostingApi.services({ search, status: status ?? undefined, expiry: expiry ?? undefined }));
  const accounts = useApi(`hosting:accounts:${version}`, () => hostingApi.accounts());
  const refresh = () => setVersion((value) => value + 1);

  // Deep links from renewals: /hosting?service=<id> or ?account=<id>
  const focusService = params.get("service");
  const focusAccount = params.get("account");
  useEffect(() => {
    if (!focusService) return;
    hostingApi.service(focusService).then((service) => setServiceDialog({ open: true, service }), () => toast.error("That hosting service no longer exists."));
  }, [focusService]);
  useEffect(() => {
    if (!focusAccount || !accounts.data) return;
    const account = accounts.data.find((item) => item.id === focusAccount);
    if (account) setAccountDialog({ open: true, account });
  }, [focusAccount, accounts.data]);
  const clearFocus = () => {
    if (focusService || focusAccount) router.replace("/hosting", { scroll: false });
  };

  const stats = overview.data;
  return (
    <div>
      <PageHeader
        title="Hosting & servers"
        description="Every hosting account and service, which projects use it, and when it renews. Passwords stay in your vault: record only references here."
        actions={
          <>
            <HostingerSyncButton onSynced={refresh} />
            <Button variant="outline" size="sm" onClick={() => setAccountDialog({ open: true, account: null })}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Account
            </Button>
            <Button size="sm" onClick={() => setServiceDialog({ open: true, service: null })}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Hosting service
            </Button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Active services" value={stats?.services.active ?? "—"} hint={`${stats?.services.total ?? 0} in total`} tone="text-success" />
        <StatCard label="Expired" value={stats?.services.expired ?? "—"} hint="Renewal or SSL date passed" tone={stats?.services.expired ? "text-danger" : ""} />
        <StatCard label="Inactive" value={stats?.services.inactive ?? "—"} hint="Inactive, suspended or retired" />
        <StatCard label="Renewals in 30 days" value={stats ? stats.renewals.counts.due : "—"} hint={stats?.renewals.counts.expired ? `${stats.renewals.counts.expired} overdue` : "Hosting, SSL and domains"} tone={stats?.renewals.counts.expired ? "text-danger" : "text-warning"} />
        <StatCard label="Projects with hosting" value={stats?.projectsWithHosting ?? "—"} hint={`${stats?.accounts ?? 0} provider accounts`} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border p-0.5" role="tablist" aria-label="Hosting view">
          {(["services", "accounts"] as const).map((item) => (
            <button key={item} role="tab" aria-selected={view === item} className={`rounded-md px-3 py-1 text-xs font-medium ${view === item ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`} onClick={() => setView(item)}>
              {item === "services" ? "Services" : "Accounts"}
            </button>
          ))}
        </div>
        {view === "services" && (
          <>
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input aria-label="Search services" className="h-9 w-56 pl-7 text-xs" placeholder="Name, domain, IP…" value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
            <ChoiceSelect ariaLabel="Status" className="h-9 w-36 text-xs" value={status} onChange={setStatus} options={SERVICE_STATUSES} labels={SERVICE_STATUS_LABELS} none="Any status" />
            <ChoiceSelect ariaLabel="Expiry" className="h-9 w-40 text-xs" value={expiry} onChange={setExpiry} options={["expired", "due"] as const} labels={{ expired: "Expired", due: "Due in 30 days" }} none="Any expiry" />
          </>
        )}
        <Link href="/renewals" className="ml-auto text-xs font-medium text-primary hover:underline">
          View all renewals →
        </Link>
      </div>

      {view === "services" ? (
        <ServicesTable services={services.data} loading={services.loading} onOpen={(service) => setServiceDialog({ open: true, service })} />
      ) : (
        <AccountsTable accounts={accounts.data} loading={accounts.loading} onOpen={(account) => setAccountDialog({ open: true, account })} />
      )}

      <ServiceDialog
        open={serviceDialog.open}
        service={serviceDialog.service}
        accounts={accounts.data ?? []}
        onOpenChange={(open) => {
          setServiceDialog((current) => ({ ...current, open }));
          if (!open) clearFocus();
        }}
        onSaved={refresh}
      />
      <AccountDialog
        open={accountDialog.open}
        account={accountDialog.account}
        onOpenChange={(open) => {
          setAccountDialog((current) => ({ ...current, open }));
          if (!open) clearFocus();
        }}
        onSaved={refresh}
      />
    </div>
  );
}

function ServicesTable({ services, loading, onOpen }: { services?: HostingServiceItem[]; loading: boolean; onOpen: (service: HostingServiceItem) => void }) {
  if (loading && !services) return <p className="text-xs text-muted-foreground">Loading hosting services…</p>;
  if (!services?.length) return <EmptyState title="No hosting services">Add a server, platform or hosting plan, then link the projects that use it.</EmptyState>;
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-border text-[11px] text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Service</th>
            <th className="px-3 py-2 font-medium">Provider</th>
            <th className="px-3 py-2 font-medium">Projects</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Renewal</th>
            <th className="px-3 py-2 font-medium">SSL</th>
            <th className="px-3 py-2 text-right font-medium">Cost</th>
          </tr>
        </thead>
        <tbody>
          {services.map((service) => (
            <tr key={service.id} className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/40" onClick={() => onOpen(service)}>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <Server className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <div>
                    <button type="button" className="font-semibold text-foreground hover:underline" onClick={(event) => { event.stopPropagation(); onOpen(service); }}>
                      {service.name}
                    </button>
                    <p className="text-[11px] text-muted-foreground">
                      {SERVICE_TYPE_LABELS[service.serviceType] ?? service.serviceType}
                      {service.domain ? ` · ${service.domain}` : ""}
                      {service.serverIp ? ` · ${service.serverIp}` : ""}
                    </p>
                  </div>
                </div>
              </td>
              <td className="px-3 py-2.5 text-muted-foreground">{service.account?.provider ?? "—"}</td>
              <td className="px-3 py-2.5">
                <div className="flex flex-wrap gap-1">
                  {service.projects.length ? service.projects.map((link) => <Pill key={link.projectId} tone="bg-primary/8 text-primary">{link.project.projectCode}</Pill>) : <span className="text-muted-foreground">Unlinked</span>}
                </div>
              </td>
              <td className="px-3 py-2.5">
                {service.expired ? <Pill tone="bg-danger/10 text-danger">Expired</Pill> : <Pill tone={SERVICE_STATUS_TONES[service.status]}>{SERVICE_STATUS_LABELS[service.status]}</Pill>}
              </td>
              <td className="px-3 py-2.5">
                <div className="space-y-0.5">
                  <p>{formatDay(service.renewalDate)}</p>
                  <ExpiryBadge state={service.renewalState} days={service.daysToRenewal} />
                </div>
              </td>
              <td className="px-3 py-2.5"><ExpiryBadge state={service.sslState} days={service.daysToSslExpiry} /></td>
              <td className="px-3 py-2.5 text-right">
                {formatMoney(service.cost, service.currency)}
                {service.billingCycle && <p className="text-[11px] text-muted-foreground">{BILLING_CYCLE_LABELS[service.billingCycle]}</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AccountsTable({ accounts, loading, onOpen }: { accounts?: HostingAccount[]; loading: boolean; onOpen: (account: HostingAccount) => void }) {
  if (loading && !accounts) return <p className="text-xs text-muted-foreground">Loading accounts…</p>;
  if (!accounts?.length) return <EmptyState title="No hosting accounts">Record the provider accounts (Hostinger, AWS, Vercel…) your services live under.</EmptyState>;
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {accounts.map((account) => (
        <button key={account.id} type="button" onClick={() => onOpen(account)} className="rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-foreground">{account.provider}</p>
              <p className="text-[11px] text-muted-foreground">{account.accountName ?? account.accountEmail ?? "—"}</p>
            </div>
            <ExpiryBadge state={account.renewalState} days={account.daysToRenewal} />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
            <div><dt className="text-muted-foreground">Plan</dt><dd>{account.plan ?? "—"}</dd></div>
            <div><dt className="text-muted-foreground">Cost</dt><dd>{formatMoney(account.cost, account.currency)}{account.billingCycle ? ` · ${BILLING_CYCLE_LABELS[account.billingCycle]}` : ""}</dd></div>
            <div><dt className="text-muted-foreground">Services</dt><dd>{account.activeServices} active / {account.services.length}</dd></div>
            <div><dt className="text-muted-foreground">Renews</dt><dd>{formatDay(account.renewalDate)}</dd></div>
          </dl>
        </button>
      ))}
    </div>
  );
}

// ── Service dialog ────────────────────────────────────────────────────────

type ServiceForm = {
  name: string;
  serviceType: ServiceType;
  hostingAccountId: string | null;
  status: ServiceStatus;
  domain: string;
  serverIp: string;
  operatingSystem: string;
  cpu: string;
  ram: string;
  storage: string;
  databaseService: string;
  dnsProvider: string;
  sslProvider: string;
  sslExpiry: string;
  backupStrategy: string;
  monitoringUrl: string;
  renewalDate: string;
  cost: string;
  currency: string;
  billingCycle: BillingCycle | null;
  notes: string;
  links: ProjectLink[];
};

const serviceForm = (service: HostingServiceItem | null): ServiceForm => ({
  name: service?.name ?? "",
  serviceType: service?.serviceType ?? "VPS",
  hostingAccountId: service?.hostingAccountId ?? null,
  status: service?.status ?? "ACTIVE",
  domain: service?.domain ?? "",
  serverIp: service?.serverIp ?? "",
  operatingSystem: service?.operatingSystem ?? "",
  cpu: service?.cpu ?? "",
  ram: service?.ram ?? "",
  storage: service?.storage ?? "",
  databaseService: service?.databaseService ?? "",
  dnsProvider: service?.dnsProvider ?? "",
  sslProvider: service?.sslProvider ?? "",
  sslExpiry: toDateInput(service?.sslExpiry ?? null),
  backupStrategy: service?.backupStrategy ?? "",
  monitoringUrl: service?.monitoringUrl ?? "",
  renewalDate: toDateInput(service?.renewalDate ?? null),
  cost: service?.cost?.toString() ?? "",
  currency: service?.currency ?? "INR",
  billingCycle: service?.billingCycle ?? null,
  notes: service?.notes ?? "",
  links: service?.projects.map((link) => ({ id: link.projectId, purpose: link.purpose })) ?? [],
});

export function ServiceDialog({ open, service, accounts, onOpenChange, onSaved }: { open: boolean; service: HostingServiceItem | null; accounts: HostingAccount[]; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<ServiceForm>(() => serviceForm(service));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(serviceForm(service));
      setErrors({});
    }
  }, [open, service]);
  const set = <K extends keyof ServiceForm>(key: K, value: ServiceForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const text = (key: keyof ServiceForm, label: string, props: { placeholder?: string; type?: string; hint?: string; span?: boolean } = {}) => (
    <Field id={`svc-${key}`} label={label} hint={props.hint} error={errors[key]} className={props.span ? "sm:col-span-2" : ""}>
      <Input id={`svc-${key}`} type={props.type ?? "text"} className="h-9 text-xs" placeholder={props.placeholder} value={form[key] as string} onChange={(event) => set(key, event.target.value as never)} />
    </Field>
  );

  const submit = async () => {
    if (!form.name.trim()) return setErrors({ name: "Give the service a name." });
    const body = {
      name: form.name.trim(),
      serviceType: form.serviceType,
      hostingAccountId: form.hostingAccountId,
      status: form.status,
      domain: orNull(form.domain),
      serverIp: orNull(form.serverIp),
      operatingSystem: orNull(form.operatingSystem),
      cpu: orNull(form.cpu),
      ram: orNull(form.ram),
      storage: orNull(form.storage),
      databaseService: orNull(form.databaseService),
      dnsProvider: orNull(form.dnsProvider),
      sslProvider: orNull(form.sslProvider),
      sslExpiry: orNull(form.sslExpiry),
      backupStrategy: orNull(form.backupStrategy),
      monitoringUrl: orNull(form.monitoringUrl),
      renewalDate: orNull(form.renewalDate),
      cost: orNull(form.cost) as never,
      currency: form.currency.trim().toUpperCase() || "INR",
      billingCycle: form.billingCycle,
      notes: orNull(form.notes),
    };
    setBusy(true);
    try {
      if (service) {
        await hostingApi.updateService(service.id, body);
        const before = service.projects.map((link) => `${link.projectId}:${link.purpose ?? ""}`).sort().join();
        const after = form.links.map((link) => `${link.id}:${link.purpose ?? ""}`).sort().join();
        if (before !== after) await hostingApi.setServiceProjects(service.id, form.links);
      } else {
        const created = await hostingApi.createService({ ...body, projectIds: form.links.map((link) => link.id) });
        if (form.links.some((link) => link.purpose)) await hostingApi.setServiceProjects(created.id, form.links);
      }
      toast.success(service ? "Hosting service saved" : `Added ${body.name}`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the hosting service.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!service || !window.confirm(`Remove "${service.name}"? Projects lose the link; domains keep their records.`)) return;
    try {
      await hostingApi.removeService(service.id);
      toast.success("Hosting service removed");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      reportError(err, "Could not remove the hosting service.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{service ? "Edit hosting service" : "New hosting service"}</DialogTitle>
          <DialogDescription>{SECRET_HINT}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          {text("name", "Name", { placeholder: "e.g. Production VPS" })}
          <Field id="svc-type" label="Type">
            <ChoiceSelect id="svc-type" value={form.serviceType} onChange={(value) => set("serviceType", value ?? "OTHER")} options={SERVICE_TYPES} labels={SERVICE_TYPE_LABELS} />
          </Field>
          <Field id="svc-account" label="Provider account">
            <ChoiceSelect id="svc-account" value={form.hostingAccountId} onChange={(value) => set("hostingAccountId", value)} options={accounts.map((account) => account.id)} labels={(id) => { const account = accounts.find((item) => item.id === id); return account ? `${account.provider}${account.accountName ? ` — ${account.accountName}` : ""}` : id; }} none="No account" />
          </Field>
          <Field id="svc-status" label="Status">
            <ChoiceSelect id="svc-status" value={form.status} onChange={(value) => set("status", value ?? "ACTIVE")} options={SERVICE_STATUSES} labels={SERVICE_STATUS_LABELS} />
          </Field>
          {text("domain", "Primary domain", { placeholder: "app.example.com" })}
          {text("serverIp", "Server IP")}
          {text("operatingSystem", "Operating system", { placeholder: "Ubuntu 24.04" })}
          {text("databaseService", "Database service", { placeholder: "PostgreSQL 17" })}
          <div className="grid grid-cols-3 gap-2 sm:col-span-2">
            {text("cpu", "CPU", { placeholder: "2 vCPU" })}
            {text("ram", "RAM", { placeholder: "8 GB" })}
            {text("storage", "Storage", { placeholder: "100 GB NVMe" })}
          </div>
          {text("dnsProvider", "DNS provider")}
          {text("sslProvider", "SSL provider", { placeholder: "Let's Encrypt" })}
          {text("sslExpiry", "SSL expiry", { type: "date" })}
          {text("renewalDate", "Renewal date", { type: "date" })}
          <div className="grid grid-cols-[1fr_80px] gap-2">
            {text("cost", "Cost", { placeholder: "0.00" })}
            {text("currency", "Currency")}
          </div>
          <Field id="svc-cycle" label="Billing cycle">
            <ChoiceSelect id="svc-cycle" value={form.billingCycle} onChange={(value) => set("billingCycle", value)} options={BILLING_CYCLES} labels={BILLING_CYCLE_LABELS} none="Not set" />
          </Field>
          {text("monitoringUrl", "Monitoring URL", { placeholder: "https://status.example.com", span: true })}
          <Field id="svc-backup" label="Backup strategy" error={errors.backupStrategy} className="sm:col-span-2">
            <Textarea id="svc-backup" rows={2} className="text-xs" value={form.backupStrategy} onChange={(event) => set("backupStrategy", event.target.value)} />
          </Field>
          <Field id="svc-notes" label="Notes" error={errors.notes} className="sm:col-span-2">
            <Textarea id="svc-notes" rows={3} className="text-xs" value={form.notes} onChange={(event) => set("notes", event.target.value)} />
          </Field>
          <Field id="svc-projects" label="Projects using this service" className="sm:col-span-2">
            <ProjectLinksEditor value={form.links} onChange={(links) => set("links", links)} />
          </Field>
          {service?.domains && service.domains.length > 0 && (
            <div className="sm:col-span-2">
              <p className="mb-1 text-xs font-medium">Domains pointing here</p>
              <div className="flex flex-wrap gap-1.5">
                {service.domains.map((domain) => <Link key={domain.id} href={`/domains?focus=${domain.id}`} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] hover:underline">{domain.name}<ExternalLink className="h-3 w-3" /></Link>)}
              </div>
            </div>
          )}
          <DialogFooter className="sm:col-span-2">
            {service && (
              <Button type="button" variant="ghost" className="mr-auto text-danger" onClick={() => void remove()}>
                <Trash2 className="mr-1 h-3.5 w-3.5" /> Remove
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Account dialog ────────────────────────────────────────────────────────

type AccountForm = Record<"provider" | "accountName" | "accountEmail" | "accountIdentifier" | "accountReference" | "plan" | "renewalDate" | "cost" | "currency" | "notes", string> & { billingCycle: BillingCycle | null };
const accountForm = (account: HostingAccount | null): AccountForm => ({
  provider: account?.provider ?? "",
  accountName: account?.accountName ?? "",
  accountEmail: account?.accountEmail ?? "",
  accountIdentifier: account?.accountIdentifier ?? "",
  accountReference: account?.accountReference ?? "",
  plan: account?.plan ?? "",
  renewalDate: toDateInput(account?.renewalDate ?? null),
  cost: account?.cost?.toString() ?? "",
  currency: account?.currency ?? "INR",
  notes: account?.notes ?? "",
  billingCycle: account?.billingCycle ?? null,
});

function AccountDialog({ open, account, onOpenChange, onSaved }: { open: boolean; account: HostingAccount | null; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<AccountForm>(() => accountForm(account));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(accountForm(account));
      setErrors({});
    }
  }, [open, account]);
  const field = (key: Exclude<keyof AccountForm, "billingCycle">, label: string, props: { type?: string; placeholder?: string; hint?: string } = {}) => (
    <Field id={`acct-${key}`} label={label} hint={props.hint} error={errors[key]}>
      <Input id={`acct-${key}`} type={props.type ?? "text"} className="h-9 text-xs" placeholder={props.placeholder} value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} />
    </Field>
  );

  const submit = async () => {
    if (!form.provider.trim()) return setErrors({ provider: "Name the provider." });
    const body = {
      provider: form.provider.trim(),
      accountName: orNull(form.accountName),
      accountEmail: orNull(form.accountEmail),
      accountIdentifier: orNull(form.accountIdentifier),
      accountReference: orNull(form.accountReference),
      plan: orNull(form.plan),
      renewalDate: orNull(form.renewalDate),
      cost: orNull(form.cost) as never,
      currency: form.currency.trim().toUpperCase() || "INR",
      billingCycle: form.billingCycle,
      notes: orNull(form.notes),
    };
    setBusy(true);
    try {
      if (account) await hostingApi.updateAccount(account.id, body);
      else await hostingApi.createAccount(body);
      toast.success(account ? "Account saved" : `Added ${body.provider}`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the account.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!account || !window.confirm(`Remove the ${account.provider} account? Its services and domains stay, without an account.`)) return;
    try {
      await hostingApi.removeAccount(account.id);
      toast.success("Account removed");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      reportError(err, "Could not remove the account.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{account ? "Edit hosting account" : "New hosting account"}</DialogTitle>
          <DialogDescription>{SECRET_HINT}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          {field("provider", "Provider", { placeholder: "Hostinger, AWS, Vercel…" })}
          {field("accountName", "Account name")}
          {field("accountEmail", "Account email", { type: "email" })}
          {field("accountIdentifier", "Account / customer ID", { hint: "(not a secret)" })}
          {field("accountReference", "Vault item reference", { hint: "(ID or link)" })}
          {field("plan", "Plan")}
          {field("renewalDate", "Renewal date", { type: "date" })}
          <div className="grid grid-cols-[1fr_80px] gap-2">
            {field("cost", "Cost", { placeholder: "0.00" })}
            {field("currency", "Currency")}
          </div>
          <Field id="acct-cycle" label="Billing cycle">
            <ChoiceSelect id="acct-cycle" value={form.billingCycle} onChange={(value) => setForm((current) => ({ ...current, billingCycle: value }))} options={BILLING_CYCLES} labels={BILLING_CYCLE_LABELS} none="Not set" />
          </Field>
          <Field id="acct-notes" label="Notes" error={errors.notes} className="sm:col-span-2">
            <Textarea id="acct-notes" rows={3} className="text-xs" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} />
          </Field>
          <DialogFooter className="sm:col-span-2">
            {account && (
              <Button type="button" variant="ghost" className="mr-auto text-danger" onClick={() => void remove()}>
                <Trash2 className="mr-1 h-3.5 w-3.5" /> Remove
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
