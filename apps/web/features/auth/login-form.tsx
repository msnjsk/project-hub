"use client";

import { LogIn } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, authApi } from "@/services/api";

/** Only follow same-site relative paths after login, never an absolute URL. */
function safeNext(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setError(null);
    try {
      await authApi.login(String(form.get("email") ?? ""), String(form.get("password") ?? ""));
      router.replace(safeNext(searchParams.get("next")));
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) setError("Too many attempts. Wait a minute and try again.");
      else if (err instanceof ApiError && err.status === 401) setError("Email or password is incorrect.");
      else if (err instanceof ApiError && err.status === 400) setError("Enter a valid email and password.");
      else setError("Could not reach the server. Try again shortly.");
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-border/80 bg-card p-6 shadow-xs" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full gap-2" disabled={submitting}>
        <LogIn className="size-4" />
        {submitting ? "Signing in…" : "Sign in"}
      </Button>
      <p className="text-center text-[11px] leading-5 text-muted-foreground">
        Forgotten the password? Reset it on the server with <code className="rounded bg-muted px-1">npm run db:seed-owner</code>.
      </p>
    </form>
  );
}
