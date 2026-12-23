"use client";

import { formatDistanceToNow, parseISO } from "date-fns";
import { Check, Copy, KeySquare, Plug } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fieldErrors, reportError } from "@/features/infrastructure/shared";
import { useApi } from "@/hooks/use-api";
import { accessTokensApi, EXPIRY_CHOICES, mcpEndpoint, type AccessToken, type ExpiryChoice, type TokenScope } from "./api";

const SCOPES = ["READ", "WRITE"] as const;
const SCOPE_LABELS: Record<TokenScope, string> = { READ: "Read only", WRITE: "Read and write" };
const EXPIRY_LABELS: Record<ExpiryChoice, string> = { "7": "7 days", "30": "30 days", "90": "90 days", "365": "1 year", never: "Never" };
const SERVER_NAME = "projects-hub";

function CopyBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy. Select the text and copy it instead.");
    }
  };
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
        <Button type="button" size="sm" variant="ghost" className="h-6 gap-1 px-2 text-[11px]" onClick={() => void copy()} aria-label={`Copy ${label}`}>
          {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-border bg-muted px-3 py-2 font-mono text-[11px]">{text}</pre>
    </div>
  );
}

/** Ready-to-paste MCP client set-up. With a token it is filled in; otherwise it uses an environment variable. */
export function McpSetup({ token }: { token?: string }) {
  const url = mcpEndpoint();
  const header = token ? `Bearer ${token}` : "Bearer ${CPH_TOKEN}";
  const cli = `claude mcp add --transport http ${SERVER_NAME} ${url} --header "Authorization: ${header}"`;
  const json = JSON.stringify({ mcpServers: { [SERVER_NAME]: { type: "http", url, headers: { Authorization: "Bearer ${CPH_TOKEN}" } } } }, null, 2);
  return (
    <div className="space-y-3">
      <CopyBlock label="Claude Code (run once in a terminal)" text={cli} />
      <CopyBlock label="Shared .mcp.json in a project (token comes from the CPH_TOKEN environment variable)" text={json} />
      <p className="text-[11px] text-muted-foreground">
        Never commit a token. In a shared <code className="rounded bg-muted px-1">.mcp.json</code>, keep <code className="rounded bg-muted px-1">{"${CPH_TOKEN}"}</code> and set the variable on your machine. See <code className="rounded bg-muted px-1">docs/mcp.md</code> for the CLAUDE.md snippet that tells the assistant to keep the hub updated.
      </p>
    </div>
  );
}

function stateBadge(token: AccessToken) {
  const style = token.state === "ACTIVE" ? "bg-success/15 text-success" : "bg-muted text-muted-foreground";
  const label = token.state === "ACTIVE" ? "Active" : token.state === "EXPIRED" ? "Expired" : "Revoked";
  return <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${style}`}>{label}</span>;
}

const ago = (value: string | null, never: string) => (value ? formatDistanceToNow(parseISO(value), { addSuffix: true }) : never);

/** Settings section: personal access tokens and MCP connection help. */
export function AccessTokensSection() {
  const tokens = useApi("settings:access-tokens", accessTokensApi.list);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<TokenScope>("READ");
  const [expiresIn, setExpiresIn] = useState<ExpiryChoice>("90");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ name: string; token: string } | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const canWrite = tokens.data?.canWrite ?? false;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setErrors({ name: "Name the token after where you will use it, e.g. “Laptop – Claude Code”" });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const result = await accessTokensApi.create({ name: name.trim(), scope, expiresIn });
      setCreated({ name: result.name, token: result.token });
      setName("");
      await tokens.reload();
    } catch (err) {
      const fields = fieldErrors(err);
      if (Object.keys(fields).length) setErrors(fields);
      else reportError(err, "Could not create the token.");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (token: AccessToken) => {
    if (!window.confirm(`Revoke “${token.name}”? Anything using it stops working at once.`)) return;
    setRevoking(token.id);
    try {
      await accessTokensApi.revoke(token.id);
      toast.success(`Revoked “${token.name}”.`);
      await tokens.reload();
    } catch (err) {
      reportError(err, "Could not revoke the token.");
    } finally {
      setRevoking(null);
    }
  };

  return (
    <div className="space-y-5">
      {created ? (
        <div className="space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-3" role="status">
          <p className="text-xs font-semibold">Token “{created.name}” created. Copy it now: it will not be shown again.</p>
          <CopyBlock label="Access token" text={created.token} />
          <McpSetup token={created.token} />
          <Button size="sm" variant="outline" className="h-8 text-[11px]" onClick={() => setCreated(null)}>I have copied it</Button>
        </div>
      ) : null}

      <form className="grid gap-3 sm:grid-cols-[1fr_150px_120px_auto] sm:items-end" onSubmit={(event) => void submit(event)} noValidate>
        <Field id="token-name" label="Name" error={errors.name}>
          <Input id="token-name" className="h-9 text-xs" maxLength={100} placeholder="Laptop – Claude Code" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field id="token-scope" label="Access" error={errors.scope}>
          <ChoiceSelect id="token-scope" value={scope} onChange={(value) => setScope(value ?? "READ")} options={canWrite ? SCOPES : (["READ"] as const)} labels={SCOPE_LABELS} />
        </Field>
        <Field id="token-expiry" label="Expires" error={errors.expiresIn}>
          <ChoiceSelect id="token-expiry" value={expiresIn} onChange={(value) => setExpiresIn(value ?? "90")} options={EXPIRY_CHOICES} labels={EXPIRY_LABELS} />
        </Field>
        <Button type="submit" size="sm" className="h-9 gap-1" disabled={busy}><KeySquare className="size-3.5" />{busy ? "Creating…" : "Create token"}</Button>
      </form>
      <p className="-mt-3 text-[11px] text-muted-foreground">
        Read only: look up projects, tasks, documents, deployments, renewals and costs. Read and write: also create and update tasks, log work, record deployments and edit documents. Credentials are never available.
      </p>

      {tokens.error && !tokens.data ? (
        <p className="text-xs text-danger">Tokens could not be loaded: {tokens.error.message}</p>
      ) : !tokens.data ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : tokens.data.items.length === 0 ? (
        <p className="text-xs text-muted-foreground">No tokens yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Access tokens">
          {tokens.data.items.map((token) => (
            <li key={token.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-xs font-medium">
                  {token.name} {stateBadge(token)}
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{SCOPE_LABELS[token.scope]}</span>
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  <code>{token.prefix}…</code> · created {ago(token.createdAt, "")} · last used {ago(token.lastUsedAt, "never")} ·{" "}
                  {token.state === "REVOKED" ? `revoked ${ago(token.revokedAt, "")}` : token.expiresAt ? `${token.state === "EXPIRED" ? "expired" : "expires"} ${ago(token.expiresAt, "")}` : "never expires"}
                </p>
              </div>
              {token.state === "ACTIVE" ? (
                <Button size="sm" variant="outline" className="h-7 text-[11px] text-danger" disabled={revoking === token.id} onClick={() => void revoke(token)}>
                  {revoking === token.id ? "Revoking…" : "Revoke"}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {!created ? (
        <details className="rounded-lg border border-border px-3 py-2">
          <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-medium"><Plug className="size-3.5 text-primary" />Connect an MCP client</summary>
          <div className="mt-3">
            <McpSetup />
          </div>
        </details>
      ) : null}
    </div>
  );
}
