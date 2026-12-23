"use client";

import {
  Archive,
  ChevronDown,
  Command,
  FileText,
  Home,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings2,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { NotificationsMenu } from "./NotificationsMenu";
import { projectsApi, type Project } from "@/features/projects/api";
import { HEALTH_DOTS, STATUS_LABELS } from "@/features/projects/constants";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEGMENT_LABELS: Record<string, string> = { projects: "Projects", new: "New project", import: "Import projects", edit: "Edit", documents: "Documents", readme: "README repository", tasks: "Tasks", roadmap: "Roadmap", milestones: "Milestones", hosting: "Hosting & servers", domains: "Domains & SSL", credentials: "Credentials vault", renewals: "Renewals", guides: "Build & deployment guides", mobile: "Mobile apps", "google-play": "Google Play releases", "app-store": "App Store releases", subscriptions: "Subscriptions", expenses: "Expenses", reports: "Reports", backups: "Backups", settings: "Settings" };

function breadcrumbsFor(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  if (!segments.length) return [{ label: "Dashboard", href: "/" }];
  return segments.map((segment, index) => ({
    label: UUID.test(segment) ? (segments[index - 1] === "documents" ? "Document" : "Project") : (SEGMENT_LABELS[segment] ?? segment),
    href: `/${segments.slice(0, index + 1).join("/")}`,
  }));
}

function initialsOf(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "U";
}

type TopbarProps = {
  userName: string;
  userEmail: string;
  darkMode: boolean;
  onToggleTheme: () => void;
  onToggleNavigation: () => void;
  onSignOut: () => void;
};

export function Topbar({ userName, userEmail, darkMode, onToggleTheme, onToggleNavigation, onSignOut }: TopbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const crumbs = breadcrumbsFor(pathname);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Project[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Debounced project search against the API. Archived projects are included so they can be found.
  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      projectsApi
        .list({ search: term, archived: "all", pageSize: 6 })
        .then((list) => !cancelled && setResults(list.items))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setSearching(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      }
      if (event.key === "Escape") setSearchOpen(false);
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const clearQuery = () => {
    setQuery("");
    if (searchRef.current) searchRef.current.value = "";
  };

  const openProject = (project: Project) => {
    clearQuery();
    setSearchOpen(false);
    router.push(`/projects/${project.id}`);
  };

  const showAllResults = () => {
    const term = query.trim();
    clearQuery();
    setSearchOpen(false);
    router.push(`/projects?search=${encodeURIComponent(term)}&archived=all`);
  };

  return (
    <header className="sticky top-0 z-20 flex h-[62px] items-center justify-between gap-3 border-b border-border/80 bg-card/95 px-4 backdrop-blur-md sm:px-6 lg:px-7">
      <div className="flex min-w-0 items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Toggle navigation" className="size-8 shrink-0 text-muted-foreground" onClick={onToggleNavigation}><Menu className="size-4" /></Button>
        <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-2 text-[11px] sm:flex">
          <Link href="/" className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground"><Home className="size-3.5" />Home</Link>
          {crumbs.map((crumb, index) => (
            <Fragment key={crumb.href}>
              <span className="text-border">/</span>
              {index === crumbs.length - 1 ? (
                <span className="truncate font-medium text-foreground" aria-current="page">{crumb.label}</span>
              ) : (
                <Link href={crumb.href} className="truncate text-muted-foreground hover:text-foreground">{crumb.label}</Link>
              )}
            </Fragment>
          ))}
        </nav>
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2.5">
        <Popover open={searchOpen} onOpenChange={setSearchOpen}>
          <PopoverAnchor asChild>
            <div className="relative hidden w-full max-w-[330px] md:block">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchRef}
                aria-label="Search projects"
                placeholder="Search projects..."
                suppressHydrationWarning
                defaultValue=""
                onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }}
                onFocus={() => setSearchOpen(true)}
                onKeyDown={(event) => { if (event.key === "Enter" && query.trim()) showAllResults(); }}
                className="h-8 border-border/80 bg-muted/35 pl-8 pr-14 text-[11px] focus-visible:bg-background"
              />
              {query && <button aria-label="Clear search" onClick={() => { clearQuery(); setSearchOpen(true); }} className="absolute right-10 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="size-3.5" /></button>}
              {!query && <span className="pointer-events-none absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-0.5 rounded border border-border bg-background px-1.5 py-0.5 text-[9px] text-muted-foreground"><Command className="size-2.5" />K</span>}
            </div>
          </PopoverAnchor>
          <PopoverContent align="start" className="w-[min(420px,calc(100vw-2rem))] p-2" onOpenAutoFocus={(event) => event.preventDefault()}>
            {!query.trim() ? (
              <p className="px-2 py-4 text-center text-xs text-muted-foreground">Search by name, code, client, tag or technology.</p>
            ) : searching && !results.length ? (
              <p className="px-2 py-5 text-center text-xs text-muted-foreground">Searching…</p>
            ) : results.length ? (
              <div className="space-y-1">
                <p className="px-2 pb-1 pt-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Projects</p>
                {results.map((project) => (
                  <button key={project.id} onClick={() => openProject(project)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-accent">
                    <span className="grid size-7 place-items-center rounded-md bg-primary/10 text-[9px] font-bold text-primary">{project.name.slice(0, 2).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-medium text-foreground">{project.name}</span>
                      <span className="block truncate text-[9px] text-muted-foreground">{project.projectCode}</span>
                    </span>
                    <span className={`size-1.5 rounded-full ${HEALTH_DOTS[project.health]}`} />
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] text-muted-foreground">{STATUS_LABELS[project.status]}</span>
                  </button>
                ))}
                <button onClick={showAllResults} className="mt-1 w-full rounded-lg px-2 py-2 text-center text-[10px] font-medium text-primary hover:bg-accent">See all results</button>
              </div>
            ) : (
              <p className="px-2 py-5 text-center text-xs text-muted-foreground">No projects match “{query.trim()}”.</p>
            )}
          </PopoverContent>
        </Popover>

        <NotificationsMenu />

        <Button variant="ghost" size="icon" aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"} title={darkMode ? "Switch to light mode" : "Switch to dark mode"} className="size-8 text-muted-foreground" onClick={onToggleTheme}>{darkMode ? <Sun className="size-[17px]" /> : <Moon className="size-[17px]" />}</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-9 gap-2 px-1.5 sm:px-2" aria-label="Profile menu">
              <Avatar className="size-7 border border-border"><AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">{initialsOf(userName)}</AvatarFallback></Avatar>
              <span className="hidden text-left sm:block"><span className="block text-[10px] font-semibold leading-4 text-foreground">{userName}</span><span className="block text-[9px] leading-3 text-muted-foreground">Workspace owner</span></span>
              <ChevronDown className="hidden size-3 text-muted-foreground sm:block" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel><span className="text-xs">{userName}</span><span className="block truncate pt-0.5 text-[10px] font-normal text-muted-foreground">{userEmail}</span></DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild><Link href="/settings#account"><UserRound className="size-4" />Account &amp; password</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link href="/settings"><Settings2 className="size-4" />Settings</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link href="/backups"><Archive className="size-4" />Backups</Link></DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onSignOut}><LogOut className="size-4" />Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
