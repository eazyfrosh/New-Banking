import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

import { checkAndRecordAttempt, resetAttempts } from "@/lib/actions/rate-limit";

const EAZYTOOL_ORIGIN = "https://www.eazytool.app";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password || password.length > 4096) {
    return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
  }

  const emailKey = createHash("sha256").update(email).digest("hex");
  const attemptKey = `eazytool-login:${emailKey}`;
  const attempt = await checkAndRecordAttempt(attemptKey);
  if (!attempt.allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const sharedSecret = process.env.NOVABANK_SSO_SHARED_SECRET;
  if (!sharedSecret) {
    console.error("[sso/eazytool-login] NOVABANK_SSO_SHARED_SECRET is not configured.");
    return NextResponse.json({ error: "EazyTool sign-in is temporarily unavailable." }, { status: 503 });
  }

  try {
    const response = await fetch(`${EAZYTOOL_ORIGIN}/api/banking/auth/novabank`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-sso-secret": sharedSecret,
      },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    const data = (await response.json().catch(() => ({}))) as { token?: string };
    if (!response.ok || !data.token) {
      return NextResponse.json(
        { error: response.status === 429 ? "Too many attempts. Try again later." : "Incorrect email or password." },
        { status: response.status === 429 ? 429 : 401 },
      );
    }
    await resetAttempts(attemptKey);
    return NextResponse.json({ token: data.token });
  } catch (error) {
    console.error("[sso/eazytool-login] EazyTool request failed:", error);
    return NextResponse.json({ error: "EazyTool sign-in is temporarily unavailable." }, { status: 502 });
  }
}
