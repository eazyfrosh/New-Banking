import "server-only";
import { getAdminDb } from "@/lib/firebase/admin";

const validId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);
export function managedDemoProfileId(uid: string) {
  const prefix = "eazytool_";
  const id = uid.startsWith(prefix) ? uid.slice(prefix.length) : "";
  return /^bank_[a-f0-9-]{36}$/.test(id) ? id : null;
}
// Legacy email-based identities must never be rebound to a different owner's profile.
export function nextLegacyBinding(existing: { profileId?: string; disabled?: boolean } | undefined, profileId: string) {
  if (!validId(profileId)) throw new Error("Invalid demo profile.");
  if (existing?.disabled || (existing?.profileId && existing.profileId !== profileId)) return { profileId: existing.profileId ?? profileId, disabled: true };
  return { profileId, disabled: false };
}
export async function linkLegacyDemoSupport(uid: string, profileId: string) {
  const db = getAdminDb(), ref = db.collection("bankDemoSupportBindings").doc(uid);
  await db.runTransaction(async transaction => {
    const existing = (await transaction.get(ref)).data();
    transaction.set(ref, nextLegacyBinding(existing, profileId));
  });
}
export async function resolveDemoSupportProfile(uid: string) {
  const managed = managedDemoProfileId(uid);
  if (managed) return managed;
  const binding = (await getAdminDb().collection("bankDemoSupportBindings").doc(uid).get()).data();
  return !binding?.disabled && validId(binding?.profileId) ? binding.profileId : null;
}
