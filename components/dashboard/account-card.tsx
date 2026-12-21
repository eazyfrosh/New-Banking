import { CreditCard, PiggyBank, Vault } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { AnimatedCounter } from "@/components/shared/animated-counter";
import type { RatesResult } from "@/lib/actions/currency-actions";
import { currencyDecimals, getCurrencyInfo } from "@/lib/currencies";
import { formatCurrency, maskAccountNumber } from "@/lib/utils";
import type { Account } from "@/types";

const iconByType = {
  current: CreditCard,
  savings: PiggyBank,
  fixed_deposit: Vault,
} as const;

export function AccountCard({
  account,
  profileStatus,
  displayCurrency,
  rates,
}: {
  account: Account;
  profileStatus?: Account["status"] | "suspended";
  /** The user's preferred display currency (Profile > Preferences). When it
   * differs from the account's own currency, a converted equivalent is
   * shown alongside the real balance - the stored balance itself never
   * changes, only what's shown next to it. */
  displayCurrency?: string;
  rates?: RatesResult;
}) {
  const status = profileStatus && profileStatus !== "active"
    ? profileStatus
    : account.status ?? (account.isPrimary ? profileStatus : undefined);
  const Icon = iconByType[account.type];
  const currency = getCurrencyInfo(account.currency);

  const showConverted = !!displayCurrency && !!rates && displayCurrency !== account.currency;
  let convertedAmount: number | null = null;
  if (showConverted && rates) {
    if (rates.base === account.currency) {
      const rate = rates.rates[displayCurrency!];
      if (rate) convertedAmount = account.balance * rate;
    } else if (rates.base === displayCurrency) {
      const rate = rates.rates[account.currency];
      if (rate) convertedAmount = account.balance / rate;
    }
  }

  return (
    <Card className="relative overflow-hidden border-border/70 bg-card shadow-sm transition-all hover:border-primary/20 hover:shadow-md">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-accent to-transparent opacity-80" />
      <CardContent className="relative flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="flex size-10 items-center justify-center rounded-xl bg-secondary text-primary">
            <Icon className="size-5" />
          </span>
          <div className="flex items-center gap-1.5">
            <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-[10px] font-medium">
              {currency.flag} {account.currency}
            </span>
            {account.isPrimary && (
              <span className="bg-success/15 text-success rounded-full px-2 py-0.5 text-[10px] font-medium">
                Primary
              </span>
            )}
          </div>
        </div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">{account.name}</span>
            <span className={status === "active"
              ? "inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-800 dark:text-emerald-300"
              : "inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 font-semibold text-muted-foreground"}>
              <span aria-hidden="true" className={status === "active" ? "size-2.5 rounded-full bg-emerald-500" : "size-2.5 rounded-full bg-current"} />
              Simulation · {status ? status.charAt(0).toUpperCase() + status.slice(1) : "Status unavailable"}
            </span>
          </div>
          <p className="mt-1 text-2xl font-semibold tracking-tight">
            <AnimatedCounter
              value={account.balance}
              prefix={currency.symbol}
              decimals={currencyDecimals(account.currency)}
            />
          </p>
          {convertedAmount !== null && (
            <p className="text-muted-foreground mt-0.5 text-xs">
              &asymp; {formatCurrency(convertedAmount, displayCurrency)}
            </p>
          )}
        </div>
        <div className="text-muted-foreground flex items-center justify-between text-xs">
          <span>{maskAccountNumber(account.accountNumber)}</span>
          {account.interestRate && <span>{account.interestRate}% APY</span>}
        </div>
      </CardContent>
    </Card>
  );
}
