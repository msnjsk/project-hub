import { apiFetch } from "@/services/api";

import type { BillingCycle, CredentialCategory, ServiceStatus, ServiceType } from "./constants";

export type ExpiryState = "expired" | "due_soon" | "ok" | "none";
type ProjectRef = { id: string; name: string; projectCode: string; archivedAt: string | null };
export type ProjectLink = { id: string; purpose: string | null };

export type HostingAccount = {
  id: string;
  provider: string;
  accountName: string | null;
  accountEmail: string | null;
  accountIdentifier: string | null;
  accountReference: string | null;
  plan: string | null;
  billingCycle: BillingCycle | null;
  renewalDate: string | null;
  cost: number | null;
  currency: string;
  notes: string | null;
  services: { id: string; name: string; status: ServiceStatus; serviceType: string }[];
  _count: { domains: number };
  renewalState: ExpiryState;
  daysToRenewal: number | null;
  activeServices: number;
};
export type AccountInput = Partial<Omit<HostingAccount, "id" | "services" | "_count" | "renewalState" | "daysToRenewal" | "activeServices">>;

export type HostingServiceItem = {
  id: string;
  hostingAccountId: string | null;
  name: string;
  serviceType: ServiceType;
  domain: string | null;
  serverIp: string | null;
  operatingSystem: string | null;
  cpu: string | null;
  ram: string | null;
  storage: string | null;
  databaseService: string | null;
  dnsProvider: string | null;
  sslProvider: string | null;
  sslExpiry: string | null;
  backupStrategy: string | null;
  monitoringUrl: string | null;
  status: ServiceStatus;
  renewalDate: string | null;
  cost: number | null;
  currency: string;
  billingCycle: BillingCycle | null;
  notes: string | null;
  account: { id: string; provider: string; accountName: string | null } | null;
  projects: { projectId: string; purpose: string | null; project: ProjectRef }[];
  _count: { domains: number; environments: number };
  renewalState: ExpiryState;
  sslState: ExpiryState;
  daysToRenewal: number | null;
  daysToSslExpiry: number | null;
  expired: boolean;
  domains?: { id: string; name: string; expiryDate: string | null; sslExpiry: string | null; expiryState: ExpiryState; sslState: ExpiryState }[];
};
export type ServiceInput = Partial<Omit<HostingServiceItem, "id" | "account" | "projects" | "_count" | "renewalState" | "sslState" | "daysToRenewal" | "daysToSslExpiry" | "expired" | "domains">> & { projectIds?: string[] };

export type DomainItem = {
  id: string;
  name: string;
  registrar: string | null;
  hostingAccountId: string | null;
  hostingServiceId: string | null;
  projectId: string | null;
  registeredOn: string | null;
  expiryDate: string | null;
  autoRenew: boolean;
  dnsProvider: string | null;
  sslProvider: string | null;
  sslExpiry: string | null;
  renewalCost: number | null;
  currency: string;
  notes: string | null;
  account: { id: string; provider: string; accountName: string | null } | null;
  service: { id: string; name: string; status: ServiceStatus } | null;
  project: ProjectRef | null;
  expiryState: ExpiryState;
  sslState: ExpiryState;
  daysToExpiry: number | null;
  daysToSslExpiry: number | null;
};
export type DomainInput = Partial<Omit<DomainItem, "id" | "account" | "service" | "project" | "expiryState" | "sslState" | "daysToExpiry" | "daysToSslExpiry">>;

export type CredentialItem = {
  id: string;
  name: string;
  category: CredentialCategory;
  provider: string | null;
  loginUrl: string | null;
  accountEmail: string | null;
  vaultProvider: string | null;
  vaultItemReference: string | null;
  notes: string | null;
  lastVerifiedAt: string | null;
  projects: { projectId: string; purpose: string | null; project: ProjectRef }[];
  accessUrl: string | null;
  daysSinceVerified: number | null;
  needsVerification: boolean;
};
export type CredentialInput = Partial<Omit<CredentialItem, "id" | "projects" | "accessUrl" | "daysSinceVerified" | "needsVerification">> & { projects?: ProjectLink[] };

export type RenewalKind = "HOSTING_ACCOUNT" | "HOSTING_SERVICE" | "SSL_CERTIFICATE" | "DOMAIN" | "SUBSCRIPTION";
export type Renewal = {
  kind: RenewalKind;
  id: string;
  name: string;
  detail: string | null;
  date: string;
  daysLeft: number;
  state: "expired" | "due";
  reminder: number | null;
  cost: number | null;
  currency: string | null;
  autoRenew: boolean | null;
  href: string;
};
export type Renewals = { reminderDays: number[]; days: number; items: Renewal[]; counts: { expired: number; due: number; byReminder: Record<string, number> } };

