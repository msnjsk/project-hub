"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Save } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/services/api";

import { toDateInput, type Project, type ProjectInput, type Technology } from "./api";
import {
  EDITABLE_STATUSES,
  HEALTH_DESCRIPTIONS,
  HEALTH_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  PROJECT_HEALTHS,
  PROJECT_TYPES,
  STATUS_LABELS,
  TYPE_LABELS,
} from "./constants";
import { cleanTechnologies, TechnologyEditor } from "./technology-editor";

const url = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => !value || /^https?:\/\/\S+$/i.test(value), "Enter a full http:// or https:// address");

const formSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a project name").max(200),
    projectCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9][A-Za-z0-9-]{1,29}$/, "2–30 letters, digits or hyphens, starting with a letter or digit"),
    projectType: z.enum(PROJECT_TYPES),
    clientName: z.string().trim().max(200),
    projectOwner: z.string().trim().max(150),
    description: z.string().trim().max(5000),
    businessObjective: z.string().trim().max(5000),
    status: z.enum(EDITABLE_STATUSES),
    health: z.enum(PROJECT_HEALTHS),
    priority: z.enum(PRIORITIES),
    startDate: z.string(),
    targetDate: z.string(),
    repositoryUrl: url,
    productionUrl: url,
    stagingUrl: url,
    tags: z.string().max(1000),
    notes: z.string().trim().max(20000),
  })
  .refine((value) => !value.startDate || !value.targetDate || value.targetDate >= value.startDate, {
    message: "The target date cannot be before the start date",
    path: ["targetDate"],
  });

type FormValues = z.infer<typeof formSchema>;

function toFormValues(project?: Project): FormValues {
  return {
    name: project?.name ?? "",
    projectCode: project?.projectCode ?? "",
    projectType: project?.projectType ?? "WEB_APPLICATION",
    clientName: project?.clientName ?? "",
    projectOwner: project?.projectOwner ?? "",
    description: project?.description ?? "",
    businessObjective: project?.businessObjective ?? "",
    status: project && project.status !== "ARCHIVED" ? project.status : "PLANNING",
    health: project?.health ?? "GREEN",
    priority: project?.priority ?? "MEDIUM",
    startDate: toDateInput(project?.startDate ?? null),
    targetDate: toDateInput(project?.targetDate ?? null),
    repositoryUrl: project?.repositoryUrl ?? "",
    productionUrl: project?.productionUrl ?? "",
    stagingUrl: project?.stagingUrl ?? "",
    tags: project?.tags.join(", ") ?? "",
    notes: project?.notes ?? "",
  };
}

function toInput(values: FormValues): ProjectInput {
  const orNull = (value: string) => (value.trim() ? value.trim() : null);
  return {
    name: values.name.trim(),
    projectCode: values.projectCode.trim().toUpperCase(),
    projectType: values.projectType,
    clientName: orNull(values.clientName),
    projectOwner: orNull(values.projectOwner),
    description: orNull(values.description),
    businessObjective: orNull(values.businessObjective),
    status: values.status,
    health: values.health,
    priority: values.priority,
    startDate: orNull(values.startDate),
    targetDate: orNull(values.targetDate),
    repositoryUrl: orNull(values.repositoryUrl),
    productionUrl: orNull(values.productionUrl),
    stagingUrl: orNull(values.stagingUrl),
    tags: values.tags.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean),
    notes: orNull(values.notes),
  };
}

/** Suggests a code from the name, e.g. "Ad Guide Portal" -> "AGP-001". */
function suggestCode(name: string): string {
  const letters = name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase())
    .join("")
    .slice(0, 6);
  return letters.length >= 2 ? `${letters}-001` : letters ? `${letters}${name.replace(/[^A-Za-z0-9]/g, "").slice(1, 3).toUpperCase()}-001` : "";
}

type Props = {
  project?: Project;
  submitLabel: string;
  onSubmit: (input: ProjectInput, technologies: Technology[]) => Promise<void>;
  onCancel: () => void;
};

