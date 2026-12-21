"use client";
import * as React from "react";
import { MessageCircle } from "lucide-react";
import type { User } from "firebase/auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DemoChatPanel } from "./demo-chat-panel";
import type { DemoChatAction, DemoChatSnapshot } from "@/lib/banking/demo-support-types";

function ConnectedDemoSupport({ user }: { user: User }) {
  const [active, setActive] = React.useState(false);
  const [open, setOpen] = React.useState(false), [unread, setUnread] = React.useState(false);
  const request = React.useCallback(async <T,>(query = "", action?: DemoChatAction): Promise<T> => {
    const token = await user.getIdToken();
    const response = await fetch(`/api/demo-support${query}`, { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15000), ...(action ? { method: "POST", body: JSON.stringify(action) } : {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Support chat is temporarily unavailable.");
    return data as T;
  }, [user]);
  React.useEffect(() => {
    if (open) return;
    let live = true;
    let sequence = 0;
    const refresh = async () => {
      const id = ++sequence;
      if (document.hidden) { setActive(false); return; }
      try {
        const result = await request<DemoChatSnapshot>("?summary=1");
        if (live && id === sequence) {
          setUnread(result.unread);
          setActive(result.supportActive === true);
        }
      } catch {
        if (live && id === sequence) setActive(false);
      }
    };
    document.addEventListener("visibilitychange", refresh);
    void refresh(); const interval = window.setInterval(() => void refresh(), 15000);
    return () => { live = false; document.removeEventListener("visibilitychange", refresh); window.clearInterval(interval); };
  }, [open, request]);
  return <Dialog open={open} onOpenChange={value => { setActive(false); setOpen(value); }}>
    <DialogTrigger asChild><button type="button" title={active ? "Simulation profile owner active" : "Support"} aria-label={["Open support", active && "active", unread && "unread messages"].filter(Boolean).join(", ")} className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 inline-flex size-14 items-center justify-center rounded-full bg-cyan-700 text-white shadow-xl ring-1 ring-white/15 transition-colors hover:bg-cyan-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-500">{!open && <span aria-hidden="true" className="pointer-events-none absolute inset-2 rounded-full border border-cyan-300/50 motion-safe:animate-ping" style={{ animationDuration: "3s" }}/>}<MessageCircle aria-hidden="true" size={24} className="relative"/>
      {active && <span aria-hidden="true" className="absolute bottom-0 right-0 size-4 rounded-full border-2 border-white bg-emerald-400 shadow-md dark:border-slate-950" />}
      {unread && <span aria-hidden="true" className="absolute right-1 top-1 size-2.5 rounded-full bg-amber-300 ring-2 ring-cyan-700"/>}</button></DialogTrigger>
    <DialogContent showCloseButton={false} className="top-auto right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] left-auto h-[min(640px,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-[420px] translate-x-0 translate-y-0 gap-0 overflow-hidden rounded-2xl border-0 p-0">
      <DialogTitle className="sr-only">Support</DialogTitle>
      <DialogDescription className="sr-only">Private messages about this banking profile, answered by its EazyTool owner. Never send passwords, PINs or payment details.</DialogDescription>
      {open && <DemoChatPanel request={request} sender="customer" onClose={() => setOpen(false)}/>}
    </DialogContent>
  </Dialog>;
}
export function DemoSupportChat() {
  const { user } = useAuth();
  return user ? <ConnectedDemoSupport key={user.uid} user={user}/> : null;
}
