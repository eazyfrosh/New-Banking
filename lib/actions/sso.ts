import "server-only";
import { randomBytes } from "crypto";

import { getAdminAuth, getAdminInitError } from "@/lib/firebase/admin";
import { initializeCustomerAccount } from "@/lib/actions/onboarding";

interface ProvisionInput {
  email: string;
  firstName: string;
  lastName: string;
}

export type ProvisionResult = { ok: true; token: string } | { ok: false; error: string };

/**
 * Single-sign-on entry point from Nexova's Banking Platform: given the
 * email/name of a user who already authenticated there, finds or creates
 * the matching Firebase Auth user here and mints a short-lived custom
 * token for the browser to exchange via signInWithCustomToken.
 *
 * A user provisioned this way gets a random, unknown password on this side
 * - they're never expected to type credentials directly into this app's own
 * /login form, only to arrive here via the SSO handoff.
 */
export async function provisionSsoUser(input: ProvisionInput): Promise<ProvisionResult> {
  const adminError = getAdminInitError();
  if (adminError) return { ok: false, error: `Admin SDK unavailable: ${adminError}` };

  try {
    const auth = await getAdminAuth();

    let uid: string;
    try {
      const existing = await auth.getUserByEmail(input.email);
      uid = existing.uid;
    } catch (err) {
      const code = err instanceof Error && "code" in err ? String((err as { code: string }).code) : "";
      if (code !== "auth/user-not-found") throw err;

      const created = await auth.createUser({
        email: input.email,
        password: randomBytes(24).toString("hex"),
        displayName: `${input.firstName} ${input.lastName}`,
        emailVerified: true,
      });
      uid = created.uid;

      const setup = await initializeCustomerAccount({
        uid,
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
      });
      if (!setup.ok) {
        await auth.deleteUser(uid).catch((cleanupErr) => {
          console.error("[sso] Failed to roll back auth user after setup failure:", cleanupErr);
        });
        return { ok: false, error: setup.error };
      }
    }

    const token = await auth.createCustomToken(uid);
    return { ok: true, token };
  } catch (err) {
    console.error("[sso] provisionSsoUser failed:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}
