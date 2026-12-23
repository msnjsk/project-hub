"use client";

import { Link2, Plus, Server } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useApi } from "@/hooks/use-api";

import { credentialsApi, domainsApi, hostingApi, type DomainItem, type ProjectLink } from "./api";
import { SERVICE_STATUS_LABELS, SERVICE_STATUS_TONES, SERVICE_TYPE_LABELS } from "./constants";
import { CredentialCard } from "./credentials-page";
import { DomainDialog } from "./domains-page";
import { EmptyState, ExpiryBadge, formatDay, reportError } from "./shared";

/** Workspace "Hosting" tab: the services a project uses and its domains. */
export function ProjectHosting({ projectId, readOnly }: { projectId: string; readOnly: boolean }) {
  const [version, setVersion] = useState(0);
  const [linking, setLinking] = useState(false);
  const [domainDialog, setDomainDialog] = useState<{ open: boolean; domain: DomainItem | null }>({ open: false, domain: null });
  const hosting = useApi(`project-hosting:${projectId}:${version}`, () => hostingApi.forProject(projectId));
  const domains = useApi(`project-domains:${projectId}:${version}`, () => domainsApi.forProject(projectId));
  const refresh = () => setVersion((value) => value + 1);

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Hosting services</h2>
          {!readOnly && (
            <Button size="sm" variant="outline" onClick={() => setLinking(true)}>
              <Link2 className="mr-1 h-3.5 w-3.5" /> Link services
            </Button>
          )}
        </div>
        {hosting.loading && !hosting.data ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : !hosting.data?.length ? (
          <EmptyState title="No hosting linked">
            Link the servers and platforms this project runs on. Add new ones on the <Link className="text-primary hover:underline" href="/hosting">Hosting & servers</Link> page.
          </EmptyState>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {hosting.data.map(({ service, purpose }) => (
              <Link key={service.id} href={`/hosting?service=${service.id}`} className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Server className="mt-0.5 h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-sm font-semibold">{service.name}</p>
                      <p className="text-[11px] text-muted-foreground">{SERVICE_TYPE_LABELS[service.serviceType] ?? service.serviceType}{service.account ? ` · ${service.account.provider}` : ""}</p>
                    </div>
                  </div>
                  {service.expired ? <Pill tone="bg-danger/10 text-danger">Expired</Pill> : <Pill tone={SERVICE_STATUS_TONES[service.status]}>{SERVICE_STATUS_LABELS[service.status]}</Pill>}
                </div>
                {purpose && <p className="mt-2 text-[11px]">Used for: {purpose}</p>}
                <dl className="mt-2 grid grid-cols-2 gap-1 text-[11px]">
                  <div><dt className="text-muted-foreground">Domain</dt><dd>{service.domain ?? "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Renews</dt><dd className="flex items-center gap-1">{formatDay(service.renewalDate)} <ExpiryBadge state={service.renewalState} days={service.daysToRenewal} /></dd></div>
                  <div><dt className="text-muted-foreground">SSL</dt><dd><ExpiryBadge state={service.sslState} days={service.daysToSslExpiry} /></dd></div>
                  <div><dt className="text-muted-foreground">Shared with</dt><dd>{service.projects.length - 1} other project(s)</dd></div>
                </dl>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Domains & SSL</h2>
          {!readOnly && (
            <Button size="sm" variant="outline" onClick={() => setDomainDialog({ open: true, domain: null })}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Domain
            </Button>
          )}
        </div>
        {!domains.data?.length ? (
          <EmptyState title="No domains for this project" />
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {domains.data.map((domain) => (
              <li key={domain.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-xs">
                <button type="button" disabled={readOnly} className="flex-1 text-left font-semibold hover:underline disabled:no-underline" onClick={() => setDomainDialog({ open: true, domain })}>{domain.name}</button>
                <span className="text-muted-foreground">{domain.service?.name ?? ""}</span>
                <span>Domain: <ExpiryBadge state={domain.expiryState} days={domain.daysToExpiry} /></span>
                <span>SSL: <ExpiryBadge state={domain.sslState} days={domain.daysToSslExpiry} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <LinkServicesDialog open={linking} projectId={projectId} current={(hosting.data ?? []).map(({ service, purpose }) => ({ id: service.id, purpose }))} onOpenChange={setLinking} onSaved={refresh} />
      <DomainDialog open={domainDialog.open} domain={domainDialog.domain} projectId={projectId} onOpenChange={(open) => setDomainDialog((current) => ({ ...current, open }))} onSaved={refresh} />
    </div>
  );
}

function LinkServicesDialog({ open, projectId, current, onOpenChange, onSaved }: { open: boolean; projectId: string; current: ProjectLink[]; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const services = useApi(open ? "link-services:all" : null, () => hostingApi.services());
  const [links, setLinks] = useState<ProjectLink[]>(current);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setLinks(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = (id: string) => setLinks((value) => (value.some((link) => link.id === id) ? value.filter((link) => link.id !== id) : [...value, { id, purpose: null }]));
  const save = async () => {
    setBusy(true);
    try {
      await hostingApi.setForProject(projectId, links);
      toast.success("Hosting links saved");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      reportError(err, "Could not save the hosting links.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Link hosting services</DialogTitle>
          <DialogDescription>A service can be shared by several projects. Unlinking never deletes the service.</DialogDescription>
        </DialogHeader>
        {!services.data?.length ? (
          <p className="text-xs text-muted-foreground">{services.loading ? "Loading…" : "No hosting services yet. Add them on the Hosting & servers page."}</p>
        ) : (
          <ul className="space-y-2">
            {services.data.map((service) => {
              const link = links.find((item) => item.id === service.id);
              return (
                <li key={service.id} className="rounded-lg border border-border p-2">
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={Boolean(link)} onChange={() => toggle(service.id)} />
                    <span className="font-medium">{service.name}</span>
                    <span className="text-muted-foreground">{SERVICE_TYPE_LABELS[service.serviceType] ?? service.serviceType}</span>
                  </label>
                  {link && (
                    <Input
                      aria-label={`Purpose for ${service.name}`}
                      className="mt-2 h-8 text-xs"
                      placeholder="Purpose, e.g. Production API"
                      value={link.purpose ?? ""}
                      onChange={(event) => setLinks((value) => value.map((item) => (item.id === service.id ? { ...item, purpose: event.target.value || null } : item)))}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save links"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Workspace "Credentials" tab: vault references linked to the project. */
export function ProjectCredentials({ projectId }: { projectId: string }) {
  const [version, setVersion] = useState(0);
  const list = useApi(`project-credentials:${projectId}:${version}`, () => credentialsApi.forProject(projectId));
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs text-muted-foreground">References only: each card links to the item in your password vault.</p>
        <Link href="/credentials" className="text-xs font-medium text-primary hover:underline">Manage in Credentials vault →</Link>
      </div>
      {list.loading && !list.data ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : !list.data?.length ? (
        <EmptyState title="No credentials linked">Link credential references to this project from the Credentials vault.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map(({ credential, purpose }) => (
            <CredentialCard key={credential.id} credential={credential} purpose={purpose} onChanged={() => setVersion((value) => value + 1)} />
          ))}
        </div>
      )}
    </div>
  );
}
