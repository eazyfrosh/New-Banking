"use client";

"use client";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/dashboard/app-shell";
import { useI18n } from "@/components/providers/i18n-provider";
import { getCustomerNav } from "@/lib/nav-config";
import { useAuth } from "@/components/providers/auth-provider";
import { DemoSupportChat } from "@/components/banking/demo-support-chat";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const bankingStatus = profile?.eazyToolBankingStatus?.status;

  return (
    <ProtectedRoute requiredRole="customer">
      <AppShell navItems={getCustomerNav(t)} roleLabel={t("role.customer")}>
        {bankingStatus === "active" && (
          <div role="status" className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <span aria-hidden="true" className="size-2 rounded-full bg-emerald-500" />
            Account active
          </div>
        )}
        {bankingStatus && bankingStatus !== "active" && <div role="alert" className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-foreground"><p className="font-semibold">Bank Account is {bankingStatus === "frozen" ? "Frozen" : "Closed"}</p><p className="mt-1 text-muted-foreground">Online Payment are unavailable</p></div>}
        {children}
        <DemoSupportChat/>
      </AppShell>
    </ProtectedRoute>
  );
}