export type HostingOverview = {
  services: { total: number; active: number; inactive: number; expired: number; byType: Record<string, number> };
  accounts: number;
  domains: { total: number; expired: number; sslExpired: number };
  credentials: { total: number; needsVerification: number };
  projectsWithHosting: number;
  renewals: { counts: Renewals["counts"]; next: Renewal[] };
};

const json = (body: unknown) => ({ body: JSON.stringify(body) });
const query = (params: Record<string, string | number | boolean | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
};

export const hostingApi = {
  overview: () => apiFetch<HostingOverview>("/hosting/overview"),
  accounts: (search?: string) => apiFetch<HostingAccount[]>(`/hosting/accounts${query({ search })}`),
  createAccount: (body: AccountInput) => apiFetch<HostingAccount>("/hosting/accounts", { method: "POST", ...json(body) }),
  updateAccount: (id: string, body: AccountInput) => apiFetch<HostingAccount>(`/hosting/accounts/${id}`, { method: "PATCH", ...json(body) }),
  removeAccount: (id: string) => apiFetch<void>(`/hosting/accounts/${id}`, { method: "DELETE" }),
  services: (params: { search?: string; status?: string; accountId?: string; projectId?: string; expiry?: "expired" | "due" } = {}) => apiFetch<HostingServiceItem[]>(`/hosting/services${query(params)}`),
  service: (id: string) => apiFetch<HostingServiceItem>(`/hosting/services/${id}`),
  createService: (body: ServiceInput) => apiFetch<HostingServiceItem>("/hosting/services", { method: "POST", ...json(body) }),
  updateService: (id: string, body: ServiceInput) => apiFetch<HostingServiceItem>(`/hosting/services/${id}`, { method: "PATCH", ...json(body) }),
  setServiceProjects: (id: string, links: ProjectLink[]) => apiFetch<HostingServiceItem>(`/hosting/services/${id}/projects`, { method: "PUT", ...json({ links }) }),
  removeService: (id: string) => apiFetch<void>(`/hosting/services/${id}`, { method: "DELETE" }),
  forProject: (projectId: string) => apiFetch<{ purpose: string | null; linkedAt: string; service: HostingServiceItem }[]>(`/projects/${projectId}/hosting`),
  setForProject: (projectId: string, links: ProjectLink[]) => apiFetch<{ purpose: string | null; service: HostingServiceItem }[]>(`/projects/${projectId}/hosting`, { method: "PUT", ...json({ links }) }),
};

export const domainsApi = {
  list: (params: { search?: string; projectId?: string; expiry?: "expired" | "due" } = {}) => apiFetch<DomainItem[]>(`/domains${query(params)}`),
  forProject: (projectId: string) => apiFetch<DomainItem[]>(`/projects/${projectId}/domains`),
  create: (body: DomainInput) => apiFetch<DomainItem>("/domains", { method: "POST", ...json(body) }),
  update: (id: string, body: DomainInput) => apiFetch<DomainItem>(`/domains/${id}`, { method: "PATCH", ...json(body) }),
  remove: (id: string) => apiFetch<void>(`/domains/${id}`, { method: "DELETE" }),
  /** Links domains without a project to the project whose production (or staging) URL is on them. */
  linkToProjects: () =>
    apiFetch<{ linked: { domainId: string; domain: string; projectId: string; projectCode: string }[]; unlinked: number }>("/domains/link-projects", { method: "POST" }),
};

export const credentialsApi = {
  list: (params: { search?: string; category?: string; projectId?: string; staleDays?: number } = {}) => apiFetch<CredentialItem[]>(`/credentials${query(params)}`),
  forProject: (projectId: string) => apiFetch<{ purpose: string | null; credential: CredentialItem }[]>(`/projects/${projectId}/credentials`),
  create: (body: CredentialInput) => apiFetch<CredentialItem>("/credentials", { method: "POST", ...json(body) }),
  update: (id: string, body: CredentialInput) => apiFetch<CredentialItem>(`/credentials/${id}`, { method: "PATCH", ...json(body) }),
  setProjects: (id: string, links: ProjectLink[]) => apiFetch<CredentialItem>(`/credentials/${id}/projects`, { method: "PUT", ...json({ links }) }),
  verified: (id: string) => apiFetch<CredentialItem>(`/credentials/${id}/verified`, { method: "POST" }),
  remove: (id: string) => apiFetch<void>(`/credentials/${id}`, { method: "DELETE" }),
};

export const renewalsApi = {
  upcoming: (days = 90, includeExpired = true) => apiFetch<Renewals>(`/renewals${query({ days, includeExpired })}`),
  reminders: () => apiFetch<{ days: number[]; defaults: number[] }>("/settings/renewal-reminders"),
  setReminders: (days: number[]) => apiFetch<{ days: number[] }>("/settings/renewal-reminders", { method: "PUT", ...json({ days }) }),
};
