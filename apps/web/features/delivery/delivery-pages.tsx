"use client";

import { format, parseISO } from "date-fns";
import Link from "next/link";
import { useState } from "react";

import { Pill } from "@/components/form-bits";
import { Progress } from "@/components/ui/progress";
import { EmptyState, PageHeader, StatCard } from "@/features/infrastructure/shared";
import { useApi } from "@/hooks/use-api";

import { deliveryApi } from "./api";
import { ENVIRONMENT_LABELS, ENVIRONMENTS, PLATFORM_LABELS, PLATFORMS, RESULT_LABELS, RESULT_TONES, type MobilePlatform } from "./constants";
import { DeploymentHistory } from "./deployment-panel";
import { MobilePanel, ReleasesList } from "./mobile-panel";

export function GuidesPage() {
  const [view, setView] = useState<"guides" | "history">("guides");
  const guides = useApi("guides:overview", deliveryApi.guides);
  const rows = guides.data ?? [];
  return (
    <div>
      <PageHeader title="Build & deployment guides" description="How each active project is built and deployed, per environment, with the latest deployment. Edit guides in a project's Build & deployment tab." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Projects with a build guide" value={guides.data ? `${rows.filter((row) => row.buildGuide.exists).length} / ${rows.length}` : "—"} />
        <StatCard label="Production guides" value={guides.data ? rows.filter((row) => row.deploymentGuides.some((guide) => guide.environment === "PRODUCTION")).length : "—"} />
        <StatCard label="Guides without rollback" value={guides.data ? rows.reduce((sum, row) => sum + row.deploymentGuides.filter((guide) => !guide.hasRollback).length, 0) : "—"} tone="text-danger" />
        <StatCard label="Need review" value={guides.data ? rows.reduce((sum, row) => sum + (row.buildGuide.exists && row.buildGuide.needsReview ? 1 : 0) + row.deploymentGuides.filter((guide) => guide.needsReview).length, 0) : "—"} tone="text-warning" hint="Not reviewed in 180 days" />
      </div>
      <div className="mb-3 inline-flex rounded-lg border border-border p-0.5" role="tablist" aria-label="Guides view">
        {(["guides", "history"] as const).map((item) => (
          <button key={item} role="tab" aria-selected={view === item} onClick={() => setView(item)} className={`rounded-md px-3 py-1 text-xs font-medium ${view === item ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
            {item === "guides" ? "Guides by project" : "Deployment history"}
          </button>
        ))}
      </div>
      {view === "history" ? (
        <DeploymentHistory />
      ) : guides.loading && !guides.data ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : !rows.length ? (
        <EmptyState title="No active projects" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Project</th>
                <th className="px-3 py-2 font-medium">Build guide</th>
                {ENVIRONMENTS.map((env) => <th key={env} className="px-3 py-2 font-medium">{ENVIRONMENT_LABELS[env]}</th>)}
                <th className="px-3 py-2 font-medium">Last deployment</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2.5">
                    <Link href={`/projects/${row.id}?tab=deployment`} className="font-semibold hover:underline">{row.name}</Link>
                    <p className="text-[11px] text-muted-foreground">{row.projectCode}</p>
                  </td>
                  <td className="px-3 py-2.5">
                    {row.buildGuide.exists ? (
                      <div className="w-24">
                        <p className="text-[11px]">{row.buildGuide.completeness}%</p>
                        <Progress value={row.buildGuide.completeness} className="h-1" />
                      </div>
                    ) : (
                      <span className="text-muted-foreground">Missing</span>
                    )}
                  </td>
                  {ENVIRONMENTS.map((env) => {
                    const guide = row.deploymentGuides.find((item) => item.environment === env);
                    return (
                      <td key={env} className="px-3 py-2.5">
                        {guide ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <span>{guide.completeness}%</span>
                            {!guide.hasRollback && <Pill tone="bg-danger/10 text-danger">No rollback</Pill>}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2.5">
                    {row.lastDeployment ? (
                      <div>
                        <p>{row.lastDeployment.version} → {ENVIRONMENT_LABELS[row.lastDeployment.environment]}</p>
                        <div className="flex items-center gap-1">
                          <Pill tone={RESULT_TONES[row.lastDeployment.result]}>{RESULT_LABELS[row.lastDeployment.result]}</Pill>
                          <span className="text-[11px] text-muted-foreground">{format(parseISO(row.lastDeployment.deployedAt), "d MMM")}</span>
                        </div>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">Never</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function MobileAppsPage() {
  const [platform, setPlatform] = useState<MobilePlatform | undefined>(undefined);
  return (
    <div>
      <PageHeader title="Mobile apps" description="Android and iOS apps across active projects, with their latest release. Signing material is recorded by reference only." />
      <div className="mb-3 inline-flex rounded-lg border border-border p-0.5" role="tablist" aria-label="Platform">
        {[undefined, ...PLATFORMS].map((item) => (
          <button key={item ?? "all"} role="tab" aria-selected={platform === item} onClick={() => setPlatform(item)} className={`rounded-md px-3 py-1 text-xs font-medium ${platform === item ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
            {item ? PLATFORM_LABELS[item] : "All"}
          </button>
        ))}
      </div>
      <MobilePanel key={platform ?? "all"} platform={platform} />
    </div>
  );
}

export function StoreReleasesPage({ platform }: { platform: MobilePlatform }) {
  return (
    <div>
      <PageHeader
        title={platform === "ANDROID" ? "Google Play releases" : "App Store releases"}
        description={platform === "ANDROID" ? "Android releases across projects: internal, closed and open testing through production." : "iOS builds across projects: TestFlight, App Store review and release."}
      />
      <ReleasesList platform={platform} />
    </div>
  );
}
