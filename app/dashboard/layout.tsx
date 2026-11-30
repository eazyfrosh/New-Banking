"use client";

"use client";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/dashboard/app-shell";
import { useI18n } from "@/components/providers/i18n-provider";
import { getCustomerNav } from "@/lib/nav-config";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();

  return (
    <ProtectedRoute requiredRole="customer">
      <AppShell navItems={getCustomerNav(t)} roleLabel={t("role.customer")}>
        {children}
      </AppShell>
    </ProtectedRoute>
  );
}
