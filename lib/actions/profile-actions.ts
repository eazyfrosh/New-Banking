"use server";

import { getAdminDb, getAdminInitError } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hashSecret } from "@/lib/actions/crypto";
import { restUpdateUserDisplayName, verifyIdTokenRest } from "@/lib/actions/identity-rest";
import { canSelfEditProfileName } from "@/lib/profile-access";

export async function setTransactionPin(userId: string, pin: string) {
  const adminError = getAdminInitError();
  if (adminError) return { ok: false as const, error: `Server is not configured: ${adminError}` };
  if (!/^\d{4}$/.test(pin)) return { ok: false as const, error: "PIN must be 4 digits." };

  try {
    await getAdminDb().collection(COLLECTIONS.users).doc(userId).update({
      transactionPin: hashSecret(pin),
      updatedAt: new Date().toISOString(),
    });
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to set PIN." };
  }
}

interface CustomerProfileUpdate {
  currency?: string;
  language?: string;
  notificationPrefs?: { email: boolean; push: boolean; sms: boolean };
}

function normalizeNamePart(value: string, label: string): string {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length < 2 || normalized.length > 50) {
    throw new Error(`${label} must be between 2 and 50 characters.`);
  }
  if (!/^[\p{L}\p{M} .'-]+$/u.test(normalized)) {
    throw new Error(`${label} contains unsupported characters.`);
  }
  return normalized;
}

/**
 * A deliberately narrow exception to the normal KYC lock: only the signed-in
 * account on the explicit allowlist may change its own first and last name.
 * The ID token is verified on the server, so changing the client UI or calling
 * this action manually cannot grant access to another account.
 */
export async function updateOwnProfileName(
  idToken: string,
  data: { firstName: string; lastName: string }
) {
  const adminError = getAdminInitError();
  if (adminError) return { ok: false as const, error: `Server is not configured: ${adminError}` };

  try {
    const identity = await verifyIdTokenRest(idToken);
    // Profile-specific EazyTool Firebase identities may intentionally have no
    // Auth email, so reject a conflicting token email but authorize against
    // the Firestore profile that is cryptographically linked by the token UID.
    if (identity.email && !canSelfEditProfileName(identity.email)) {
      return { ok: false as const, error: "This account does not have access to edit its profile name." };
    }

    const firstName = normalizeNamePart(data.firstName, "First name");
    const lastName = normalizeNamePart(data.lastName, "Last name");
    const userRef = getAdminDb().collection(COLLECTIONS.users).doc(identity.uid);
    const snapshot = await userRef.get();
    const profile = snapshot.data();
    if (!profile || !canSelfEditProfileName(String(profile.email ?? ""))) {
      return { ok: false as const, error: "The authorized profile could not be found." };
    }

    await restUpdateUserDisplayName(identity.uid, `${firstName} ${lastName}`);
    await userRef.update({
      firstName,
      lastName,
      selfManagedName: true,
      updatedAt: new Date().toISOString(),
    });

    return { ok: true as const, firstName, lastName };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to update profile name." };
  }
}

/**
 * Customers may only change their own preferences here (currency, language,
 * notification channels) - never identity/KYC fields (name, date of birth,
 * phone, address, occupation). Profile pictures use a separate, authenticated
 * photo-only upload route; they do not change verified identity or KYC. Only the admin portal's
 * adminUpdateProfile can change those, since they must be verifiable and
 * audited, except for the single server-verified name exception above. The
 * allowlist check below is a runtime check, not just a
 * TypeScript type: a manually crafted request bypasses the type system
 * entirely, so this is the actual enforcement boundary.
 */
export async function updateProfileDetails(userId: string, data: CustomerProfileUpdate) {
  const adminError = getAdminInitError();
  if (adminError) return { ok: false as const, error: `Server is not configured: ${adminError}` };

  const allowed = new Set(["currency", "language", "notificationPrefs"]);
  const disallowed = Object.keys(data as Record<string, unknown>).filter((key) => !allowed.has(key));
  if (disallowed.length > 0) {
    return {
      ok: false as const,
      error: `You cannot update: ${disallowed.join(", ")}. Contact an administrator to change identity or KYC details.`,
    };
  }

  try {
    await getAdminDb().collection(COLLECTIONS.users).doc(userId).update({
      ...data,
      updatedAt: new Date().toISOString(),
    });
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Failed to update profile." };
  }
}
