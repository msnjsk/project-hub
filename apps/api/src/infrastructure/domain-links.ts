import type { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import type { PrismaService } from "../prisma/prisma.service";

/**
 * Links domains to the project whose production URL (or, failing that, staging
 * URL) is on the domain: https://chargenear.in and https://app.chargenear.in
 * both belong to chargenear.in. Only domains with no project are linked, so a
 * link made or removed by hand is never overridden.
 */

export type ProjectUrls = { id: string; projectCode: string; productionUrl: string | null; stagingUrl: string | null };

/** "https://www.Example.com/path" -> "example.com". */
export function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * The project whose production (or else staging) URL is on this domain. An
 * exact host match wins over a subdomain; when two projects match equally the
 * domain is left alone rather than guessed.
 */
export function projectForDomain(domain: string, projects: ProjectUrls[]): ProjectUrls | null {
  const name = domain.toLowerCase();
  const on = (host: string | null) => host === name || Boolean(host?.endsWith(`.${name}`));
  for (const field of ["productionUrl", "stagingUrl"] as const) {
    const exact = projects.filter((project) => hostOf(project[field]) === name);
    if (exact.length === 1) return exact[0]!;
    if (exact.length > 1) return null;
    const under = projects.filter((project) => on(hostOf(project[field])));
    if (under.length === 1) return under[0]!;
    if (under.length > 1) return null;
  }
  return null;
}

export type DomainLink = { domainId: string; domain: string; projectId: string; projectCode: string };

/**
 * Links every unlinked domain that matches a project's URL. With `onlyProjectId`
 * only links to that project are made (used when its URLs change). Each link is
 * written to the activity log.
 */
export async function linkDomainsToProjects(
  prisma: PrismaService,
  activity: ActivityService,
  user: AuthUser,
  options: { onlyProjectId?: string; domainIds?: string[] } = {},
): Promise<DomainLink[]> {
  const [domains, projects] = await Promise.all([
    prisma.domain.findMany({ where: { projectId: null, ...(options.domainIds ? { id: { in: options.domainIds } } : {}) }, select: { id: true, name: true } }),
    prisma.project.findMany({ where: { archivedAt: null }, select: { id: true, projectCode: true, productionUrl: true, stagingUrl: true } }),
  ]);
  const links: DomainLink[] = [];
  for (const domain of domains) {
    const project = projectForDomain(domain.name, projects);
    if (!project || (options.onlyProjectId && project.id !== options.onlyProjectId)) continue;
    // Guard against a concurrent link: only update while the domain is still unlinked.
    const { count } = await prisma.domain.updateMany({ where: { id: domain.id, projectId: null }, data: { projectId: project.id } });
    if (!count) continue;
    links.push({ domainId: domain.id, domain: domain.name, projectId: project.id, projectCode: project.projectCode });
    await activity.record({
      userId: user.id,
      projectId: project.id,
      entityType: "DOMAIN",
      entityId: domain.id,
      action: "PROJECT_LINKED",
      description: `Linked domain ${domain.name} to ${project.projectCode} (matches the project's URL)`,
    });
  }
  return links;
}
