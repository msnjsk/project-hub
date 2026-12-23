import { apiFetch } from "@/services/api";

export type TokenScope = "READ" | "WRITE";
export type TokenState = "ACTIVE" | "EXPIRED" | "REVOKED";
export const EXPIRY_CHOICES = ["7", "30", "90", "365", "never"] as const;
export type ExpiryChoice = (typeof EXPIRY_CHOICES)[number];

export type AccessToken = {
  id: string;
  name: string;
  prefix: string;
  scope: TokenScope;
  state: TokenState;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export const accessTokensApi = {
  list: () => apiFetch<{ items: AccessToken[]; canWrite: boolean }>("/access-tokens"),
  /** The response is the only time the token itself is shown. */
  create: (input: { name: string; scope: TokenScope; expiresIn: ExpiryChoice }) =>
    apiFetch<AccessToken & { token: string }>("/access-tokens", { method: "POST", body: JSON.stringify(input) }),
  revoke: (id: string) => apiFetch<AccessToken>(`/access-tokens/${id}`, { method: "DELETE" }),
};

/**
 * Where MCP clients should connect. In development the web app runs on :3000
 * and the API on :4000; MCP clients talk to the API directly. Behind nginx both
 * share one origin.
 */
export function mcpEndpoint(): string {
  if (typeof window === "undefined") return "http://localhost:4000/api/mcp";
  const { protocol, hostname, port, origin } = window.location;
  return port === "3000" ? `${protocol}//${hostname}:4000/api/mcp` : `${origin}/api/mcp`;
}
