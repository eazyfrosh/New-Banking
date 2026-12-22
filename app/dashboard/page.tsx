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
  const { data: accounts, loading: accountsLoading, error: accountsError } = useAccounts(profile?.uid);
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

  const primary = accounts.find(account => account.isPrimary) ?? accounts.find(account => account.type === "current");
  const linkedStatus = profile?.eazyToolBankingStatus?.status;
  // Older profiles may only have a user status. A restriction always takes precedence.
  const statuses = [profile?.status, linkedStatus, primary?.status];
  const bankingStatus = statuses.includes("closed") ? "Closed"
    : statuses.includes("frozen") ? "Frozen"
    : profile?.status === "suspended" ? "Suspended"
    : !accountsLoading && !accountsError && profile?.status === "active" && (primary || linkedStatus === "active") ? "Active"
    : null;

  const activeLoan = loans.find((loan) => loan.status === "active");
  const portfolioValue = investments.reduce((sum, inv) => sum + investmentValue(inv), 0);
  const portfolioPnL = investments.reduce((sum, inv) => sum + investmentPnL(inv).amount, 0);

  return (
    <div className="flex flex-col gap-8 lg:gap-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Financial overview</p>
          <h1 className="text-3xl font-semibold tracking-[-0.035em]">
            {t("dashboard.welcome", { suffix: profile ? `, ${profile.firstName}` : "" })}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {t("dashboard.welcomeSubtitle")}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,.6fr)]">
        <Card className="relative min-h-64 overflow-hidden border-0 bg-primary text-primary-foreground shadow-[0_28px_60px_-35px_rgba(9,25,48,.8)]">
          <div className="absolute -right-20 -top-32 size-80 rounded-full border border-white/10" />
          <div className="absolute -bottom-36 right-14 size-72 rounded-full border border-accent/25" />
          <CardContent className="relative flex h-full flex-col justify-between py-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-white/75">{t("dashboard.totalBalance", { currency: displayCurrency })}</p>
              {bankingStatus && (
                <span role="status" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-slate-950/45 px-3 py-1.5 text-sm font-semibold text-white ring-1 ring-white/20">
                  <span aria-hidden="true" className={bankingStatus === "Active" ? "size-2.5 rounded-full bg-emerald-400" : "size-2.5 rounded-full bg-amber-400"} />
                  {bankingStatus}
                </span>
              )}
            </div>
            <div className="mt-10">
              <p className="text-4xl font-semibold tracking-[-0.045em] sm:text-5xl">
                <AnimatedCounter value={totalBalance} prefix={getCurrencyInfo(displayCurrency).symbol} decimals={2} />
              </p>
              <p className="mt-3 text-sm text-white/75">Banking simulation · Combined balance</p>
            </div>
          </CardContent>
        </Card>

        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Quick actions</h2>
            <span className="text-xs text-muted-foreground">Move money</span>
          </div>
          <QuickActions />
        </div>
      </div>

      <section>
        <div className="mb-4 flex items-end justify-between">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Accounts</p><h2 className="mt-1 text-xl font-semibold tracking-tight">Your money at a glance</h2></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {accountsLoading
          ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40" />)
          : accounts.map((account) => (
              <AccountCard key={account.id} account={account} displayCurrency={displayCurrency} rates={rates} />
            ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="border-border/70 lg:col-span-2">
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
                : CURRENCIES.filter((c) => c.code !== rates.base && c.code !== "NGN")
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
