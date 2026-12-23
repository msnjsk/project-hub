"use client";

import { format, parseISO } from "date-fns";
import { History, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field, orNull, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { hostingApi } from "@/features/infrastructure/api";
import { EmptyState, fieldErrors, reportError } from "@/features/infrastructure/shared";
import { toDateInput } from "@/features/projects/api";
import { useApi } from "@/hooks/use-api";

import { deliveryApi, mobileApi, type BuildGuideInput, type Deployment, type DeploymentGuide, type DeploymentGuideInput, type Environment } from "./api";
import {
  BUILD_GUIDE_SECTIONS,
  DEPLOYMENT_GUIDE_SECTIONS,
  DEPLOYMENT_RESULTS,
  ENVIRONMENT_LABELS,
  ENVIRONMENTS,
  RESULT_LABELS,
  RESULT_TONES,
  type DeploymentResult,
  type EnvironmentKind,
} from "./constants";

const SECTIONS = [
  { id: "environments", label: "Environments" },
  { id: "build", label: "Build guide" },
  { id: "deploy", label: "Deployment guides" },
  { id: "history", label: "Deployment history" },
] as const;

/** Workspace "Build & deployment" tab (PRD §3.11). */
export function DeploymentPanel({ projectId, readOnly }: { projectId: string; readOnly: boolean }) {
  const [section, setSection] = useState<(typeof SECTIONS)[number]["id"]>("environments");
  return (
    <div>
      <div className="mb-4 inline-flex flex-wrap rounded-lg border border-border p-0.5" role="tablist" aria-label="Deployment sections">
        {SECTIONS.map((item) => (
          <button key={item.id} role="tab" aria-selected={section === item.id} onClick={() => setSection(item.id)} className={`rounded-md px-3 py-1 text-xs font-medium ${section === item.id ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
            {item.label}
          </button>
        ))}
      </div>
      {section === "environments" && <Environments projectId={projectId} readOnly={readOnly} />}
      {section === "build" && <BuildGuideEditor projectId={projectId} readOnly={readOnly} />}
      {section === "deploy" && <DeploymentGuides projectId={projectId} readOnly={readOnly} />}
      {section === "history" && <DeploymentHistory projectId={projectId} readOnly={readOnly} />}
    </div>
  );
}

// ── Environments ──────────────────────────────────────────────────────────

function Environments({ projectId, readOnly }: { projectId: string; readOnly: boolean }) {
  const list = useApi(`environments:${projectId}`, () => deliveryApi.environments(projectId));
  const services = useApi("environments:services", () => hostingApi.services());
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {ENVIRONMENTS.map((kind) => (
        <EnvironmentCard
          key={kind}
          kind={kind}
          projectId={projectId}
          readOnly={readOnly}
          environment={list.data?.find((item) => item.kind === kind) ?? null}
          services={(services.data ?? []).map((service) => ({ id: service.id, name: service.name }))}
          onSaved={(rows) => list.setData(rows)}
          onRemoved={() => void list.reload()}
        />
      ))}
    </div>
  );
}

function EnvironmentCard({ kind, projectId, environment, services, readOnly, onSaved, onRemoved }: { kind: EnvironmentKind; projectId: string; environment: Environment | null; services: { id: string; name: string }[]; readOnly: boolean; onSaved: (rows: Environment[]) => void; onRemoved: () => void }) {
  const blank = { baseUrl: "", variablesReference: "", branch: "", notes: "", hostingServiceId: null as string | null };
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    setForm(environment ? { baseUrl: environment.baseUrl ?? "", variablesReference: environment.variablesReference ?? "", branch: environment.branch ?? "", notes: environment.notes ?? "", hostingServiceId: environment.hostingServiceId } : blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [environment]);

  const save = async () => {
    try {
      const rows = await deliveryApi.saveEnvironment(projectId, kind, { baseUrl: orNull(form.baseUrl), variablesReference: orNull(form.variablesReference), branch: orNull(form.branch), notes: orNull(form.notes), hostingServiceId: form.hostingServiceId });
      onSaved(rows);
      setEditing(false);
      setErrors({});
      toast.success(`${ENVIRONMENT_LABELS[kind]} environment saved`);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the environment.");
    }
  };
  const remove = async () => {
    if (!window.confirm(`Remove the ${ENVIRONMENT_LABELS[kind].toLowerCase()} environment details?`)) return;
    try {
      await deliveryApi.removeEnvironment(projectId, kind);
      onRemoved();
      setEditing(false);
    } catch (err) {
      reportError(err, "Could not remove the environment.");
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{ENVIRONMENT_LABELS[kind]}</h3>
        {!readOnly && !editing && (
          <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setEditing(true)}>
            {environment ? "Edit" : "Set up"}
          </Button>
        )}
      </div>
      {editing ? (
        <div className="space-y-3">
          <Field id={`env-${kind}-url`} label="Base URL" error={errors.baseUrl}>
            <Input id={`env-${kind}-url`} className="h-8 text-xs" placeholder="https://staging.example.com" value={form.baseUrl} onChange={(event) => setForm({ ...form, baseUrl: event.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field id={`env-${kind}-branch`} label="Branch">
              <Input id={`env-${kind}-branch`} className="h-8 text-xs" placeholder="main" value={form.branch} onChange={(event) => setForm({ ...form, branch: event.target.value })} />
            </Field>
            <Field id={`env-${kind}-svc`} label="Hosting service">
              <ChoiceSelect id={`env-${kind}-svc`} className="h-8 text-xs" value={form.hostingServiceId} onChange={(value) => setForm({ ...form, hostingServiceId: value })} options={services.map((service) => service.id)} labels={(id) => services.find((service) => service.id === id)?.name ?? "Service"} none="Not set" />
            </Field>
          </div>
          <Field id={`env-${kind}-vars`} label="Variables live in" hint="(vault item or file location — never values)" error={errors.variablesReference}>
            <Input id={`env-${kind}-vars`} className="h-8 text-xs" value={form.variablesReference} onChange={(event) => setForm({ ...form, variablesReference: event.target.value })} />
          </Field>
          <Field id={`env-${kind}-notes`} label="Notes" error={errors.notes}>
            <Textarea id={`env-${kind}-notes`} rows={2} className="text-xs" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </Field>
          <div className="flex gap-2">
            {environment && <Button size="sm" variant="ghost" className="mr-auto text-danger" onClick={() => void remove()}><Trash2 className="h-3.5 w-3.5" /></Button>}
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void save()}>Save</Button>
          </div>
        </div>
      ) : environment ? (
        <dl className="space-y-1 text-[11px]">
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">URL</dt><dd className="truncate">{environment.baseUrl ? <a className="text-primary hover:underline" href={environment.baseUrl} target="_blank" rel="noopener noreferrer">{environment.baseUrl}</a> : "—"}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Branch</dt><dd>{environment.branch ?? "—"}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Hosting</dt><dd>{environment.service?.name ?? "—"}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Variables</dt><dd className="truncate">{environment.variablesReference ?? "—"}</dd></div>
        </dl>
      ) : (
        <p className="text-[11px] text-muted-foreground">Not set up.</p>
      )}
    </div>
  );
}

// ── Build guide ───────────────────────────────────────────────────────────

type GuideForm = Record<string, string>;

function BuildGuideEditor({ projectId, readOnly }: { projectId: string; readOnly: boolean }) {
  const data = useApi(`build-guide:${projectId}`, () => deliveryApi.buildGuide(projectId));
  const [form, setForm] = useState<GuideForm>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const guide = data.data?.guide;
    const next: GuideForm = { lastReviewedAt: toDateInput(guide?.lastReviewedAt ?? null) };
    for (const section of BUILD_GUIDE_SECTIONS) next[section.key] = (guide?.[section.key] as string | null) ?? "";
    setForm(next);
  }, [data.data]);

  const save = async (markReviewed: boolean) => {
    const body = Object.fromEntries(BUILD_GUIDE_SECTIONS.map((section) => [section.key, orNull(form[section.key] ?? "")])) as unknown as BuildGuideInput;
    body.lastReviewedAt = markReviewed ? format(new Date(), "yyyy-MM-dd") : orNull(form.lastReviewedAt ?? "");
    setBusy(true);
    try {
      data.setData(await deliveryApi.saveBuildGuide(projectId, body));
      setErrors({});
      toast.success(markReviewed ? "Build guide saved and marked reviewed" : "Build guide saved");
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the build guide.");
    } finally {
      setBusy(false);
    }
  };

  if (data.loading && !data.data) return <p className="text-xs text-muted-foreground">Loading…</p>;
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <GuideHeader completeness={data.data?.completeness ?? 0} needsReview={data.data?.needsReview ?? true} lastReviewedAt={data.data?.guide?.lastReviewedAt ?? null} />
      <div className="grid gap-4 md:grid-cols-2">
        {BUILD_GUIDE_SECTIONS.map((section) => (
          <Field key={section.key} id={`bg-${section.key}`} label={section.label} hint={"hint" in section ? `(${section.hint})` : undefined} error={errors[section.key]} className={section.rows > 3 ? "md:col-span-2" : ""}>
            {section.rows === 1 ? (
              <Input id={`bg-${section.key}`} disabled={readOnly} className="h-9 font-mono text-xs" value={form[section.key] ?? ""} onChange={(event) => setForm({ ...form, [section.key]: event.target.value })} />
            ) : (
              <Textarea id={`bg-${section.key}`} disabled={readOnly} rows={section.rows} className="font-mono text-xs" value={form[section.key] ?? ""} onChange={(event) => setForm({ ...form, [section.key]: event.target.value })} />
            )}
          </Field>
        ))}
      </div>
      {!readOnly && (
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void save(true)}>Save and mark reviewed</Button>
          <Button size="sm" disabled={busy} onClick={() => void save(false)}><Save className="mr-1 h-3.5 w-3.5" /> Save</Button>
        </div>
      )}
    </div>
  );
}

function GuideHeader({ completeness, needsReview, lastReviewedAt, extra }: { completeness: number; needsReview: boolean; lastReviewedAt: string | null; extra?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <div className="w-40">
        <p className="mb-1 text-[11px] text-muted-foreground">Completeness {completeness}%</p>
        <Progress value={completeness} className="h-1.5" />
      </div>
      {needsReview ? <Pill tone="bg-warning/15 text-warning">Needs review</Pill> : <Pill tone="bg-success/10 text-success">Reviewed {lastReviewedAt ? format(parseISO(lastReviewedAt), "d MMM yyyy") : ""}</Pill>}
      {extra}
      <p className="ml-auto text-[11px] text-muted-foreground">Record commands and variable names. Secrets are refused.</p>
    </div>
  );
}

// ── Deployment guides ─────────────────────────────────────────────────────

function DeploymentGuides({ projectId, readOnly }: { projectId: string; readOnly: boolean }) {
  const guides = useApi(`deployment-guides:${projectId}`, () => deliveryApi.deploymentGuides(projectId));
  const services = useApi("deployment-guides:services", () => hostingApi.services());
  const [env, setEnv] = useState<EnvironmentKind>("PRODUCTION");
  const guide = guides.data?.find((item) => item.environment === env) ?? null;
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {ENVIRONMENTS.map((kind) => {
          const existing = guides.data?.find((item) => item.environment === kind);
          return (
            <button key={kind} onClick={() => setEnv(kind)} aria-pressed={env === kind} className={`rounded-full border px-3 py-1 text-xs ${env === kind ? "border-primary bg-primary/8 text-primary" : "border-border text-muted-foreground"}`}>
              {ENVIRONMENT_LABELS[kind]}
              {existing ? ` · ${existing.completeness}%` : ""}
            </button>
          );
        })}
      </div>
      <DeploymentGuideEditor key={`${env}:${guide?.updatedAt ?? "new"}`} projectId={projectId} environment={env} guide={guide} services={(services.data ?? []).map((service) => ({ id: service.id, name: service.name }))} readOnly={readOnly} onSaved={(rows) => guides.setData(rows)} onRemoved={() => void guides.reload()} />
    </div>
  );
}

function DeploymentGuideEditor({ projectId, environment, guide, services, readOnly, onSaved, onRemoved }: { projectId: string; environment: EnvironmentKind; guide: DeploymentGuide | null; services: { id: string; name: string }[]; readOnly: boolean; onSaved: (rows: DeploymentGuide[]) => void; onRemoved: () => void }) {
  const [form, setForm] = useState<GuideForm>(() => {
    const next: GuideForm = { lastReviewedAt: toDateInput(guide?.lastReviewedAt ?? null) };
    for (const section of DEPLOYMENT_GUIDE_SECTIONS) next[section.key] = (guide?.[section.key] as string | null) ?? "";
    return next;
  });
  const [serviceId, setServiceId] = useState<string | null>(guide?.hostingServiceId ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const save = async (markReviewed: boolean) => {
    const body = Object.fromEntries(DEPLOYMENT_GUIDE_SECTIONS.map((section) => [section.key, orNull(form[section.key] ?? "")])) as unknown as DeploymentGuideInput;
    body.hostingServiceId = serviceId;
    body.lastReviewedAt = markReviewed ? format(new Date(), "yyyy-MM-dd") : orNull(form.lastReviewedAt ?? "");
    setBusy(true);
    try {
      onSaved(await deliveryApi.saveDeploymentGuide(projectId, environment, body));
      toast.success(`${ENVIRONMENT_LABELS[environment]} deployment guide saved`);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the deployment guide.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!window.confirm(`Delete the ${ENVIRONMENT_LABELS[environment].toLowerCase()} deployment guide?`)) return;
    try {
      await deliveryApi.removeDeploymentGuide(projectId, environment);
      onRemoved();
      toast.success("Deployment guide removed");
    } catch (err) {
      reportError(err, "Could not remove the guide.");
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <GuideHeader completeness={guide?.completeness ?? 0} needsReview={guide?.needsReview ?? true} lastReviewedAt={guide?.lastReviewedAt ?? null} extra={guide && !guide.hasRollback ? <Pill tone="bg-danger/10 text-danger">No rollback steps</Pill> : undefined} />
      <div className="grid gap-4 md:grid-cols-2">
        <Field id="dg-service" label="Hosting service">
          <ChoiceSelect id="dg-service" disabled={readOnly} value={serviceId} onChange={setServiceId} options={services.map((service) => service.id)} labels={(id) => services.find((service) => service.id === id)?.name ?? "Service"} none="Not set" />
        </Field>
        {DEPLOYMENT_GUIDE_SECTIONS.map((section) => (
          <Field key={section.key} id={`dg-${section.key}`} label={section.label} hint={"hint" in section ? `(${section.hint})` : undefined} error={errors[section.key]} className={section.rows > 3 ? "md:col-span-2" : ""}>
            {section.rows === 1 ? (
              <Input id={`dg-${section.key}`} disabled={readOnly} className="h-9 text-xs" value={form[section.key] ?? ""} onChange={(event) => setForm({ ...form, [section.key]: event.target.value })} />
            ) : (
              <Textarea id={`dg-${section.key}`} disabled={readOnly} rows={section.rows} className="font-mono text-xs" value={form[section.key] ?? ""} onChange={(event) => setForm({ ...form, [section.key]: event.target.value })} />
            )}
          </Field>
        ))}
      </div>
      {!readOnly && (
        <div className="mt-4 flex gap-2">
          {guide && <Button variant="ghost" size="sm" className="text-danger" onClick={() => void remove()}><Trash2 className="mr-1 h-3.5 w-3.5" /> Delete</Button>}
          <Button variant="outline" size="sm" className="ml-auto" disabled={busy} onClick={() => void save(true)}>Save and mark reviewed</Button>
          <Button size="sm" disabled={busy} onClick={() => void save(false)}><Save className="mr-1 h-3.5 w-3.5" /> Save</Button>
        </div>
      )}
    </div>
  );
}

// ── Deployment history ────────────────────────────────────────────────────

export function DeploymentHistory({ projectId, readOnly }: { projectId?: string; readOnly?: boolean }) {
  const [env, setEnv] = useState<EnvironmentKind | null>(null);
  const [result, setResult] = useState<DeploymentResult | null>(null);
  const [version, setVersion] = useState(0);
  const [dialog, setDialog] = useState<{ open: boolean; deployment: Deployment | null; rollbackOf?: Deployment }>({ open: false, deployment: null });
  const list = useApi(`deployments:${projectId}:${env}:${result}:${version}`, () => deliveryApi.deployments({ projectId, environment: env ?? undefined, result: result ?? undefined, limit: 200 }));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ChoiceSelect ariaLabel="Environment" className="h-9 w-40 text-xs" value={env} onChange={setEnv} options={ENVIRONMENTS} labels={ENVIRONMENT_LABELS} none="All environments" />
        <ChoiceSelect ariaLabel="Result" className="h-9 w-36 text-xs" value={result} onChange={setResult} options={DEPLOYMENT_RESULTS} labels={RESULT_LABELS} none="Any result" />
        {projectId && !readOnly && (
          <Button size="sm" className="ml-auto" onClick={() => setDialog({ open: true, deployment: null })}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Record deployment
          </Button>
        )}
      </div>
      {list.loading && !list.data ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : !list.data?.length ? (
        <EmptyState title="No deployments recorded">Record each release to an environment: version, result and how to roll it back.</EmptyState>
      ) : (
        <ol className="space-y-2">
          {list.data.map((deployment) => (
            <li key={deployment.id} className="rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <History className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="font-semibold">{deployment.version}</span>
                <Pill tone="bg-muted text-foreground">{ENVIRONMENT_LABELS[deployment.environment]}</Pill>
                <Pill tone={RESULT_TONES[deployment.result]}>{RESULT_LABELS[deployment.result]}</Pill>
                {deployment.isRollback && <Pill tone="bg-warning/15 text-warning"><RotateCcw className="h-3 w-3" /> Rollback to {deployment.rollbackOf?.version ?? "earlier"}</Pill>}
                {!projectId && <Pill tone="bg-primary/8 text-primary">{deployment.project.projectCode}</Pill>}
                <span className="ml-auto text-[11px] text-muted-foreground">
                  {format(parseISO(deployment.deployedAt), "d MMM yyyy, HH:mm")}
                  {deployment.deployedBy ? ` · ${deployment.deployedBy.name}` : ""}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                {deployment.buildIdentifier && <span>Build: {deployment.buildIdentifier}</span>}
                {deployment.mobileRelease && <span>Release: {deployment.mobileRelease.app.appName} {deployment.mobileRelease.versionName} ({deployment.mobileRelease.versionCode})</span>}
                {deployment.rollbackReference && <span>Rollback ref: {deployment.rollbackReference}</span>}
              </div>
              {deployment.notes && <p className="mt-1 whitespace-pre-wrap text-[11px]">{deployment.notes}</p>}
              {projectId && !readOnly && (
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setDialog({ open: true, deployment })}>Edit</Button>
                  {deployment.result !== "FAILED" && (
                    <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setDialog({ open: true, deployment: null, rollbackOf: deployment })}>
                      <RotateCcw className="mr-1 h-3 w-3" /> Roll back to this
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {projectId && <DeploymentDialog projectId={projectId} open={dialog.open} deployment={dialog.deployment} rollbackOf={dialog.rollbackOf} history={list.data ?? []} onOpenChange={(open) => setDialog((current) => ({ ...current, open }))} onSaved={() => setVersion((value) => value + 1)} />}
    </div>
  );
}

const nowLocal = () => format(new Date(), "yyyy-MM-dd'T'HH:mm");

function DeploymentDialog({ projectId, open, deployment, rollbackOf, history, onOpenChange, onSaved }: { projectId: string; open: boolean; deployment: Deployment | null; rollbackOf?: Deployment; history: Deployment[]; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  type Form = { environment: EnvironmentKind; version: string; buildIdentifier: string; deployedAt: string; result: DeploymentResult; notes: string; mobileReleaseId: string | null; rollbackOfId: string | null; rollbackReference: string };
  const initial = (): Form => ({
    environment: deployment?.environment ?? rollbackOf?.environment ?? "PRODUCTION",
    version: deployment?.version ?? rollbackOf?.version ?? "",
    buildIdentifier: deployment?.buildIdentifier ?? rollbackOf?.buildIdentifier ?? "",
    deployedAt: deployment ? format(parseISO(deployment.deployedAt), "yyyy-MM-dd'T'HH:mm") : nowLocal(),
    result: deployment?.result ?? "SUCCESS",
    notes: deployment?.notes ?? "",
    mobileReleaseId: deployment?.mobileReleaseId ?? null,
    rollbackOfId: deployment?.rollbackOfId ?? rollbackOf?.id ?? null,
    rollbackReference: deployment?.rollbackReference ?? "",
  });
  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, deployment, rollbackOf]);
  const releases = useApi(open ? `deployment-dialog:releases:${projectId}` : null, () => mobileApi.allReleases({ projectId }));

  const candidates = history.filter((item) => item.id !== deployment?.id && item.environment === form.environment && item.result !== "FAILED");
  const submit = async () => {
    if (!form.version.trim()) return setErrors({ version: "Enter the version that was deployed." });
    const body = {
      environment: form.environment,
      version: form.version.trim(),
      buildIdentifier: orNull(form.buildIdentifier),
      deployedAt: new Date(form.deployedAt).toISOString(),
      result: form.result,
      notes: orNull(form.notes),
      mobileReleaseId: form.mobileReleaseId,
      rollbackOfId: form.rollbackOfId,
      rollbackReference: orNull(form.rollbackReference),
    };
    setBusy(true);
    try {
      if (deployment) await deliveryApi.updateDeployment(deployment.id, body);
      else await deliveryApi.createDeployment(projectId, body);
      toast.success(deployment ? "Deployment updated" : form.rollbackOfId ? "Rollback recorded" : "Deployment recorded");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the deployment.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!deployment || !window.confirm(`Delete the record of ${deployment.version}?`)) return;
    try {
      await deliveryApi.removeDeployment(deployment.id);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      reportError(err, "Could not delete the deployment.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{deployment ? "Edit deployment" : rollbackOf ? `Roll back to ${rollbackOf.version}` : "Record deployment"}</DialogTitle>
          <DialogDescription>Deployment history is the record of what ran where. Keep secrets out of notes.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <Field id="dep-env" label="Environment">
            <ChoiceSelect id="dep-env" value={form.environment} onChange={(value) => setForm({ ...form, environment: value ?? "PRODUCTION", rollbackOfId: null })} options={ENVIRONMENTS} labels={ENVIRONMENT_LABELS} />
          </Field>
          <Field id="dep-result" label="Result">
            <ChoiceSelect id="dep-result" value={form.result} onChange={(value) => setForm({ ...form, result: value ?? "SUCCESS" })} options={DEPLOYMENT_RESULTS} labels={RESULT_LABELS} />
          </Field>
          <Field id="dep-version" label="Version" error={errors.version}>
            <Input id="dep-version" className="h-9 text-xs" placeholder="v1.4.0" value={form.version} onChange={(event) => setForm({ ...form, version: event.target.value })} />
          </Field>
          <Field id="dep-build" label="Build / commit" error={errors.buildIdentifier}>
            <Input id="dep-build" className="h-9 text-xs" placeholder="CI run #482 or commit SHA" value={form.buildIdentifier} onChange={(event) => setForm({ ...form, buildIdentifier: event.target.value })} />
          </Field>
          <Field id="dep-at" label="Deployed at" error={errors.deployedAt}>
            <Input id="dep-at" type="datetime-local" className="h-9 text-xs" value={form.deployedAt} onChange={(event) => setForm({ ...form, deployedAt: event.target.value })} />
          </Field>
          <Field id="dep-release" label="Mobile release">
            <ChoiceSelect id="dep-release" value={form.mobileReleaseId} onChange={(value) => setForm({ ...form, mobileReleaseId: value })} options={(releases.data ?? []).map((release) => release.id)} labels={(id) => { const release = releases.data?.find((item) => item.id === id); return release ? `${release.app?.appName ?? "App"} ${release.versionName} (${release.versionCode})` : "Release"; }} none="None" />
          </Field>
          <Field id="dep-rollback-of" label="Rollback to" hint="(an earlier deployment)" error={errors.rollbackOfId}>
            <ChoiceSelect id="dep-rollback-of" value={form.rollbackOfId} onChange={(value) => setForm({ ...form, rollbackOfId: value })} options={candidates.map((item) => item.id)} labels={(id) => { const item = history.find((row) => row.id === id) ?? rollbackOf; return item ? `${item.version} · ${format(parseISO(item.deployedAt), "d MMM yyyy")}` : "Deployment"; }} none="Not a rollback" />
          </Field>
          <Field id="dep-rollback-ref" label="Rollback reference" hint="(tag, image or backup to return to)" error={errors.rollbackReference}>
            <Input id="dep-rollback-ref" className="h-9 text-xs" placeholder="docker image api:1.3.2" value={form.rollbackReference} onChange={(event) => setForm({ ...form, rollbackReference: event.target.value })} />
          </Field>
          <Field id="dep-notes" label="Notes" error={errors.notes} className="sm:col-span-2">
            <Textarea id="dep-notes" rows={3} className="text-xs" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </Field>
          <DialogFooter className="sm:col-span-2">
            {deployment && <Button type="button" variant="ghost" className="mr-auto text-danger" onClick={() => void remove()}><Trash2 className="mr-1 h-3.5 w-3.5" /> Delete</Button>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

