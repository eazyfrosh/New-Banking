import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  BadgeDollarSign,
  Bell,
  Coins,
  CreditCard,
  Gauge,
  LayoutDashboard,
  LineChart,
  Megaphone,
  PiggyBank,
  Receipt,
  ScrollText,
  Settings,
  ShieldAlert,
  TicketCheck,
  Users,
  Wallet,
} from "lucide-react";
import { translate, type TranslationKey } from "@/lib/i18n/dashboard";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const customerNavKeys: Array<{ href: string; key: TranslationKey; icon: LucideIcon }> = [
  { href: "/dashboard", key: "nav.overview", icon: LayoutDashboard },
  { href: "/dashboard/transfer", key: "nav.transfer", icon: ArrowLeftRight },
  { href: "/dashboard/currency", key: "nav.currency", icon: Coins },
  { href: "/dashboard/transactions", key: "nav.transactions", icon: Receipt },
  { href: "/dashboard/cards", key: "nav.cards", icon: CreditCard },
  { href: "/dashboard/savings", key: "nav.savings", icon: PiggyBank },
  { href: "/dashboard/loans", key: "nav.loans", icon: BadgeDollarSign },
  { href: "/dashboard/investments", key: "nav.investments", icon: LineChart },
  { href: "/dashboard/bills", key: "nav.bills", icon: Wallet },
  { href: "/dashboard/notifications", key: "nav.notifications", icon: Bell },
  { href: "/dashboard/profile", key: "nav.profile", icon: Settings },
];

export function getCustomerNav(t: (key: TranslationKey) => string): NavItem[] {
  return customerNavKeys.map(({ href, key, icon }) => ({ href, label: t(key), icon }));
}

export const customerNav: NavItem[] = getCustomerNav((key) => translate("en", key));

export const adminNav: NavItem[] = [
  { href: "/admin", label: "Overview", icon: Gauge },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/transactions", label: "Transactions", icon: Receipt },
  { href: "/admin/loans", label: "Loans", icon: BadgeDollarSign },
  { href: "/admin/analytics", label: "Analytics", icon: LineChart },
  { href: "/admin/support", label: "Support tickets", icon: TicketCheck },
  { href: "/admin/fraud", label: "Fraud alerts", icon: ShieldAlert },
  { href: "/admin/broadcast", label: "Broadcast", icon: Megaphone },
  { href: "/admin/audit-log", label: "Audit log", icon: ScrollText },
];
