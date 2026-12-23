"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useApi } from "@/hooks/use-api";

import { projectsApi } from "./api";
import { PageState } from "./page-state";
import { ProjectForm } from "./project-form";

function PageHeader({ title, description, backHref, backLabel }: { title: string; description: string; backHref: string; backLabel: string }) {
  return (
    <div className="mb-6">
      <Link href={backHref} className="mb-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        {backLabel}
      </Link>
      <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-foreground">{title}</h1>
      <p className="mt-1 text-[12px] text-muted-foreground">{description}</p>
    </div>
  );
}

export function CreateProjectPage() {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="New project" description="Every project gets a unique code and its own workspace." backHref="/projects" backLabel="All projects" />
      <p className="-mt-3 mb-5 text-[12px] text-muted-foreground">
        Already have the project in a folder or on GitHub? <Link href="/projects/import" className="font-medium text-primary hover:underline">Import it instead</Link> to fill in the stack and README automatically.
      </p>
      <ProjectForm
        submitLabel="Create project"
        onCancel={() => router.push("/projects")}
        onSubmit={async (input, technologies) => {
          const project = await projectsApi.create({ ...input, technologies });
          toast.success(`${project.projectCode} created`);
          router.push(`/projects/${project.id}`);
        }}
      />
    </div>
  );
}

export function EditProjectPage({ id }: { id: string }) {
  const router = useRouter();
  const { data: project, error, loading } = useApi(`project:${id}`, () => projectsApi.get(id));

  if (!project) return <PageState loading={loading} error={error} />;

  if (project.archivedAt) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title={`Edit ${project.name}`} description={project.projectCode} backHref={`/projects/${id}`} backLabel="Back to project" />
        <p className="rounded-xl border border-border/80 bg-card p-5 text-sm text-muted-foreground">
          This project is archived. Restore it from its Settings tab before editing.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={`Edit ${project.name}`} description={`${project.projectCode} · technology stack is edited on the project's Technology stack tab`} backHref={`/projects/${id}`} backLabel="Back to project" />
      <ProjectForm
        project={project}
        submitLabel="Save changes"
        onCancel={() => router.push(`/projects/${id}`)}
        onSubmit={async (input) => {
          await projectsApi.update(id, input);
          toast.success("Project saved");
          router.push(`/projects/${id}`);
        }}
      />
    </div>
  );
}
