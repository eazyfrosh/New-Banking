"use client";

"use client";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/dashboard/app-shell";
import { useI18n } from "@/components/providers/i18n-provider";
import { getCustomerNav } from "@/lib/nav-config";
import { useAuth } from "@/components/providers/auth-provider";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const bankingStatus = profile?.eazyToolBankingStatus?.status;

  return (
    <ProtectedRoute requiredRole="customer">
      <AppShell navItems={getCustomerNav(t)} roleLabel={t("role.customer")}>
        {bankingStatus && bankingStatus !== "active" && <div role="alert" className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-foreground"><p className="font-semibold">Banking account {bankingStatus}</p><p className="mt-1 text-muted-foreground">Outgoing payments are unavailable. Manage this status in EazyTool or contact support.</p></div>}
        {children}
      </AppShell>
    </ProtectedRoute>
  );
}
