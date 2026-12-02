"use client";

import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";

export function Hero() {
  return (
    <section className="relative overflow-hidden px-5 pb-20 pt-12 sm:px-6 sm:pb-28 sm:pt-20">
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(120deg,var(--background)_15%,color-mix(in_oklch,var(--secondary)_65%,white)_100%)]" />
      <div className="absolute -left-40 top-10 -z-10 size-[32rem] rounded-full bg-accent/10 blur-3xl" />
      <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
        <div>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="inline-flex items-center gap-2 rounded-full border border-primary/10 bg-card/75 px-3.5 py-1.5 text-xs font-medium text-primary shadow-sm backdrop-blur"
          >
            <span className="size-1.5 rounded-full bg-accent" />
            Modern banking, without the noise
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="mt-7 max-w-2xl text-5xl font-semibold leading-[1.02] tracking-[-0.055em] text-balance sm:text-6xl xl:text-7xl"
          >
            Your money should feel <span className="text-primary">simple.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="mt-6 max-w-xl text-base leading-7 text-muted-foreground text-balance sm:text-lg"
          >
            Spend, save, invest and borrow from one beautifully clear account.
            NovaBank keeps everyday banking organized, protected and always within reach.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="mt-8 flex flex-wrap items-center gap-3"
          >
            <Button asChild size="lg" className="h-13 rounded-full px-7">
              <Link href="/register">
                Open a free account
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost" className="rounded-full px-5">
              <a href="#how-it-works">
                Explore NovaBank
              </a>
            </Button>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.45 }}
            className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted-foreground"
          >
            {["No monthly fees", "Clear controls", "Protected access"].map((item) => (
              <span key={item} className="flex items-center gap-1.5"><Check className="size-3.5 text-accent" />{item}</span>
            ))}
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 24 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2 }}
          className="relative mx-auto w-full max-w-2xl"
        >
          <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem] border border-white/70 bg-secondary shadow-[0_30px_80px_-35px_rgba(9,25,48,.45)] sm:rounded-[2.5rem]">
            <Image
              src="/novabank-hero-v2.png"
              alt="NovaBank customer managing her finances from her phone"
              fill
              priority
              sizes="(max-width: 1024px) 92vw, 650px"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-primary/25 via-transparent to-white/5" />
          </div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, delay: 0.6 }}
            className="glass absolute -bottom-6 left-4 rounded-2xl p-4 shadow-xl sm:-left-7 sm:bottom-8 sm:p-5"
          >
            <div className="flex items-center gap-2.5">
              <div className="bg-success/15 flex size-8 items-center justify-center rounded-full">
                <ShieldCheck className="text-success size-4" />
              </div>
              <div>
                <p className="text-muted-foreground text-[10px] uppercase tracking-[0.14em]">Protection active</p>
                <p className="text-sm font-semibold">Your account is secure</p>
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
