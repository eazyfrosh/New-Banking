"use client";

import { useI18n } from "@/components/providers/i18n-provider";
import { TransactionsExplorer } from "@/components/dashboard/transactions/transactions-explorer";

export default function TransactionsPage() {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("route.transactions")}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Search, filter and export your full transaction history.
        </p>
      </div>
      <TransactionsExplorer />
    </div>
  );
}
