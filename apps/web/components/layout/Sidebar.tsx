"use client";

import {
  CalendarClock,
  Archive,
  BookOpenText,
  Boxes,
  CheckSquare2,
  ChevronLeft,
  CircleHelp,
  Cloud,
  FileCode2,
  FileText,
  FolderKanban,
  FolderPlus,
  Gauge,
  Globe2,
  HardDrive,
  LayoutDashboard,
  ListTodo,
  Milestone,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Smartphone,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import { projectsApi } from "@/features/projects/api";
import { useApi } from "@/hooks/use-api";

type SidebarProps = {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggle: () => void;
  onCloseMobile: () => void;
};

type NavItem = { label: string; icon: LucideIcon; href: string };

const navigationGroups: { title: string; items: NavItem[] }[] = [
  { title: "Overview", items: [{ label: "Dashboard", icon: LayoutDashboard, href: "/" }] },
  {
    title: "Project management",
    items: [
      { label: "All Projects", icon: FolderKanban, href: "/projects" },
      { label: "Create Project", icon: FolderPlus, href: "/projects/new" },
      { label: "Tasks", icon: ListTodo, href: "/tasks" },
      { label: "Roadmap", icon: Milestone, href: "/roadmap" },
      { label: "Milestones", icon: CheckSquare2, href: "/milestones" },
    ],
  },
  {
    title: "Documentation",
    items: [
      { label: "Technical Documents", icon: FileText, href: "/documents" },
      { label: "README Repository", icon: BookOpenText, href: "/documents/readme" },
      { label: "Build & Deployment Guides", icon: FileCode2, href: "/guides" },
    ],
  },
  {
    title: "Infrastructure",
    items: [
      { label: "Hosting & Servers", icon: Cloud, href: "/hosting" },
      { label: "Domains & SSL", icon: Globe2, href: "/domains" },
      { label: "Credentials Vault", icon: HardDrive, href: "/credentials" },
      { label: "Renewals", icon: CalendarClock, href: "/renewals" },
    ],
  },
  {
    title: "Mobile applications",
    items: [
      { label: "Mobile Apps", icon: Smartphone, href: "/mobile" },
      { label: "Google Play Releases", icon: Boxes, href: "/mobile/google-play" },
      { label: "App Store Releases", icon: Archive, href: "/mobile/app-store" },
    ],
  },
  {
    title: "Finance & subscriptions",
    items: [
      { label: "Subscriptions", icon: WalletCards, href: "/subscriptions" },
      { label: "Expenses", icon: Gauge, href: "/expenses" },
    ],
  },
  {
    title: "System",
    items: [
      { label: "Reports", icon: FileText, href: "/reports" },
      { label: "Backups", icon: Archive, href: "/backups" },
      { label: "Settings", icon: Settings2, href: "/settings" },
    ],
  },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/projects") return pathname === "/projects" || (pathname.startsWith("/projects/") && pathname !== "/projects/new");
  if (href === "/mobile") return pathname === "/mobile";
  if (href === "/subscriptions") return pathname === "/subscriptions";
  if (href === "/documents") return pathname === "/documents" || (pathname.startsWith("/documents/") && !pathname.startsWith("/documents/readme"));
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar({ collapsed, mobileOpen, onToggle, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  // Refreshes on every navigation so the health meter reflects edits.
  const { data: summary } = useApi(`summary:${pathname}`, projectsApi.summary);
  const onTrack = summary?.byHealth.GREEN ?? 0;
  const total = summary?.total ?? 0;
  const healthPercent = total ? Math.round((onTrack / total) * 100) : 0;

  const itemClass = (active: boolean) =>
    `group flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[12px] font-medium transition-colors ${collapsed ? "lg:justify-center lg:px-0" : ""} ${active ? "bg-primary/8 text-primary" : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"}`;

  return (
    <>
      {mobileOpen && (
        <button
          className="fixed inset-0 z-30 bg-foreground/30 backdrop-blur-[2px] lg:hidden"
          aria-label="Close navigation"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-border bg-card transition-all duration-200 ${collapsed ? "w-[76px]" : "w-[260px] lg:w-[250px]"} ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        <div className={`flex h-[68px] items-center border-b border-border px-4 ${collapsed ? "lg:justify-center lg:px-0" : "gap-3"}`}>
          <Link href="/" className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-[11px] font-extrabold tracking-tight text-primary-foreground shadow-sm" aria-label="Dashboard">
            CPH
          </Link>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold tracking-tight text-foreground">Company Project Hub</p>
              <p className="mt-0.5 truncate text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Operations workspace</p>
            </div>
          )}
          {!collapsed && (
            <Button variant="ghost" size="icon" className="ml-auto size-7 lg:hidden" aria-label="Close navigation" onClick={onCloseMobile}>
              <ChevronLeft className="size-4" />
            </Button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main">
          {navigationGroups.map((group) => (
            <div className="mb-5" key={group.title}>
              {!collapsed ? (
                <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground/80">{group.title}</p>
              ) : (
                <div className="mx-auto mb-2 h-px w-8 bg-border" />
              )}
              <div className="space-y-0.5">
                {group.items.map(({ label, icon: Icon, href }) => {
                  const active = isActive(pathname, href);
                  return (
                    <Link
                      key={label}
                      href={href}
                      title={collapsed ? label : undefined}
                      aria-current={active ? "page" : undefined}
                      onClick={onCloseMobile}
                      className={itemClass(active)}
                    >
                      <Icon className={`size-[16px] shrink-0 ${active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"}`} strokeWidth={1.8} />
                      {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
                      {!collapsed && active && <span className="size-1.5 rounded-full bg-primary" />}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={`border-t border-border p-3 ${collapsed ? "lg:px-2" : ""}`}>
          {!collapsed && summary && (
            <Link href="/projects?health=GREEN" className="mb-3 block rounded-xl bg-muted/50 p-3 transition-colors hover:bg-muted">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-foreground">Portfolio health</span>
                <span className="text-[10px] font-medium text-muted-foreground">{healthPercent}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-border/80">
                <div className="h-full rounded-full bg-success transition-all" style={{ width: `${healthPercent}%` }} />
              </div>
              <p className="mt-2 text-[10px] text-muted-foreground">
                {total ? `${onTrack} of ${total} active project${total === 1 ? " is" : "s are"} on track` : "No active projects yet"}
              </p>
            </Link>
          )}
          <Link href="/settings#help" onClick={onCloseMobile} className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground ${collapsed ? "lg:justify-center lg:px-0" : ""}`} title={collapsed ? "Help & support" : undefined}>
            <CircleHelp className="size-4 shrink-0" strokeWidth={1.8} />
            {!collapsed && <span>Help & support</span>}
          </Link>
          <div className={`mt-2 flex ${collapsed ? "justify-center" : "justify-end"}`}>
            <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
              {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            </Button>
          </div>
        </div>
      </aside>
    </>
  );
}
