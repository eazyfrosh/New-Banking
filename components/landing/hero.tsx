"use client";

import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import { ArrowRight, ArrowUpRight, ShieldCheck, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";

export function Hero() {
  return (
    <section className="bg-mesh relative overflow-hidden px-6 pt-16 pb-24 sm:pt-24">
      <div className="mx-auto grid max-w-7xl items-center gap-16 lg:grid-cols-2">
        <div>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="border-border/60 bg-card/60 inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium shadow-sm backdrop-blur"
          >
            <Sparkles className="text-accent size-3.5" />
            Trusted by 2M+ people worldwide
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="mt-6 text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-6xl"
          >
            Banking, reimagined for how you actually live.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="text-muted-foreground mt-6 max-w-lg text-lg text-balance"
          >
            One elegant app for spending, saving, investing and borrowing —
            with instant transfers, smart insights, and security built into
            every tap.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="mt-8 flex flex-wrap items-center gap-3"
          >
            <Button asChild size="lg" variant="gradient">
              <Link href="/register">
                Open a free account
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href="#how-it-works">
                See how it works
                <ArrowUpRight className="size-4" />
              </a>
            </Button>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.45 }}
            className="text-muted-foreground mt-8 flex items-center gap-2 text-xs"
          >
            <ShieldCheck className="text-success size-4" />
            FDIC-style insured demo balances &middot; No hidden fees &middot; Cancel anytime
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 24 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2 }}
          className="relative mx-auto w-full max-w-lg"
        >
          <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] border border-white/60 bg-secondary shadow-2xl shadow-primary/15">
            <Image
              src="/hero-woman-phone.png"
              alt="Woman smiling while using her mobile banking app"
              fill
              priority
              sizes="(max-width: 1024px) 90vw, 520px"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-primary/25 via-transparent to-white/10" />
          </div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, delay: 0.6 }}
            className="glass absolute -bottom-5 left-5 rounded-2xl p-4 shadow-xl sm:-left-6 sm:bottom-8"
          >
            <div className="flex items-center gap-2.5">
              <div className="bg-success/15 flex size-8 items-center justify-center rounded-full">
                <ShieldCheck className="text-success size-4" />
              </div>
              <div>
                <p className="text-muted-foreground text-[10px]">Your money, protected</p>
                <p className="text-sm font-semibold">Secure by design</p>
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
