"use client";

import { ShieldAlert } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import type { SecretFinding } from "./api";

/**
 * Shown when the API finds what looks like a password or key. The writer can
 * go back and replace it with a vault reference, or confirm a false positive.
 * Private keys cannot be confirmed.
 */
export function SecretWarningDialog({
  state,
  onCancel,
  onConfirm,
}: {
  state: { findings: SecretFinding[]; blocking: boolean } | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={state !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <ShieldAlert className="size-5 text-danger" />
            {state?.blocking ? "Private keys cannot be stored here" : "This may contain a password or key"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            Documentation must not hold real credentials. Store the value in the password vault and write the vault item&apos;s name here instead.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border bg-muted/40 p-3 text-xs" aria-label="Possible secrets">
          {state?.findings.map((finding) => (
            <li key={`${finding.kind}:${finding.line}`} className="flex justify-between gap-3">
              <span className="font-medium text-foreground">{finding.kind}</span>
              <span className="text-muted-foreground">line {finding.line}</span>
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back and edit</AlertDialogCancel>
          {!state?.blocking && (
            <AlertDialogAction className="bg-danger text-white hover:bg-danger/90" onClick={onConfirm}>
              It is not a real secret, save anyway
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
