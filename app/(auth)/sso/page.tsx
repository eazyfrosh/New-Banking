import type { Metadata } from "next";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";

import { SsoHandler } from "@/components/auth/sso-handler";

export const metadata: Metadata = { title: "Signing In" };

export default function SsoPage() {
  return (
    <Suspense fallback={<Loader2 className="mx-auto size-8 animate-spin text-muted-foreground" />}>
      <SsoHandler />
    </Suspense>
  );
}
