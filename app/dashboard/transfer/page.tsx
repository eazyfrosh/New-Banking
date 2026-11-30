"use client";

import { useI18n } from "@/components/providers/i18n-provider";
import { TransferForm } from "@/components/dashboard/transfer/transfer-form";

export default function TransferPage() {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("route.transfer")}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Send money instantly within Novaofficial, to any bank, or internationally.
        </p>
      </div>
      <TransferForm />
    </div>
  );
}
