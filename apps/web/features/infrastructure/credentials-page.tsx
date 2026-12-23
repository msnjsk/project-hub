"use client";

import { CheckCircle2, ExternalLink, KeyRound, Plus, Search, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field, orNull, Pill } from "@/components/form-bits";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toDateInput } from "@/features/projects/api";
import { useApi } from "@/hooks/use-api";

import { credentialsApi, type CredentialItem, type ProjectLink } from "./api";
import { CREDENTIAL_CATEGORIES, CREDENTIAL_CATEGORY_LABELS, type CredentialCategory } from "./constants";
import { EmptyState, fieldErrors, formatDay, PageHeader, ProjectLinksEditor, reportError, SECRET_HINT, StatCard } from "./shared";

export function CredentialsPage() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CredentialCategory | null>(null);
  const [staleOnly, setStaleOnly] = useState(false);
  const [version, setVersion] = useState(0);
  const [dialog, setDialog] = useState<{ open: boolean; credential: CredentialItem | null }>({ open: false, credential: null });
  const list = useApi(`credentials:${search}:${category}:${staleOnly}:${version}`, () => credentialsApi.list({ search, category: category ?? undefined, staleDays: staleOnly ? 180 : undefined }));
  const all = useApi(`credentials:all:${version}`, () => credentialsApi.list());
  const refresh = () => setVersion((value) => value + 1);

  return (
    <div>
      <PageHeader
        title="Credentials vault"
        description="An index of where every login, key and token lives. The hub never stores the secret: it links to the item in your password vault."
        actions={
          <Button size="sm" onClick={() => setDialog({ open: true, credential: null })}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Credential reference
          </Button>
        }
      />
      <Alert className="mb-5">
        <ShieldCheck className="h-4 w-4" />
        <AlertDescription className="text-xs">Passwords, private keys and tokens are refused if pasted into any field here. Save them in Bitwarden, Vaultwarden or 1Password and record the item reference.</AlertDescription>
      </Alert>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="References" value={all.data?.length ?? "—"} />
        <StatCard label="Need verification" value={all.data ? all.data.filter((item) => item.needsVerification).length : "—"} hint="Never checked, or not in 180 days" tone="text-warning" />
        <StatCard label="Linked to projects" value={all.data ? all.data.filter((item) => item.projects.length).length : "—"} />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input aria-label="Search credentials" className="h-9 w-56 pl-7 text-xs" placeholder="Name, provider, email…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <ChoiceSelect ariaLabel="Category" className="h-9 w-48 text-xs" value={category} onChange={setCategory} options={CREDENTIAL_CATEGORIES} labels={CREDENTIAL_CATEGORY_LABELS} none="All categories" />
        <Button variant={staleOnly ? "default" : "outline"} size="sm" onClick={() => setStaleOnly((value) => !value)}>Needs verification</Button>
      </div>

      {list.loading && !list.data ? (
        <p className="text-xs text-muted-foreground">Loading credential references…</p>
      ) : !list.data?.length ? (
        <EmptyState title="No credential references">Record each login or key: its category, where it lives in the vault and which projects use it.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((credential) => (
            <CredentialCard key={credential.id} credential={credential} onOpen={() => setDialog({ open: true, credential })} onChanged={refresh} />
          ))}
        </div>
      )}
      <CredentialDialog open={dialog.open} credential={dialog.credential} onOpenChange={(open) => setDialog((current) => ({ ...current, open }))} onSaved={refresh} />
    </div>
  );
}

