"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { signInWithCustomToken } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

import { getFirebaseAuth, getFirebaseDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";

export function SsoHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!token) return;

    let cancelled = false;
    (async () => {
      try {
        const credential = await signInWithCustomToken(getFirebaseAuth(), token);
        const snap = await getDoc(doc(getFirebaseDb(), COLLECTIONS.users, credential.user.uid));
        const role = snap.exists() ? snap.data().role : "customer";

        if (cancelled) return;
        toast.success("Signed in via Nexova.");
        router.push(role === "admin" ? "/admin" : "/dashboard");
        router.refresh();
      } catch (err) {
        console.error("SSO sign-in failed:", err);
        if (!cancelled) setError("This sign-in link is invalid or has expired.");
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (!token || error) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <ShieldAlert className="size-6" />
        </span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Sign-in link didn&apos;t work</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {error ?? "No sign-in token was provided."}
          </p>
        </div>
        <Link href="/login" className="text-primary text-sm font-medium underline-offset-4 hover:underline">
          Go to the regular sign-in page
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <Loader2 className="size-8 animate-spin text-muted-foreground" />
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Signing you in</h1>
        <p className="text-muted-foreground mt-1 text-sm">Connecting your Nexova account to Novaofficial…</p>
      </div>
    </div>
  );
}
