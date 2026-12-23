"use client";

import { format, parseISO } from "date-fns";
import { Apple, ExternalLink, Plus, Smartphone, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field, orNull, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, fieldErrors, reportError, SECRET_HINT } from "@/features/infrastructure/shared";
import { useApi } from "@/hooks/use-api";

import { mobileApi, type AppInput, type AppTextField, type MobileApp, type MobileRelease } from "./api";
import { PLATFORM_LABELS, PLATFORMS, RELEASE_STAGES, STAGE_TONES, stageLabel, type MobilePlatform, type ReleaseStage } from "./constants";

const PlatformIcon = ({ platform }: { platform: MobilePlatform }) => (platform === "IOS" ? <Apple className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />);

/** Workspace "Mobile" tab, and the global Mobile apps page when no project is given. */
export function MobilePanel({ projectId, readOnly = false, platform }: { projectId?: string; readOnly?: boolean; platform?: MobilePlatform }) {
  const [version, setVersion] = useState(0);
  const [appDialog, setAppDialog] = useState<{ open: boolean; app: MobileApp | null }>({ open: false, app: null });
  const [selected, setSelected] = useState<string | null>(null);
  const apps = useApi(`mobile-apps:${projectId}:${platform}:${version}`, () => (projectId ? mobileApi.forProject(projectId) : mobileApi.apps({ platform })));
  const refresh = () => setVersion((value) => value + 1);
  const list = apps.data ?? [];
  const current = list.find((app) => app.id === selected) ?? list[0] ?? null;

  return (
    <div>
      {projectId && !readOnly && (
        <div className="mb-3 flex justify-end">
          <Button size="sm" onClick={() => setAppDialog({ open: true, app: null })}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Mobile app
          </Button>
        </div>
      )}
      {apps.loading && !apps.data ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : !list.length ? (
        <EmptyState title="No mobile apps">{projectId ? "Add the Android or iOS app this project ships." : "Add mobile apps from a project's Mobile tab."}</EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
          <ul className="space-y-2">
            {list.map((app) => (
              <li key={app.id}>
                <button type="button" onClick={() => setSelected(app.id)} className={`w-full rounded-xl border p-3 text-left transition-colors ${current?.id === app.id ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/40"}`}>
                  <div className="flex items-center gap-2">
                    <PlatformIcon platform={app.platform} />
                    <span className="text-sm font-semibold">{app.appName}</span>
                    <Pill tone="ml-auto bg-muted text-muted-foreground">{PLATFORM_LABELS[app.platform]}</Pill>
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">{app.packageId}</p>
                  <div className="mt-2 flex items-center gap-2 text-[11px]">
                    {!projectId && <Pill tone="bg-primary/8 text-primary">{app.project.projectCode}</Pill>}
                    {app.latestRelease ? (
                      <>
                        <span>{app.latestRelease.versionName} ({app.latestRelease.versionCode})</span>
                        <Pill tone={STAGE_TONES[app.latestRelease.stage]}>{stageLabel(app.latestRelease.stage, app.platform)}</Pill>
                      </>
                    ) : (
                      <span className="text-muted-foreground">No releases yet</span>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {current && <AppDetail key={current.id} app={current} readOnly={readOnly || !projectId} global={!projectId} onEdit={() => setAppDialog({ open: true, app: current })} onChanged={refresh} />}
        </div>
      )}
      {projectId && <AppDialog projectId={projectId} open={appDialog.open} app={appDialog.app} onOpenChange={(open) => setAppDialog((value) => ({ ...value, open }))} onSaved={(app) => { if (app) setSelected(app.id); refresh(); }} />}
    </div>
  );
}

const REFERENCE_LABELS: { key: AppTextField; label: string; ios?: boolean; android?: boolean }[] = [
  { key: "storeAppId", label: "Store app ID" },
  { key: "developerAccountReference", label: "Developer account (vault ref)" },
  { key: "accountEmail", label: "Account email" },
  { key: "signingConfigReference", label: "Signing configuration (ref)" },
  { key: "uploadKeyReference", label: "Upload key (ref)", android: true },
  { key: "keystoreBackupReference", label: "Keystore backup location (ref)", android: true },
  { key: "certificateReference", label: "Certificate (ref)", ios: true },
  { key: "provisioningProfileReference", label: "Provisioning profile (ref)", ios: true },
  { key: "buildLocation", label: "Build location" },
  { key: "screenshotsLocation", label: "Screenshots location" },
  { key: "privacyPolicyUrl", label: "Privacy policy URL" },
  { key: "storeListingUrl", label: "Store listing URL" },
  { key: "dataSafetyStatus", label: "Data safety / privacy labels" },
  { key: "reviewStatus", label: "Review status" },
  { key: "productionStatus", label: "Production status" },
];
const fieldsFor = (platform: MobilePlatform) => REFERENCE_LABELS.filter((item) => (platform === "IOS" ? !item.android : !item.ios));

function AppDetail({ app, readOnly, global, onEdit, onChanged }: { app: MobileApp; readOnly: boolean; global: boolean; onEdit: () => void; onChanged: () => void }) {
  const [version, setVersion] = useState(0);
  const [dialog, setDialog] = useState<{ open: boolean; release: MobileRelease | null }>({ open: false, release: null });
  const releases = useApi(`releases:${app.id}:${version}`, () => mobileApi.releases(app.id));
  const refresh = () => {
    setVersion((value) => value + 1);
    onChanged();
  };
  const link = (value: string | null) => (value && /^https?:\/\//.test(value) ? <a href={value} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Open <ExternalLink className="h-3 w-3" /></a> : (value ?? "—"));

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center gap-2">
          <PlatformIcon platform={app.platform} />
          <h3 className="text-sm font-semibold">{app.appName}</h3>
          {global && <Link href={`/projects/${app.projectId}?tab=mobile`} className="text-[11px] text-primary hover:underline">{app.project.projectCode} · {app.project.name}</Link>}
          {!readOnly && <Button size="sm" variant="outline" className="ml-auto h-7 text-[11px]" onClick={onEdit}>Edit app</Button>}
        </div>
        <dl className="grid gap-x-6 gap-y-1.5 text-[11px] sm:grid-cols-2">
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{app.platform === "IOS" ? "Bundle ID" : "Package name"}</dt><dd className="font-mono">{app.packageId}</dd></div>
          {fieldsFor(app.platform).map((item) => (
            <div key={item.key} className="flex justify-between gap-2"><dt className="text-muted-foreground">{item.label}</dt><dd className="truncate text-right">{item.key.endsWith("Url") ? link(app[item.key]) : (app[item.key] ?? "—")}</dd></div>
          ))}
        </dl>
        {app.platform === "IOS" && app.testflightNotes && <p className="mt-2 whitespace-pre-wrap text-[11px]"><span className="text-muted-foreground">TestFlight: </span>{app.testflightNotes}</p>}
        {app.notes && <p className="mt-2 whitespace-pre-wrap text-[11px]">{app.notes}</p>}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Releases</h3>
          {!readOnly && <Button size="sm" variant="outline" onClick={() => setDialog({ open: true, release: null })}><Plus className="mr-1 h-3.5 w-3.5" /> Release</Button>}
        </div>
        {!releases.data?.length ? (
          <EmptyState title={releases.loading ? "Loading releases…" : "No releases recorded"} />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Version</th>
                  <th className="px-3 py-2 font-medium">{app.platform === "IOS" ? "Build" : "Code"}</th>
                  <th className="px-3 py-2 font-medium">Stage</th>
                  <th className="px-3 py-2 font-medium">Submitted</th>
                  <th className="px-3 py-2 font-medium">Released</th>
                  <th className="px-3 py-2 font-medium">Build</th>
                </tr>
              </thead>
              <tbody>
                {releases.data.map((release) => (
                  <tr key={release.id} className={`border-b border-border last:border-0 ${readOnly ? "" : "cursor-pointer hover:bg-muted/40"}`} onClick={() => !readOnly && setDialog({ open: true, release })}>
                    <td className="px-3 py-2 font-semibold">{release.versionName}</td>
                    <td className="px-3 py-2 font-mono">{release.versionCode}</td>
                    <td className="px-3 py-2"><Pill tone={STAGE_TONES[release.stage]}>{stageLabel(release.stage, app.platform)}</Pill></td>
                    <td className="px-3 py-2">{release.submittedAt ? format(parseISO(release.submittedAt), "d MMM yyyy") : "—"}</td>
                    <td className="px-3 py-2">{release.releasedAt ? format(parseISO(release.releasedAt), "d MMM yyyy") : "—"}</td>
                    <td className="px-3 py-2">{release.buildUrl ? <a href={release.buildUrl} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()} className="text-primary hover:underline">Link</a> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ReleaseDialog app={app} open={dialog.open} release={dialog.release} nextCode={(releases.data?.[0]?.versionCode ?? 0) + 1} onOpenChange={(open) => setDialog((value) => ({ ...value, open }))} onSaved={refresh} />
    </div>
  );
}

type AppForm = { platform: MobilePlatform; appName: string; packageId: string } & Record<AppTextField, string>;
const ALL_FIELDS: AppTextField[] = [...REFERENCE_LABELS.map((item) => item.key), "testflightNotes", "notes"];

function AppDialog({ projectId, open, app, onOpenChange, onSaved }: { projectId: string; open: boolean; app: MobileApp | null; onOpenChange: (open: boolean) => void; onSaved: (app: MobileApp | null) => void }) {
  const initial = (): AppForm => ({ platform: app?.platform ?? "ANDROID", appName: app?.appName ?? "", packageId: app?.packageId ?? "", ...(Object.fromEntries(ALL_FIELDS.map((key) => [key, app?.[key] ?? ""])) as Record<AppTextField, string>) });
  const [form, setForm] = useState<AppForm>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, app]);

  const submit = async () => {
    const problems: Record<string, string> = {};
    if (!form.appName.trim()) problems.appName = "Name the app.";
    if (!form.packageId.trim()) problems.packageId = form.platform === "IOS" ? "Enter the bundle ID." : "Enter the package name.";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    const body: AppInput = { platform: form.platform, appName: form.appName.trim(), packageId: form.packageId.trim() };
    for (const key of ALL_FIELDS) body[key] = orNull(form[key]);
    setBusy(true);
    try {
      const saved = app ? await mobileApi.updateApp(app.id, body) : await mobileApi.createApp(projectId, body);
      toast.success(app ? "App saved" : `Added ${saved.appName}`);
      onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the app.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!app || !window.confirm(`Remove ${app.appName} (${PLATFORM_LABELS[app.platform]}) and its ${app._count.releases} release record(s)?`)) return;
    try {
      await mobileApi.removeApp(app.id);
      toast.success("App removed");
      onSaved(null);
      onOpenChange(false);
    } catch (err) {
      reportError(err, "Could not remove the app.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{app ? `Edit ${app.appName}` : "New mobile app"}</DialogTitle>
          <DialogDescription>Keystores, signing keys and passwords never go here — only where they are kept. {SECRET_HINT}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" autoComplete="off" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <Field id="app-platform" label="Platform">
            <ChoiceSelect id="app-platform" value={form.platform} onChange={(value) => setForm({ ...form, platform: value ?? "ANDROID" })} options={PLATFORMS} labels={PLATFORM_LABELS} />
          </Field>
          <Field id="app-name" label="App name" error={errors.appName}>
            <Input id="app-name" className="h-9 text-xs" value={form.appName} onChange={(event) => setForm({ ...form, appName: event.target.value })} />
          </Field>
          <Field id="app-package" label={form.platform === "IOS" ? "Bundle ID" : "Package name"} error={errors.packageId} className="sm:col-span-2">
            <Input id="app-package" className="h-9 font-mono text-xs" placeholder="com.company.app" value={form.packageId} onChange={(event) => setForm({ ...form, packageId: event.target.value })} />
          </Field>
          {fieldsFor(form.platform).map((item) => (
            <Field key={item.key} id={`app-${item.key}`} label={item.label} error={errors[item.key]}>
              <Input id={`app-${item.key}`} className="h-9 text-xs" value={form[item.key]} onChange={(event) => setForm({ ...form, [item.key]: event.target.value })} />
            </Field>
          ))}
          {form.platform === "IOS" && (
            <Field id="app-testflight" label="TestFlight notes" error={errors.testflightNotes} className="sm:col-span-2">
              <Textarea id="app-testflight" rows={2} className="text-xs" value={form.testflightNotes} onChange={(event) => setForm({ ...form, testflightNotes: event.target.value })} />
            </Field>
          )}
          <Field id="app-notes" label="Notes" error={errors.notes} className="sm:col-span-2">
            <Textarea id="app-notes" rows={3} className="text-xs" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </Field>
          <DialogFooter className="sm:col-span-2">
            {app && <Button type="button" variant="ghost" className="mr-auto text-danger" onClick={() => void remove()}><Trash2 className="mr-1 h-3.5 w-3.5" /> Remove</Button>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReleaseDialog({ app, open, release, nextCode, onOpenChange, onSaved }: { app: MobileApp; open: boolean; release: MobileRelease | null; nextCode: number; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  type Form = { versionName: string; versionCode: string; buildUrl: string; stage: ReleaseStage; releaseNotes: string; notes: string };
  const initial = (): Form => ({ versionName: release?.versionName ?? "", versionCode: String(release?.versionCode ?? nextCode), buildUrl: release?.buildUrl ?? "", stage: release?.stage ?? "DEVELOPMENT_BUILD", releaseNotes: release?.releaseNotes ?? "", notes: release?.notes ?? "" });
  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, release]);

  const submit = async () => {
    const problems: Record<string, string> = {};
    if (!form.versionName.trim()) problems.versionName = "Enter the version name, e.g. 1.4.0.";
    if (!/^\d+$/.test(form.versionCode) || Number(form.versionCode) < 1) problems.versionCode = "Enter a whole number of at least 1.";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    const body = { versionName: form.versionName.trim(), versionCode: Number(form.versionCode), buildUrl: orNull(form.buildUrl), stage: form.stage, releaseNotes: orNull(form.releaseNotes), notes: orNull(form.notes) };
    setBusy(true);
    try {
      if (release) await mobileApi.updateRelease(release.id, body);
      else await mobileApi.createRelease(app.id, body);
      toast.success(release ? "Release saved" : `Recorded ${body.versionName}`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the release.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!release || !window.confirm(`Delete the record of ${release.versionName}?`)) return;
    try {
      await mobileApi.removeRelease(release.id);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      reportError(err, "Could not delete the release.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{release ? `Release ${release.versionName}` : `New ${PLATFORM_LABELS[app.platform]} release`}</DialogTitle>
          <DialogDescription>{app.appName} · {app.packageId}. Submitted and released dates fill in when the stage reaches store review or production.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <Field id="rel-name" label="Version name" error={errors.versionName}>
            <Input id="rel-name" className="h-9 text-xs" placeholder="1.4.0" value={form.versionName} onChange={(event) => setForm({ ...form, versionName: event.target.value })} />
          </Field>
          <Field id="rel-code" label={app.platform === "IOS" ? "Build number" : "Version code"} error={errors.versionCode}>
            <Input id="rel-code" inputMode="numeric" className="h-9 font-mono text-xs" value={form.versionCode} onChange={(event) => setForm({ ...form, versionCode: event.target.value })} />
          </Field>
          <Field id="rel-stage" label="Stage">
            <ChoiceSelect id="rel-stage" value={form.stage} onChange={(value) => setForm({ ...form, stage: value ?? "DEVELOPMENT_BUILD" })} options={RELEASE_STAGES} labels={(stage) => stageLabel(stage, app.platform)} />
          </Field>
          <Field id="rel-build" label="Build URL" error={errors.buildUrl}>
            <Input id="rel-build" className="h-9 text-xs" placeholder="https://…" value={form.buildUrl} onChange={(event) => setForm({ ...form, buildUrl: event.target.value })} />
          </Field>
          <Field id="rel-notes-public" label="Release notes" error={errors.releaseNotes} className="sm:col-span-2">
            <Textarea id="rel-notes-public" rows={3} className="text-xs" value={form.releaseNotes} onChange={(event) => setForm({ ...form, releaseNotes: event.target.value })} />
          </Field>
          <Field id="rel-notes" label="Internal notes" error={errors.notes} className="sm:col-span-2">
            <Textarea id="rel-notes" rows={2} className="text-xs" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </Field>
          <DialogFooter className="sm:col-span-2">
            {release && <Button type="button" variant="ghost" className="mr-auto text-danger" onClick={() => void remove()}><Trash2 className="mr-1 h-3.5 w-3.5" /> Delete</Button>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Cross-project release list for the Google Play / App Store pages. */
export function ReleasesList({ platform }: { platform: MobilePlatform }) {
  const [stage, setStage] = useState<ReleaseStage | null>(null);
  const releases = useApi(`all-releases:${platform}:${stage}`, () => mobileApi.allReleases({ platform, stage: stage ?? undefined }));
  return (
    <div>
      <div className="mb-3">
        <ChoiceSelect ariaLabel="Stage" className="h-9 w-48 text-xs" value={stage} onChange={setStage} options={RELEASE_STAGES} labels={(value) => stageLabel(value, platform)} none="Every stage" />
      </div>
      {!releases.data?.length ? (
        <EmptyState title={releases.loading ? "Loading…" : "No releases"}>Releases are recorded on each app in a project&apos;s Mobile tab.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">App</th>
                <th className="px-3 py-2 font-medium">Project</th>
                <th className="px-3 py-2 font-medium">Version</th>
                <th className="px-3 py-2 font-medium">Stage</th>
                <th className="px-3 py-2 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody>
              {releases.data.map((release) => (
                <tr key={release.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2">
                    <p className="font-semibold">{release.app?.appName}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{release.app?.packageId}</p>
                  </td>
                  <td className="px-3 py-2">{release.app && <Link href={`/projects/${release.app.projectId}?tab=mobile`} className="text-primary hover:underline">{release.app.project.projectCode}</Link>}</td>
                  <td className="px-3 py-2">{release.versionName} <span className="font-mono text-muted-foreground">({release.versionCode})</span></td>
                  <td className="px-3 py-2"><Pill tone={STAGE_TONES[release.stage]}>{stageLabel(release.stage, platform)}</Pill></td>
                  <td className="px-3 py-2 text-muted-foreground">{format(parseISO(release.updatedAt), "d MMM yyyy")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
