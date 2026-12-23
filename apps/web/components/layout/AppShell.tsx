"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";

import { NavigationProgress } from "@/components/layout/NavigationProgress";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { Toaster } from "@/components/ui/sonner";
import { useSession } from "@/features/auth/session-provider";

const THEME_KEY = "company-project-hub:theme";
const SIDEBAR_KEY = "company-project-hub:sidebar-collapsed";

/** Sidebar, top bar, theme and toasts shared by every signed-in page (PRD §7.1). */
export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    setDarkMode(window.localStorage.getItem(THEME_KEY) === "dark");
    setCollapsed(window.localStorage.getItem(SIDEBAR_KEY) === "true");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    window.localStorage.setItem(THEME_KEY, darkMode ? "dark" : "light");
  }, [darkMode]);

  const toggleCollapsed = () =>
    setCollapsed((value) => {
      window.localStorage.setItem(SIDEBAR_KEY, String(!value));
      return !value;
    });

  const toggleNavigation = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) toggleCollapsed();
    else setMobileOpen((value) => !value);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Suspense>
        <NavigationProgress />
      </Suspense>
      <Sidebar collapsed={collapsed} mobileOpen={mobileOpen} onToggle={toggleCollapsed} onCloseMobile={() => setMobileOpen(false)} />
      <div className={`min-h-screen transition-[margin] duration-200 ${collapsed ? "lg:ml-[76px]" : "lg:ml-[250px]"}`}>
        <Topbar
          userName={user.name}
          userEmail={user.email}
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((value) => !value)}
          onToggleNavigation={toggleNavigation}
          onSignOut={() => void signOut()}
        />
        <main className="mx-auto max-w-[1600px] px-4 pb-8 pt-6 sm:px-6 lg:px-7">{children}</main>
      </div>
      <Toaster position="bottom-right" closeButton />
    </div>
  );
}