export function ProjectForm({ project, submitLabel, onSubmit, onCancel }: Props) {
  const creating = !project;
  const [technologies, setTechnologies] = useState<Technology[]>(project?.technologies ?? []);
  const [formError, setFormError] = useState<string | null>(null);
  const [codeTouched, setCodeTouched] = useState(!creating);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: toFormValues(project) });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    const tags = toInput(values).tags;
    if (tags.length > 20 || tags.some((tag) => tag.length > 40)) {
      setError("tags", { message: "Up to 20 tags, each at most 40 characters" });
      return;
    }
    try {
      await onSubmit(toInput(values), cleanTechnologies(technologies));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && /code/i.test(error.message)) {
        setError("projectCode", { message: error.message });
      } else {
        setFormError(error instanceof Error ? error.message : "Could not save the project.");
      }
    }
  });

  const fieldError = (name: keyof FormValues) =>
    errors[name]?.message ? <p className="text-[11px] text-danger">{errors[name]?.message}</p> : null;

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Section title="Basics" description="What the project is and who it is for.">
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Field label="Project name" htmlFor="name" required error={fieldError("name")}>
            <Input
              id="name"
              autoFocus={creating}
              {...register("name", {
                onChange: (event) => {
                  if (!codeTouched) setValue("projectCode", suggestCode(event.target.value));
                },
              })}
            />
          </Field>
          <Field label="Project code" htmlFor="projectCode" required hint="Unique, e.g. CPH-001" error={fieldError("projectCode")}>
            <Input id="projectCode" className="uppercase" {...register("projectCode", { onChange: () => setCodeTouched(true) })} />
          </Field>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Project type" htmlFor="projectType" required>
            <Controller
              control={control}
              name="projectType"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="projectType"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PROJECT_TYPES.map((type) => <SelectItem key={type} value={type}>{TYPE_LABELS[type]}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="Client" htmlFor="clientName" hint="Internal or external client" error={fieldError("clientName")}>
            <Input id="clientName" {...register("clientName")} />
          </Field>
          <Field label="Project owner" htmlFor="projectOwner" hint="Responsible person" error={fieldError("projectOwner")}>
            <Input id="projectOwner" {...register("projectOwner")} />
          </Field>
        </div>
        <Field label="Description" htmlFor="description" hint="Project summary" error={fieldError("description")}>
          <Textarea id="description" rows={3} {...register("description")} />
        </Field>
        <Field label="Business objective" htmlFor="businessObjective" hint="Purpose and expected outcome" error={fieldError("businessObjective")}>
          <Textarea id="businessObjective" rows={3} {...register("businessObjective")} />
        </Field>
      </Section>

      <Section title="Status and schedule" description="Status is where the project is in its lifecycle; health is whether it is on track.">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Status" htmlFor="status">
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {EDITABLE_STATUSES.map((status) => <SelectItem key={status} value={status}>{STATUS_LABELS[status]}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="Health" htmlFor="health">
            <Controller
              control={control}
              name="health"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="health"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PROJECT_HEALTHS.map((health) => (
                      <SelectItem key={health} value={health}>
                        {HEALTH_LABELS[health]} <span className="text-muted-foreground">· {HEALTH_DESCRIPTIONS[health]}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="Priority" htmlFor="priority">
            <Controller
              control={control}
              name="priority"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="priority"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PRIORITIES.map((priority) => <SelectItem key={priority} value={priority}>{PRIORITY_LABELS[priority]}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Start date" htmlFor="startDate" hint="Planned or actual start" error={fieldError("startDate")}>
            <Input id="startDate" type="date" {...register("startDate")} />
          </Field>
          <Field label="Target date" htmlFor="targetDate" hint="Expected delivery" error={fieldError("targetDate")}>
            <Input id="targetDate" type="date" {...register("targetDate")} />
          </Field>
          <div className="self-end rounded-lg bg-muted/50 px-3 py-2 text-[11px] leading-5 text-muted-foreground">
            The completion date is recorded automatically when the project first goes Live.
          </div>
        </div>
      </Section>

      <Section title="Links" description="Never paste passwords or tokens into these fields.">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Repository URL" htmlFor="repositoryUrl" error={fieldError("repositoryUrl")}>
            <Input id="repositoryUrl" type="url" placeholder="https://" {...register("repositoryUrl")} />
          </Field>
          <Field label="Production URL" htmlFor="productionUrl" error={fieldError("productionUrl")}>
            <Input id="productionUrl" type="url" placeholder="https://" {...register("productionUrl")} />
          </Field>
          <Field label="Staging URL" htmlFor="stagingUrl" error={fieldError("stagingUrl")}>
            <Input id="stagingUrl" type="url" placeholder="https://" {...register("stagingUrl")} />
          </Field>
        </div>
      </Section>

      {creating && (
        <Section title="Technology stack" description="You can change this later on the project's Technology stack tab.">
          <TechnologyEditor value={technologies} onChange={setTechnologies} disabled={isSubmitting} />
        </Section>
      )}

      <Section title="Classification and notes">
        <Field label="Tags" htmlFor="tags" hint="Comma-separated, e.g. client-work, ecommerce" error={fieldError("tags")}>
          <Input id="tags" {...register("tags")} />
        </Field>
        <Field label="Notes" htmlFor="notes" error={fieldError("notes")}>
          <Textarea id="notes" rows={4} {...register("notes")} />
        </Field>
      </Section>

      {formError && <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-xs text-danger">{formError}</p>}

      <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-border/80 bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-7 lg:px-7">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>Cancel</Button>
        <Button type="submit" className="gap-2" disabled={isSubmitting}>
          <Save className="size-4" />
          {isSubmitting ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border/80 bg-card p-5 shadow-xs">
      <h2 className="text-[13px] font-semibold text-foreground">{title}</h2>
      {description && <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  required,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  required?: boolean;
  error?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs">
        {label}
        {required && <span className="text-danger"> *</span>}
        {hint && <span className="ml-1.5 font-normal text-muted-foreground">{hint}</span>}
      </Label>
      {children}
      {error}
    </div>
  );
}
