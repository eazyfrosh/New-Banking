import Link from "next/link";
import { ArrowLeftRight, CreditCard, PiggyBank, Receipt } from "lucide-react";

const actions = [
  { href: "/dashboard/transfer", label: "Send money", icon: ArrowLeftRight },
  { href: "/dashboard/bills", label: "Pay bills", icon: Receipt },
  { href: "/dashboard/savings", label: "Add savings", icon: PiggyBank },
  { href: "/dashboard/cards", label: "Manage cards", icon: CreditCard },
];

export function QuickActions() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
      {actions.map((action) => (
        <Link
          key={action.label}
          href={action.href}
          className="group flex min-h-24 flex-col items-start justify-between rounded-2xl border border-border/70 bg-card p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-md"
        >
          <span className="flex size-9 items-center justify-center rounded-xl bg-secondary text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
            <action.icon className="size-4.5" />
          </span>
          <span className="text-sm font-medium">{action.label}</span>
        </Link>
      ))}
    </div>
  );
}
