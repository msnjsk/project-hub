export const SERVICE_TYPES = ["VPS", "DEDICATED_SERVER", "SHARED_HOSTING", "STATIC_SITE", "SERVERLESS", "CONTAINER", "DATABASE", "OBJECT_STORAGE", "CDN", "DNS", "EMAIL", "BACKEND_PLATFORM", "OTHER"] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];
export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  VPS: "VPS",
  DEDICATED_SERVER: "Dedicated server",
  SHARED_HOSTING: "Shared hosting",
  STATIC_SITE: "Static site",
  SERVERLESS: "Serverless",
  CONTAINER: "Container platform",
  DATABASE: "Managed database",
  OBJECT_STORAGE: "Object storage",
  CDN: "CDN",
  DNS: "DNS",
  EMAIL: "Email",
  BACKEND_PLATFORM: "Backend platform (Firebase, Supabase…)",
  OTHER: "Other",
};

export const SERVICE_STATUSES = ["ACTIVE", "INACTIVE", "SUSPENDED", "DECOMMISSIONED"] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];
export const SERVICE_STATUS_LABELS: Record<ServiceStatus, string> = { ACTIVE: "Active", INACTIVE: "Inactive", SUSPENDED: "Suspended", DECOMMISSIONED: "Decommissioned" };
export const SERVICE_STATUS_TONES: Record<ServiceStatus, string> = {
  ACTIVE: "bg-success/10 text-success",
  INACTIVE: "bg-muted text-muted-foreground",
  SUSPENDED: "bg-warning/15 text-warning",
  DECOMMISSIONED: "bg-muted text-muted-foreground line-through",
};

export const BILLING_CYCLES = ["MONTHLY", "QUARTERLY", "SEMI_ANNUAL", "ANNUAL", "ONE_TIME", "USAGE_BASED"] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];
export const BILLING_CYCLE_LABELS: Record<BillingCycle, string> = {
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  SEMI_ANNUAL: "Every 6 months",
  ANNUAL: "Yearly",
  ONE_TIME: "One-time",
  USAGE_BASED: "Usage-based",
};

export const CREDENTIAL_CATEGORIES = ["HOSTING", "DOMAIN_REGISTRAR", "SERVER_SSH", "DATABASE", "SOURCE_CONTROL", "FIREBASE", "GOOGLE_PLAY", "APPLE_DEVELOPER", "EMAIL", "API_KEY", "PAYMENT_GATEWAY", "LLM_PROVIDER", "OTHER"] as const;
export type CredentialCategory = (typeof CREDENTIAL_CATEGORIES)[number];
export const CREDENTIAL_CATEGORY_LABELS: Record<CredentialCategory, string> = {
  HOSTING: "Hosting account",
  DOMAIN_REGISTRAR: "Domain registrar",
  SERVER_SSH: "Server / SSH",
  DATABASE: "Database",
  SOURCE_CONTROL: "Source control",
  FIREBASE: "Firebase",
  GOOGLE_PLAY: "Google Play Console",
  APPLE_DEVELOPER: "Apple Developer",
  EMAIL: "Email service",
  API_KEY: "Third-party API",
  PAYMENT_GATEWAY: "Payment gateway",
  LLM_PROVIDER: "LLM provider",
  OTHER: "Other",
};

export const RENEWAL_KIND_LABELS = {
  HOSTING_ACCOUNT: "Hosting account",
  HOSTING_SERVICE: "Hosting service",
  SSL_CERTIFICATE: "SSL certificate",
  DOMAIN: "Domain",
  SUBSCRIPTION: "Subscription",
} as const;

export const EXPIRY_TONES = {
  expired: "bg-danger/10 text-danger",
  due_soon: "bg-warning/15 text-warning",
  ok: "bg-success/10 text-success",
  none: "bg-muted text-muted-foreground",
} as const;
