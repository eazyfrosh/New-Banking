import Link from "next/link";
import { cn } from "@/lib/utils";

export function Logo({
  className,
  iconOnly = false,
}: {
  className?: string;
  iconOnly?: boolean;
}) {
  return (
    <Link
      href="/"
      className={cn("group flex items-center gap-2.5 font-semibold", className)}
    >
      <span className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] bg-primary text-primary-foreground shadow-sm ring-1 ring-white/10 transition-transform group-hover:-rotate-3">
        <svg viewBox="0 0 36 36" aria-hidden="true" className="size-7">
          <path d="M8 26V10l10 11V10l10 16" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M25.5 7.5h3v3" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </span>
      {!iconOnly && (
        <span className="text-[1.05rem] font-semibold tracking-[-0.035em]">
          Nova<span className="text-accent">Bank</span>
        </span>
      )}
    </Link>
  );
}
