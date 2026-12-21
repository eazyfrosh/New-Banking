import { NextResponse } from "next/server";
import { verifyIdTokenRest } from "@/lib/actions/identity-rest";
import { resolveDemoSupportProfile } from "@/lib/actions/demo-support-binding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
async function boundedBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const next = await reader.read(); if (next.done) break; size += next.value.byteLength; if (size > 12000) { await reader.cancel(); return null; } chunks.push(next.value); } }
  finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString("utf8");
}
async function handle(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ") || authorization.length > 16000) return reply({ error: "Sign in to your banking simulation to use chat." }, 401);
  const secret = process.env.NOVABANK_SSO_SHARED_SECRET;
  if (!secret || !process.env.NEXT_PUBLIC_FIREBASE_API_KEY) return reply({ error: "Support chat is temporarily unavailable." }, 503);
  let uid: string;
  try { uid = (await verifyIdTokenRest(authorization.slice(7), AbortSignal.timeout(8000))).uid; }
  catch { return reply({ error: "Your session could not be verified. Please sign in again." }, 401); }
  try {
    const profileId = await resolveDemoSupportProfile(uid);
    if (!profileId) return reply({ error: "Open this banking profile from your EazyTool banking dashboard to connect chat." }, 409);
    const target = new URL("https://www.eazytool.app/api/banking/demo-support/visitor");
    const query = new URL(request.url).searchParams;
    for (const key of ["before", "after", "summary"]) { const value = query.get(key); if (value !== null) target.searchParams.set(key, value); }
    const body = request.method === "POST" ? await boundedBody(request) : undefined;
    if (body === null) return reply({ error: "Message is too long." }, 413);
    const response = await fetch(target, { method: request.method, headers: { "Content-Type": "application/json", "x-sso-secret": secret, "x-demo-profile": profileId }, ...(body !== undefined ? { body } : {}), cache: "no-store", signal: AbortSignal.timeout(10000), redirect: "error" });
    const data = await response.json().catch(() => null);
    if (response.status === 401 || !data || (response.ok && request.method === "GET" && data.profileId !== profileId)) return reply({ error: "The support chat connection is not ready. Please try again later." }, 503);
    return reply(data, response.status);
  } catch { return reply({ error: "Support chat could not be reached. Please try again." }, 503); }
}
export const GET = handle;
export const POST = handle;
