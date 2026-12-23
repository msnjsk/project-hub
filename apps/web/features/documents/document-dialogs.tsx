"use client";

import { FileUp, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { documentsApi, secretFindingsOf, type SecretFinding } from "./api";
import { CATEGORY_LABELS, DOCUMENT_CATEGORIES, MAX_UPLOAD_MB, type DocumentCategory } from "./constants";
import { SecretWarningDialog } from "./secret-dialog";

function CategorySelect({ id, value, onChange, options }: { id: string; value: DocumentCategory; onChange: (value: DocumentCategory) => void; options: readonly DocumentCategory[] }) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as DocumentCategory)}>
      <SelectTrigger id={id} className="h-9 w-full text-xs"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map((item) => <SelectItem key={item} value={item}>{CATEGORY_LABELS[item]}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/** New Markdown document from a category template or blank. Opens it in the editor. */
export function NewDocumentDialog({
  projectId,
  open,
  onOpenChange,
  defaultCategory = "OTHER",
  categories = DOCUMENT_CATEGORIES,
}: {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultCategory?: DocumentCategory;
  categories?: readonly DocumentCategory[];
}) {
  const router = useRouter();
  const [category, setCategory] = useState<DocumentCategory>(defaultCategory);
  const [title, setTitle] = useState(CATEGORY_LABELS[defaultCategory]);
  const [titleTouched, setTitleTouched] = useState(false);
  const [template, setTemplate] = useState<"standard" | "blank">("standard");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCategory(defaultCategory);
    setTitle(defaultCategory === "OTHER" ? "" : CATEGORY_LABELS[defaultCategory]);
    setTitleTouched(false);
    setTemplate("standard");
  }, [open, defaultCategory]);

  const submit = async () => {
    if (!title.trim()) return;
    setBusy(true);
    try {
      const doc = await documentsApi.create(projectId, { title: title.trim(), category, template });
      toast.success(`Created "${doc.title}"`);
      onOpenChange(false);
      router.push(`/documents/${doc.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the document.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New document</DialogTitle>
          <DialogDescription>Standard templates come with the headings the company expects for that kind of document.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="doc-category" className="text-xs">Category</Label>
            <CategorySelect
              id="doc-category"
              value={category}
              options={categories}
              onChange={(next) => {
                setCategory(next);
                if (!titleTouched) setTitle(next === "OTHER" ? "" : CATEGORY_LABELS[next]);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="doc-title" className="text-xs">Title</Label>
            <Input id="doc-title" value={title} maxLength={250} required onChange={(event) => { setTitle(event.target.value); setTitleTouched(true); }} className="h-9 text-sm" />
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-medium">Start from</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["standard", category === "README" ? "Generated README" : "Standard template", category === "README" ? "21 sections, filled from the project" : "Category headings"],
                  ["blank", "Blank", "Just the title"],
                ] as const
              ).map(([id, label, hint]) => (
                <label key={id} className={`cursor-pointer rounded-lg border p-3 text-xs ${template === id ? "border-primary bg-primary/5" : "border-border"}`}>
                  <input type="radio" name="template" value={id} checked={template === id} onChange={() => setTemplate(id)} className="sr-only" />
                  <span className="block font-semibold text-foreground">{label}</span>
                  <span className="text-[11px] text-muted-foreground">{hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy || !title.trim()} className="gap-1.5"><Plus className="size-4" />{busy ? "Creating…" : "Create and edit"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Upload a Markdown or PDF file. */
export function UploadDocumentDialog({
  projectId,
  open,
  onOpenChange,
  onUploaded,
  defaultCategory = "OTHER",
  categories = DOCUMENT_CATEGORIES,
}: {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: () => void;
  defaultCategory?: DocumentCategory;
  categories?: readonly DocumentCategory[];
}) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<DocumentCategory>(defaultCategory);
  const [busy, setBusy] = useState(false);
  const [secrets, setSecrets] = useState<{ findings: SecretFinding[]; blocking: boolean } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setTitle("");
    setCategory(defaultCategory);
  }, [open, defaultCategory]);

  const tooLarge = file ? file.size > MAX_UPLOAD_MB * 1024 * 1024 : false;
  const wrongType = file ? !/\.(md|markdown|pdf)$/i.test(file.name) : false;

  const submit = async (allowPossibleSecrets = false) => {
    if (!file || tooLarge || wrongType) return;
    setBusy(true);
    try {
      const doc = await documentsApi.upload(projectId, file, { title: title.trim() || undefined, category, allowPossibleSecrets });
      toast.success(`Uploaded "${doc.title}"`);
      onOpenChange(false);
      onUploaded();
    } catch (err) {
      const found = secretFindingsOf(err);
      if (found) setSecrets(found);
      else toast.error(err instanceof Error ? err.message : "Could not upload the file.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Upload a document</DialogTitle>
            <DialogDescription>Markdown (.md) or PDF, up to {MAX_UPLOAD_MB} MB. Markdown becomes editable; PDFs are stored as they are.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="upload-file" className="text-xs">File</Label>
              <Input id="upload-file" type="file" accept=".md,.markdown,.pdf,text/markdown,application/pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="h-10 text-xs" />
              {tooLarge && <p className="text-[11px] text-danger">The file is larger than {MAX_UPLOAD_MB} MB.</p>}
              {wrongType && <p className="text-[11px] text-danger">Choose a .md, .markdown or .pdf file.</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="upload-category" className="text-xs">Category</Label>
              <CategorySelect id="upload-category" value={category} options={categories} onChange={setCategory} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="upload-title" className="text-xs">Title <span className="font-normal text-muted-foreground">(optional, defaults to the file name)</span></Label>
              <Input id="upload-title" value={title} maxLength={250} onChange={(event) => setTitle(event.target.value)} className="h-9 text-sm" />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={busy || !file || tooLarge || wrongType} className="gap-1.5"><FileUp className="size-4" />{busy ? "Uploading…" : "Upload"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <SecretWarningDialog
        state={secrets}
        onCancel={() => setSecrets(null)}
        onConfirm={() => {
          setSecrets(null);
          void submit(true);
        }}
      />
    </>
  );
}
