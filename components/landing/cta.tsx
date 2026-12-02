import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Reveal } from "@/components/shared/reveal";
import { Button } from "@/components/ui/button";

export function Cta() {
  return (
    <section className="px-6 py-24">
      <Reveal className="mx-auto max-w-4xl">
        <div className="relative overflow-hidden rounded-[2rem] bg-primary px-8 py-16 text-center text-primary-foreground shadow-[0_30px_80px_-40px_rgba(9,25,48,.8)] sm:px-16">
          <div className="absolute -right-20 -top-32 size-80 rounded-full border border-white/10" />
          <div className="absolute -right-8 -top-20 size-56 rounded-full border border-accent/30" />
          <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Ready to bank better?
          </h2>
          <p className="mt-4 text-lg text-primary-foreground/80 text-balance">
            Open your NovaBank account and bring every part of your financial life into focus.
          </p>
          <Button asChild size="lg" variant="secondary" className="mt-8">
            <Link href="/register">
              Open your free account
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </Reveal>
    </section>
  );
}
