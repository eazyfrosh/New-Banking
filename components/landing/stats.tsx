import { Clock3, Eye, Globe2, ShieldCheck } from "lucide-react";
import { Reveal } from "@/components/shared/reveal";

const stats = [
  { icon: Clock3, title: "Always available", label: "Bank on your schedule" },
  { icon: ShieldCheck, title: "Secure by design", label: "Protection at every step" },
  { icon: Eye, title: "Clear by default", label: "No confusing fine print" },
  { icon: Globe2, title: "Built for life", label: "Money that moves with you" },
];

export function Stats() {
  return (
    <section className="border-y border-border/60 bg-card/60 px-6 py-8">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-5 gap-y-8 lg:grid-cols-4">
        {stats.map((stat, i) => (
          <Reveal key={stat.title} delay={i * 0.06} className="flex items-center gap-3 lg:justify-center">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary"><stat.icon className="size-4.5" /></span>
            <div><p className="text-sm font-semibold">{stat.title}</p><p className="mt-0.5 text-xs text-muted-foreground">{stat.label}</p></div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
