"use client";

import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** A labelled form field with an optional error. */
export function Field({ id, label, hint, error, className = "", children }: { id: string; label: string; hint?: string; error?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <Label htmlFor={id} className="text-xs">
        {label}
        {hint && <span className="ml-1 font-normal text-muted-foreground">{hint}</span>}
      </Label>
      {children}
      {error && <p className="text-[11px] text-danger">{error}</p>}
    </div>
  );
}

/** Select over a fixed list. `none` adds an empty choice that maps to null. */
export function ChoiceSelect<T extends string>({
  id,
  value,
  onChange,
  options,
  labels,
  none,
  ariaLabel,
  className = "h-9 text-xs",
  disabled,
}: {
  id?: string;
  value: T | null;
  onChange: (value: T | null) => void;
  options: readonly T[];
  labels: Record<T, string> | ((value: T) => string);
  none?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const label = (option: T) => (typeof labels === "function" ? labels(option) : labels[option]);
  return (
    <Select value={value ?? "__none"} disabled={disabled} onValueChange={(next) => onChange(next === "__none" ? null : (next as T))}>
      <SelectTrigger id={id} aria-label={ariaLabel} className={className}><SelectValue /></SelectTrigger>
      <SelectContent>
        {none !== undefined && <SelectItem value="__none">{none}</SelectItem>}
        {options.map((option) => <SelectItem key={option} value={option}>{label(option)}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export const pill = "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold";

export function Pill({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`${pill} ${tone}`}>{children}</span>;
}

/** "" ↔ null for optional text and date inputs. */
export const orNull = (value: string) => (value.trim() ? value.trim() : null);
