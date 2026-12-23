import { ConflictException, NotFoundException } from "@nestjs/common";

import type { PrismaService } from "../prisma/prisma.service";

/** The project, or 404. With `editable`, archived projects are a 409 (they are read-only). */
export async function projectOrThrow(prisma: PrismaService, projectId: string, editable = true) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true, projectCode: true, projectType: true, archivedAt: true },
  });
  if (!project) throw new NotFoundException("Project not found.");
  if (editable && project.archivedAt) throw new ConflictException("The project is archived. Restore it before changing it.");
  return project;
}

export const PROJECT_REF = { select: { id: true, name: true, projectCode: true, archivedAt: true } } as const;
export const USER_REF = { select: { id: true, name: true } } as const;
