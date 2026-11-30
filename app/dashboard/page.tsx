"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Receipt } from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/i18n-provider";
import { useAccounts } from "@/hooks/use-accounts";
import { useTransactions } from "@/hooks/use-transactions";
import { useLoans } from "@/hooks/use-loans";
import { useInvestments } from "@/hooks/use-investments";
import { useExchangeRates } from "@/hooks/use-exchange-rates";
import { investmentValue, investmentPnL } from "@/lib/services/investments";
import { CURRENCIES, DEFAULT_CURRENCY, getCurrencyInfo } from "@/lib/currencies";
import { formatCurrency } from "@/lib/utils";
import type { Transaction } from "@/types";

import { AccountCard } from "@/components/dashboard/account-card";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { TransactionRow } from "@/components/dashboard/transaction-row";
import { TransactionReceiptDialog } from "@/components/shared/transaction-receipt-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { AnimatedCounter } from "@/components/shared/animated-counter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardPage() {
  const { profile } = useAuth();
  const { t } = useI18n();
  const { data: accounts, loading: accountsLoading } = useAccounts(profile?.uid);
  const { data: transactions, loading: txLoading } = useTransactions(profile?.uid);
  const { data: loans } = useLoans(profile?.uid);
  const { data: investments } = useInvestments(profile?.uid);
  const [selectedTx, setSelectedTx] = React.useState<Transaction | null>(null);

  const displayCurrency = profile?.currency || DEFAULT_CURRENCY;
  const { data: rates } = useExchangeRates(displayCurrency);

  // Accounts can hold different currencies, so a raw sum would be
  // meaningless - convert every account's balance into the user's display
  // currency using the live rate before summing.
  const totalBalance = React.useMemo(() => {
    if (!rates) return accounts.filter((a) => a.currency === displayCurrency).reduce((sum, a) => sum + a.balance, 0);
    return accounts.reduce((sum, acc) => {
      if (acc.currency === rates.base) return sum + acc.balance;
      const rate = rates.rates[acc.currency];
      if (!rate) return sum;
      return sum + acc.balance / rate;
    }, 0);
  }, [accounts, rates, displayCurrency]);

  const activeLoan = loans.find((loan) => loan.status === "active");
  const portfolioValue = investments.reduce((sum, inv) => sum + investmentValue(inv), 0);
  const portfolioPnL = investments.reduce((sum, inv) => sum + investmentPnL(inv).amount, 0);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("dashboard.welcome", { suffix: profile ? `, ${profile.firstName}` : "" })}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {t("dashboard.welcomeSubtitle")}
          </p>
        </div>
        <Card className="border-primary/20 bg-primary/5 py-3">
          <CardContent className="flex items-center gap-3 px-4">
            <div>
              <p className="text-muted-foreground text-xs">{t("dashboard.totalBalance", { currency: displayCurrency })}</p>
              <p className="text-xl font-semibold">
                <AnimatedCounter value={totalBalance} prefix={getCurrencyInfo(displayCurrency).symbol} decimals={2} />
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <QuickActions />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {accountsLoading
          ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40" />)
          : accounts.map((account) => (
              <AccountCard key={account.id} account={account} displayCurrency={displayCurrency} rates={rates} />
            ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
              <CardTitle>{t("dashboard.recentTransactions")}</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/transactions">
                {t("dashboard.viewAll")} <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="divide-border/60 divide-y">
            {txLoading ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="my-1.5 h-12" />)
            ) : transactions.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title={t("dashboard.noTransactions")}
                description={t("dashboard.recentActivity")}
              />
            ) : (
              transactions
                .slice(0, 6)
                .map((tx) => <TransactionRow key={tx.id} transaction={tx} onClick={setSelectedTx} />)
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("dashboard.loanStatus")}</CardTitle>
            </CardHeader>
            <CardContent>
              {activeLoan ? (
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("dashboard.outstanding")}</span>
                    <span className="font-medium">
                      {formatCurrency(activeLoan.outstandingBalance)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("dashboard.monthlyRepayment")}</span>
                    <span className="font-medium">
                      {formatCurrency(activeLoan.monthlyRepayment)}
                    </span>
                  </div>
                  <Button asChild size="sm" variant="outline" className="mt-2 w-full">
                    <Link href="/dashboard/loans">{t("dashboard.manageLoan")}</Link>
                  </Button>
                </div>
              ) : (
                <EmptyState
                  icon={Receipt}
                  title={t("dashboard.noActiveLoans")}
                  description={t("dashboard.applyLoanMinutes")}
                  action={
                    <Button asChild size="sm" variant="gradient">
                      <Link href="/dashboard/loans">{t("dashboard.applyNow")}</Link>
                    </Button>
                  }
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("dashboard.investmentPortfolio")}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{formatCurrency(portfolioValue)}</p>
              <p className={portfolioPnL >= 0 ? "text-success text-sm" : "text-destructive text-sm"}>
                {portfolioPnL >= 0 ? "+" : ""}
                {formatCurrency(portfolioPnL)} all-time
              </p>
              <Button asChild size="sm" variant="ghost" className="mt-2 w-full">
                <Link href="/dashboard/investments">
                  {t("dashboard.viewPortfolio")} <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>{t("dashboard.exchangeRates")}</CardTitle>
              <Button asChild variant="ghost" size="sm">
                <Link href="/dashboard/currency">
                  {t("dashboard.convert")} <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {!rates
                ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-5 w-full" />)
                : CURRENCIES.filter((c) => c.code !== rates.base)
                    .slice(0, 4)
                    .map((c) => {
                      const rate = rates.rates[c.code];
                      return (
                        <div key={c.code} className="flex items-center justify-between text-sm">
                          <span className="font-medium">
                            {c.flag} {rates.base}/{c.code}
                          </span>
                          <span>{rate ? rate.toFixed(2) : "—"}</span>
                        </div>
                      );
                    })}
            </CardContent>
          </Card>
        </div>
      </div>

      <TransactionReceiptDialog
        transaction={selectedTx}
        onOpenChange={(open) => !open && setSelectedTx(null)}
      />
    </div>
  );
}