export function CredentialCard({ credential, onOpen, onChanged, purpose }: { credential: CredentialItem; onOpen?: () => void; onChanged: () => void; purpose?: string | null }) {
  const verify = async () => {
    try {
      await credentialsApi.verified(credential.id);
      toast.success(`Marked "${credential.name}" as verified today`);
      onChanged();
    } catch (err) {
      reportError(err, "Could not update the credential.");
    }
  };
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            {onOpen ? (
              <button type="button" className="truncate text-left text-sm font-semibold text-foreground hover:underline" onClick={onOpen}>{credential.name}</button>
            ) : (
              <p className="truncate text-sm font-semibold text-foreground">{credential.name}</p>
            )}
            <p className="text-[11px] text-muted-foreground">
              {CREDENTIAL_CATEGORY_LABELS[credential.category]}
              {credential.provider ? ` · ${credential.provider}` : ""}
            </p>
          </div>
        </div>
        {credential.needsVerification ? <Pill tone="bg-warning/15 text-warning">Verify</Pill> : <Pill tone="bg-success/10 text-success">Verified</Pill>}
      </div>
      {purpose && <p className="mt-2 text-[11px] text-foreground">Used for: {purpose}</p>}
      <dl className="mt-3 space-y-1 text-[11px]">
        <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Vault</dt><dd className="truncate">{credential.vaultProvider ?? "—"}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Account</dt><dd className="truncate">{credential.accountEmail ?? "—"}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Last verified</dt><dd>{formatDay(credential.lastVerifiedAt)}</dd></div>
      </dl>
      {credential.projects.length > 0 && !purpose && (
        <div className="mt-2 flex flex-wrap gap-1">
          {credential.projects.map((link) => <Pill key={link.projectId} tone="bg-primary/8 text-primary">{link.project.projectCode}</Pill>)}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {credential.accessUrl ? (
          <Button asChild size="sm" variant="outline" className="h-7 text-[11px]">
            <a href={credential.accessUrl} target="_blank" rel="noopener noreferrer">Open in vault <ExternalLink className="ml-1 h-3 w-3" /></a>
          </Button>
        ) : (
          credential.vaultItemReference && <span className="self-center truncate text-[11px] text-muted-foreground" title="Vault item reference">Ref: {credential.vaultItemReference}</span>
        )}
        {credential.loginUrl && (
          <Button asChild size="sm" variant="ghost" className="h-7 text-[11px]">
            <a href={credential.loginUrl} target="_blank" rel="noopener noreferrer">Login page <ExternalLink className="ml-1 h-3 w-3" /></a>
          </Button>
        )}
        <Button size="sm" variant="ghost" className="ml-auto h-7 text-[11px]" onClick={() => void verify()}>
          <CheckCircle2 className="mr-1 h-3 w-3" /> Verified today
        </Button>
      </div>
    </div>
  );
}

type Form = Record<"name" | "provider" | "loginUrl" | "accountEmail" | "vaultProvider" | "vaultItemReference" | "notes" | "lastVerifiedAt", string> & { category: CredentialCategory; links: ProjectLink[] };
const toForm = (credential: CredentialItem | null): Form => ({
  name: credential?.name ?? "",
  provider: credential?.provider ?? "",
  loginUrl: credential?.loginUrl ?? "",
  accountEmail: credential?.accountEmail ?? "",
  vaultProvider: credential?.vaultProvider ?? "Bitwarden",
  vaultItemReference: credential?.vaultItemReference ?? "",
  notes: credential?.notes ?? "",
  lastVerifiedAt: toDateInput(credential?.lastVerifiedAt ?? null),
  category: credential?.category ?? "HOSTING",
  links: credential?.projects.map((link) => ({ id: link.projectId, purpose: link.purpose })) ?? [],
});

function CredentialDialog({ open, credential, onOpenChange, onSaved }: { open: boolean; credential: CredentialItem | null; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<Form>(() => toForm(credential));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(toForm(credential));
      setErrors({});
    }
  }, [open, credential]);
  const input = (key: Exclude<keyof Form, "category" | "links" | "notes">, label: string, props: { type?: string; placeholder?: string; hint?: string } = {}) => (
    <Field id={`cred-${key}`} label={label} hint={props.hint} error={errors[key]}>
      <Input id={`cred-${key}`} type={props.type ?? "text"} autoComplete="off" className="h-9 text-xs" placeholder={props.placeholder} value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} />
    </Field>
  );

  const submit = async () => {
    if (!form.name.trim()) return setErrors({ name: "Name the credential." });
    const body = {
      name: form.name.trim(),
      category: form.category,
      provider: orNull(form.provider),
      loginUrl: orNull(form.loginUrl),
      accountEmail: orNull(form.accountEmail),
      vaultProvider: orNull(form.vaultProvider),
      vaultItemReference: orNull(form.vaultItemReference),
      notes: orNull(form.notes),
      lastVerifiedAt: orNull(form.lastVerifiedAt),
    };
    setBusy(true);
    try {
      if (credential) {
        await credentialsApi.update(credential.id, body);
        const before = credential.projects.map((link) => `${link.projectId}:${link.purpose ?? ""}`).sort().join();
        const after = form.links.map((link) => `${link.id}:${link.purpose ?? ""}`).sort().join();
        if (before !== after) await credentialsApi.setProjects(credential.id, form.links);
      } else {
        await credentialsApi.create({ ...body, projects: form.links });
      }
      toast.success(credential ? "Credential reference saved" : `Added ${body.name}`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the credential reference.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!credential || !window.confirm(`Remove the reference "${credential.name}"? The item in your vault is not touched.`)) return;
    try {
      await credentialsApi.remove(credential.id);
      toast.success("Credential reference removed");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      reportError(err, "Could not remove the credential reference.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{credential ? "Edit credential reference" : "New credential reference"}</DialogTitle>
          <DialogDescription>{SECRET_HINT}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void submit(); }} autoComplete="off">
          {input("name", "Name", { placeholder: "e.g. Hostinger — main account" })}
          <Field id="cred-category" label="Category">
            <ChoiceSelect id="cred-category" value={form.category} onChange={(value) => setForm((current) => ({ ...current, category: value ?? "OTHER" }))} options={CREDENTIAL_CATEGORIES} labels={CREDENTIAL_CATEGORY_LABELS} />
          </Field>
          {input("provider", "Provider")}
          {input("accountEmail", "Account email", { type: "email" })}
          {input("loginUrl", "Login URL", { placeholder: "https://…" })}
          {input("vaultProvider", "Vault", { placeholder: "Bitwarden, 1Password…" })}
          {input("vaultItemReference", "Vault item reference", { hint: "(item ID or link)" })}
          {input("lastVerifiedAt", "Last verified", { type: "date" })}
          <Field id="cred-notes" label="Notes" hint="(no secrets)" error={errors.notes} className="sm:col-span-2">
            <Textarea id="cred-notes" rows={3} className="text-xs" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} />
          </Field>
          <Field id="cred-projects" label="Projects using it" className="sm:col-span-2">
            <ProjectLinksEditor value={form.links} onChange={(links) => setForm((current) => ({ ...current, links }))} />
          </Field>
          <DialogFooter className="sm:col-span-2">
            {credential && (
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
