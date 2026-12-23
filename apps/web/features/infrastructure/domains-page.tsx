"use client";

import { Globe2, Link2, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field, orNull, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { projectsApi, toDateInput } from "@/features/projects/api";
import { useApi } from "@/hooks/use-api";

import { domainsApi, hostingApi, type DomainItem } from "./api";
import { HostingerSyncButton } from "./hostinger-sync";
import { EmptyState, ExpiryBadge, fieldErrors, formatDay, formatMoney, PageHeader, reportError, StatCard } from "./shared";

export function DomainsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [search, setSearch] = useState("");
  const [expiry, setExpiry] = useState<"expired" | "due" | null>(null);
  const [version, setVersion] = useState(0);
  const [dialog, setDialog] = useState<{ open: boolean; domain: DomainItem | null }>({ open: false, domain: null });
  const domains = useApi(`domains:${search}:${expiry}:${version}`, () => domainsApi.list({ search, expiry: expiry ?? undefined }));
  const all = useApi(`domains:all:${version}`, () => domainsApi.list());

  const focus = params.get("focus");
  useEffect(() => {
    if (!focus || !all.data) return;
    const domain = all.data.find((item) => item.id === focus);
    if (domain) setDialog({ open: true, domain });
  }, [focus, all.data]);

  const list = all.data ?? [];
  const [linking, setLinking] = useState(false);
  const linkProjects = async () => {
    setLinking(true);
    try {
      const { linked, unlinked } = await domainsApi.linkToProjects();
      if (linked.length) {
        toast.success(`Linked ${linked.length} domain${linked.length === 1 ? "" : "s"}`, { description: linked.map((link) => `${link.domain} → ${link.projectCode}`).join(", ") });
        setVersion((value) => value + 1);
      } else if (unlinked) {
        const example = list.find((item) => !item.projectId)?.name ?? "example.com";
        toast.info("No new links", {
          description: `${unlinked} domain${unlinked === 1 ? " has" : "s have"} no project. Set a project's production URL (for example https://${example}) and try again.`,
          duration: 8000,
        });
      } else {
        toast.info("Every domain is already linked to a project.");
      }
    } catch (error) {
      reportError(error, "Domains could not be linked.");
    } finally {
      setLinking(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Domains & SSL"
        description="Domain registrations and certificates, where each one points and when it expires. Domains link to the project whose production URL is on them."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={linkProjects} disabled={linking}>
              {linking ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Link2 className="mr-1 h-3.5 w-3.5" />} Link to projects
            </Button>
            <HostingerSyncButton onSynced={() => setVersion((value) => value + 1)} />
            <Button size="sm" onClick={() => setDialog({ open: true, domain: null })}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Domain
            </Button>
          </>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Domains" value={all.data ? list.length : "—"} />
        <StatCard label="Expired" value={all.data ? list.filter((item) => item.expiryState === "expired").length : "—"} tone="text-danger" />
        <StatCard label="Expiring in 30 days" value={all.data ? list.filter((item) => item.expiryState === "due_soon").length : "—"} tone="text-warning" />
        <StatCard label="SSL expiring or expired" value={all.data ? list.filter((item) => item.sslState === "due_soon" || item.sslState === "expired").length : "—"} tone="text-warning" />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input aria-label="Search domains" className="h-9 w-56 pl-7 text-xs" placeholder="Domain or registrar…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <ChoiceSelect ariaLabel="Expiry" className="h-9 w-44 text-xs" value={expiry} onChange={setExpiry} options={["expired", "due"] as const} labels={{ expired: "Expired (domain or SSL)", due: "Due in 30 days" }} none="Any expiry" />
      </div>

      {domains.loading && !domains.data ? (
        <p className="text-xs text-muted-foreground">Loading domains…</p>
      ) : !domains.data?.length ? (
        <EmptyState title="No domains">Add the domains your projects use to track renewal and SSL expiry.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Domain</th>
                <th className="px-3 py-2 font-medium">Project</th>
                <th className="px-3 py-2 font-medium">Points to</th>
                <th className="px-3 py-2 font-medium">Expires</th>
                <th className="px-3 py-2 font-medium">SSL</th>
                <th className="px-3 py-2 text-right font-medium">Renewal</th>
              </tr>
            </thead>
            <tbody>
              {domains.data.map((domain) => (
                <tr key={domain.id} className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/40" onClick={() => setDialog({ open: true, domain })}>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <Globe2 className="h-3.5 w-3.5 text-muted-foreground" />
                      <div>
                        <p className="font-semibold text-foreground">{domain.name}</p>
                        <p className="text-[11px] text-muted-foreground">{domain.registrar ?? "Registrar not set"}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">{domain.project ? <Pill tone="bg-primary/8 text-primary">{domain.project.projectCode}</Pill> : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">{domain.service?.name ?? "—"}</td>
                  <td className="px-3 py-2.5">
                    <p>{formatDay(domain.expiryDate)}</p>
                    <div className="flex items-center gap-1">
                      <ExpiryBadge state={domain.expiryState} days={domain.daysToExpiry} />
                      {domain.autoRenew && <Pill tone="bg-muted text-muted-foreground">Auto-renew</Pill>}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="text-[11px] text-muted-foreground">{domain.sslProvider ?? ""}</p>
                    <ExpiryBadge state={domain.sslState} days={domain.daysToSslExpiry} />
                  </td>
                  <td className="px-3 py-2.5 text-right">{formatMoney(domain.renewalCost, domain.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DomainDialog
        open={dialog.open}
        domain={dialog.domain}
        onOpenChange={(open) => {
          setDialog((current) => ({ ...current, open }));
          if (!open && focus) router.replace("/domains", { scroll: false });
        }}
        onSaved={() => setVersion((value) => value + 1)}
      />
    </div>
  );
}

type Form = Record<"name" | "registrar" | "registeredOn" | "expiryDate" | "dnsProvider" | "sslProvider" | "sslExpiry" | "renewalCost" | "currency" | "notes", string> & {
  projectId: string | null;
  hostingServiceId: string | null;
  hostingAccountId: string | null;
  autoRenew: boolean;
};

const toForm = (domain: DomainItem | null, projectId?: string): Form => ({
  name: domain?.name ?? "",
  registrar: domain?.registrar ?? "",
  registeredOn: toDateInput(domain?.registeredOn ?? null),
  expiryDate: toDateInput(domain?.expiryDate ?? null),
  dnsProvider: domain?.dnsProvider ?? "",
  sslProvider: domain?.sslProvider ?? "",
  sslExpiry: toDateInput(domain?.sslExpiry ?? null),
  renewalCost: domain?.renewalCost?.toString() ?? "",
  currency: domain?.currency ?? "INR",
  notes: domain?.notes ?? "",
  projectId: domain?.projectId ?? projectId ?? null,
  hostingServiceId: domain?.hostingServiceId ?? null,
  hostingAccountId: domain?.hostingAccountId ?? null,
  autoRenew: domain?.autoRenew ?? false,
});

export function DomainDialog({ open, domain, projectId, onOpenChange, onSaved }: { open: boolean; domain: DomainItem | null; projectId?: string; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<Form>(() => toForm(domain, projectId));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(toForm(domain, projectId));
      setErrors({});
    }
  }, [open, domain, projectId]);
  const projects = useApi(open ? "domain-dialog:projects" : null, () => projectsApi.list({ archived: "all", sort: "name", pageSize: 100 }));
  const services = useApi(open ? "domain-dialog:services" : null, () => hostingApi.services());
  const accounts = useApi(open ? "domain-dialog:accounts" : null, () => hostingApi.accounts());

  const input = (key: Exclude<keyof Form, "projectId" | "hostingServiceId" | "hostingAccountId" | "autoRenew">, label: string, props: { type?: string; placeholder?: string } = {}) => (
    <Field id={`dom-${key}`} label={label} error={errors[key]}>
      <Input id={`dom-${key}`} type={props.type ?? "text"} className="h-9 text-xs" placeholder={props.placeholder} value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} />
    </Field>
  );

  const submit = async () => {
    if (!form.name.trim()) return setErrors({ name: "Enter the domain name." });
    const body = {
      name: form.name.trim(),
      registrar: orNull(form.registrar),
      registeredOn: orNull(form.registeredOn),
      expiryDate: orNull(form.expiryDate),
      dnsProvider: orNull(form.dnsProvider),
      sslProvider: orNull(form.sslProvider),
      sslExpiry: orNull(form.sslExpiry),
      renewalCost: orNull(form.renewalCost) as never,
      currency: form.currency.trim().toUpperCase() || "INR",
      notes: orNull(form.notes),
      projectId: form.projectId,
      hostingServiceId: form.hostingServiceId,
      hostingAccountId: form.hostingAccountId,
      autoRenew: form.autoRenew,
    };
    setBusy(true);
    try {
      if (domain) await domainsApi.update(domain.id, body);
      else await domainsApi.create(body);
      toast.success(domain ? "Domain saved" : `Added ${body.name.toLowerCase()}`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the domain.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!domain || !window.confirm(`Remove ${domain.name} from the inventory?`)) return;
    try {
      await domainsApi.remove(domain.id);
      toast.success("Domain removed");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      reportError(err, "Could not remove the domain.");
    }
  };

  const projectItems = projects.data?.items ?? [];
  const serviceItems = services.data ?? [];
  const accountItems = accounts.data ?? [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{domain ? `Edit ${domain.name}` : "New domain"}</DialogTitle>
          <DialogDescription>Registrar logins belong in the vault; link them from the Credentials Vault.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          {input("name", "Domain", { placeholder: "example.com" })}
          {input("registrar", "Registrar")}
          <Field id="dom-project" label="Project">
            <ChoiceSelect id="dom-project" value={form.projectId} onChange={(value) => setForm((current) => ({ ...current, projectId: value }))} options={projectItems.map((item) => item.id)} labels={(id) => { const project = projectItems.find((item) => item.id === id); return project ? `${project.projectCode} · ${project.name}` : "Project"; }} none="No project" />
          </Field>
          <Field id="dom-service" label="Points to (hosting service)">
            <ChoiceSelect id="dom-service" value={form.hostingServiceId} onChange={(value) => setForm((current) => ({ ...current, hostingServiceId: value }))} options={serviceItems.map((item) => item.id)} labels={(id) => serviceItems.find((item) => item.id === id)?.name ?? "Service"} none="Not set" />
          </Field>
          <Field id="dom-account" label="Registered under account">
            <ChoiceSelect id="dom-account" value={form.hostingAccountId} onChange={(value) => setForm((current) => ({ ...current, hostingAccountId: value }))} options={accountItems.map((item) => item.id)} labels={(id) => { const account = accountItems.find((item) => item.id === id); return account ? `${account.provider}${account.accountName ? ` — ${account.accountName}` : ""}` : "Account"; }} none="Not set" />
          </Field>
          {input("dnsProvider", "DNS provider")}
          {input("registeredOn", "Registered on", { type: "date" })}
          {input("expiryDate", "Expires on", { type: "date" })}
          {input("sslProvider", "SSL provider")}
          {input("sslExpiry", "SSL expiry", { type: "date" })}
          <div className="grid grid-cols-[1fr_80px] gap-2">
            {input("renewalCost", "Renewal cost", { placeholder: "0.00" })}
            {input("currency", "Currency")}
          </div>
          <label className="flex items-center gap-2 self-end pb-2 text-xs">
            <Switch checked={form.autoRenew} onCheckedChange={(checked) => setForm((current) => ({ ...current, autoRenew: checked }))} aria-label="Auto-renew" />
            Auto-renew is on
          </label>
          <Field id="dom-notes" label="Notes" error={errors.notes} className="sm:col-span-2">
            <Textarea id="dom-notes" rows={3} className="text-xs" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} />
          </Field>
          <DialogFooter className="sm:col-span-2">
            {domain && (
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
