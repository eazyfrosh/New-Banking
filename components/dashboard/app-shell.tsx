"use client";

import * as React from "react";
import { Menu } from "lucide-react";

import { useI18n } from "@/components/providers/i18n-provider";
import { Logo } from "@/components/shared/logo";
import { SidebarNav } from "@/components/dashboard/sidebar-nav";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import { NotificationBell } from "@/components/dashboard/notification-bell";
import { UserMenu } from "@/components/dashboard/user-menu";
import { DashboardSearch } from "@/components/dashboard/dashboard-search";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { NavItem } from "@/lib/nav-config";

export function AppShell({
  children,
  navItems,
  roleLabel,
}: {
  children: React.ReactNode;
  navItems: NavItem[];
  roleLabel: string;
}) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const { t } = useI18n();

  return (
    <div className="flex min-h-svh bg-secondary/35">
      <aside className="sticky top-0 hidden h-svh w-72 shrink-0 flex-col border-r border-sidebar-border/60 bg-sidebar px-4 py-5 text-sidebar-foreground lg:flex">
        <div className="flex items-center justify-between px-2 py-1">
          <Logo className="text-sidebar-foreground" />
        </div>
        <Badge variant="secondary" className="mx-2 mt-3 w-fit border-0 bg-white/8 text-[10px] uppercase tracking-wider text-sidebar-foreground/60">
          {roleLabel}
        </Badge>
        <p className="mx-3 mt-8 text-[10px] font-semibold uppercase tracking-[0.18em] text-sidebar-foreground/35">Workspace</p>
        <div className="mt-2 flex-1 overflow-y-auto">
          <SidebarNav items={navItems} />
        </div>
        <div className="mx-2 rounded-2xl border border-white/8 bg-white/5 p-4">
          <p className="text-xs font-medium">Need a hand?</p>
          <p className="mt-1 text-[11px] leading-4 text-sidebar-foreground/50">Visit the help centre for fast answers.</p>
        </div>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="bg-sidebar text-sidebar-foreground w-72 p-4">
          <SheetTitle className="sr-only">{t("shell.navigation")}</SheetTitle>
          <Logo className="text-sidebar-foreground px-2 py-2" />
          <Badge variant="secondary" className="mx-2 mt-1 w-fit">
            {roleLabel}
          </Badge>
          <div className="mt-6">
            <SidebarNav items={navItems} onNavigate={() => setMobileOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>

      <div className="flex min-h-svh flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/70 bg-background/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label={t("shell.openNavigation")}
          >
            <Menu className="size-5" />
          </Button>

          <DashboardSearch />

          <div className="ml-auto flex items-center gap-1.5">
            <ThemeToggle />
            <NotificationBell />
            <UserMenu />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1500px] flex-1 p-4 sm:p-6 lg:p-8 xl:p-10">{children}</main>
      </div>
    </div>
  );
}
