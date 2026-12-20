import "server-only";
import { createHash, randomBytes } from "crypto";

import { getAdminAuth, getAdminDb, getAdminInitError } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { initializeCustomerAccount } from "@/lib/actions/onboarding";
import { reconcileEazyToolLedger, parseDeletedTransactions, type DeletedTransaction, type NativeLedger } from "@/lib/actions/ledger-sync";
import { mergeProfilePhoto } from "@/lib/actions/profile-photo-store";
import { parseProfilePhoto, type ProfilePhoto } from "@/lib/profile-photo";
import { parseLinkedAccount, resolveLinkedAccount, type LinkedAccount } from "@/lib/actions/linked-account";
import { parseSyncedAccountStatus, applyEazyToolAccountStatus, type SyncedAccountStatus } from "@/lib/actions/account-status";

const SELF_SERVICE_NAME_EMAIL = "bankingandfinance251@gmail.com";

function canPreserveSelfManagedName(email: unknown): boolean {
  return typeof email === "string" && email.trim().toLowerCase() === SELF_SERVICE_NAME_EMAIL;
}

export interface NexovaTransaction {
  id: string;
  type: string;
  direction: "credit" | "debit";
  amount: number;
  currency: string;
  status: string;
  reference: string;
  description: string;
  counterparty?: string;
  counterpartyAccount?: string;
  recipientBank?: string;
  fee?: number;
  note?: string;
  noteType?: "note" | "warning";
  createdAt: string;
  novaBankTransactionId?: string;
  novaBankUserId?: string;
  novaBankAccountId?: string;
}

export function normalizeTransactionNote(note: unknown, noteType: unknown) {
  if (note !== undefined && (typeof note !== "string" || note.length > 2000)) throw new Error("Transaction note must be text of at most 2000 characters.");
  if (noteType !== undefined && noteType !== "note" && noteType !== "warning") throw new Error("Transaction message type must be note or warning.");
  return { note: typeof note === "string" ? note.replace(/\r\n?/g, "\n").trim() : "", noteType: noteType === "warning" ? "warning" as const : "note" as const };
}

interface ProvisionInput {
  supportProfileId?: string;
  accountStatus?: SyncedAccountStatus;
  deletedTransactions?: DeletedTransaction[];
  ledgerAccount?: LinkedAccount;
  profilePhoto?: ProfilePhoto;
  ledgerSyncVersion?: number;
  bankingProfileId?: string;
  email: string;
  firstName: string;
  lastName: string;
  /** Optional Banking Platform password, supplied only over the authenticated server-to-server provisioning request. */
  password?: string;
  /** The licensee's current balance on Nexova's Banking Platform, mirrored onto this account's Current Account balance on every handoff. */
  balance?: number;
  /** The licensee's full Nexova transaction history, mirrored into this account's own transactions collection on every handoff. */
  transactions?: NexovaTransaction[];
}

export type ProvisionResult = { ok: true; token: string; accountStatus?: SyncedAccountStatus; deletedTransactionIds?: string[]; ledgerSyncVersion?: number; linkedAccountId?: string; nativeLedger?: NativeLedger; profilePhoto?: ProfilePhoto } | { ok: false; error: string };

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
    const incomingStatus = input.accountStatus === undefined ? undefined : parseSyncedAccountStatus(input.accountStatus);
    if (incomingStatus && ![2, 3].includes(input.ledgerSyncVersion ?? 0)) return { ok: false, error: "Account status requires ledger synchronization." };
    const deletedTransactions = input.deletedTransactions === undefined ? [] : parseDeletedTransactions(input.deletedTransactions);
    if (deletedTransactions.length && ![2, 3].includes(input.ledgerSyncVersion ?? 0)) return { ok: false, error: "Deletion requires ledger synchronization." };
    if (input.ledgerSyncVersion !== undefined && ![2, 3].includes(input.ledgerSyncVersion)) return { ok: false, error: "Unsupported ledger synchronization protocol." };
    const linkedAccount = input.ledgerSyncVersion === 3 ? parseLinkedAccount(input.ledgerAccount) : undefined;
    if (input.ledgerAccount && !linkedAccount) return { ok: false, error: "Account synchronization requires protocol 3." };
    // Validate every message before writing profiles, balances or transaction records.
    const transactions = input.transactions?.map(tx => ({ ...tx, ...normalizeTransactionNote(tx.note, tx.noteType) }));
    const incomingPhoto = parseProfilePhoto(input.profilePhoto);
    if (input.ledgerSyncVersion === 2 && (typeof input.balance !== "number" || !Number.isFinite(input.balance) || !transactions)) return { ok: false, error: "Invalid ledger synchronization request." };
    if (linkedAccount && (typeof input.balance !== "number" || !Number.isFinite(input.balance) || input.balance < 0 || !Number.isSafeInteger(Math.round(input.balance * 100)) || !transactions || transactions.some(tx => tx.currency !== linkedAccount.currency))) return { ok: false, error: "Invalid linked account ledger." };
    const auth = await getAdminAuth();

    let uid: string;
    try {
      const existing = input.bankingProfileId
        ? await auth.getUser(`eazytool_${input.bankingProfileId}`)
        : await auth.getUserByEmail(input.email);
      uid = existing.uid;
    } catch (err) {
      const code = err instanceof Error && "code" in err ? String((err as { code: string }).code) : "";
      if (code !== "auth/user-not-found") throw err;

      const created = await auth.createUser({
        ...(input.bankingProfileId
          ? { uid: `eazytool_${input.bankingProfileId}` }
          : {
              email: input.email,
              password: input.password ?? randomBytes(24).toString("hex"),
              emailVerified: true,
            }),
        displayName: `${input.firstName} ${input.lastName}`,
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

    if (input.supportProfileId && !input.bankingProfileId) {
      // Optional chat binding must not interrupt account sign-in or ledger synchronization.
      try { const { linkLegacyDemoSupport } = await import("@/lib/actions/demo-support-binding"); await linkLegacyDemoSupport(uid, input.supportProfileId); }
      catch { console.warn("[sso] Legacy demo chat binding was not saved."); }
    }

    // Refresh existing customer profiles as well as newly provisioned accounts.
    // Once the explicitly allowed account has chosen a dashboard name, preserve
    // it instead of replacing it with EazyTool's source name on every sync.
    const existingProfileRef = getAdminDb().collection(COLLECTIONS.users).doc(uid);
    // Optional call keeps older connector/test doubles compatible; real
    // Firestore DocumentReference instances always provide get().
    const existingProfile = await existingProfileRef.get?.();
    const existingData = existingProfile?.data();
    const preserveSelfManagedName =
      existingData?.selfManagedName === true && canPreserveSelfManagedName(existingData.email);
    const firstName = preserveSelfManagedName
      ? String(existingData?.firstName ?? input.firstName)
      : input.firstName;
    const lastName = preserveSelfManagedName
      ? String(existingData?.lastName ?? input.lastName)
      : input.lastName;
    await auth.updateUser(uid, {
      displayName: `${firstName} ${lastName}`.trim(),
      ...(input.password ? { password: input.password, emailVerified: true } : {}),
    });
    await getAdminDb().collection(COLLECTIONS.users).doc(uid).set({
      email: input.email, firstName, lastName,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
    const profilePhoto = await mergeProfilePhoto(uid, incomingPhoto);
    let currentAccountId: string | undefined;
    let nativeLedger: NativeLedger | undefined;
    let accountStatus: SyncedAccountStatus | undefined;
    // Remove only NovaBank's old onboarding fixtures. Preserve customer actions.
    const db = getAdminDb();
    await db.runTransaction(async (transaction) => {
      const ledger = await transaction.get(db.collection(COLLECTIONS.transactions).where("userId", "==", uid));
      for (const doc of ledger.docs) {
        if (!doc.id.startsWith(`tx_${uid}_seed_`)) continue;
        transaction.set(db.collection("starterTransactionArchive").doc(doc.id), doc.data());
        transaction.delete(doc.ref);
      }
    });
    if (typeof input.balance === "number" && Number.isFinite(input.balance)) {
      currentAccountId = linkedAccount ? await resolveLinkedAccount(uid, linkedAccount) : await resolveCurrentAccount(uid);
      if (incomingStatus) accountStatus = await applyEazyToolAccountStatus(uid, currentAccountId, incomingStatus, !linkedAccount);
      // Older EazyTool deployments can ignore the added response fields while
      // the receiver already preserves their native NovaBank transfers.
      nativeLedger = await reconcileEazyToolLedger(uid, currentAccountId, input.balance, transactions ?? [], deletedTransactions);
    }

    if (!nativeLedger && transactions?.length) {
      currentAccountId ??= await resolveCurrentAccount(uid);
      await syncTransactions(uid, transactions, currentAccountId);
    }

    const token = await auth.createCustomToken(uid);
    return { ok: true, token, ...(accountStatus ? { accountStatus } : {}), ...(profilePhoto ? { profilePhoto } : {}), ...(nativeLedger ? { deletedTransactionIds: deletedTransactions.map(tx => tx.id), ledgerSyncVersion: linkedAccount ? 3 : 2, ...(linkedAccount ? { linkedAccountId: linkedAccount.id } : {}), nativeLedger } : {}) };
  } catch (err) {
    console.error("[sso] provisionSsoUser failed:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}

/** Mirrors Nexova's current balance onto this account's own Current Account, overwriting whatever balance NovaBank itself had computed. */
async function resolveCurrentAccount(uid: string): Promise<string> {
  const db = getAdminDb();
  const accounts = await db.collection(COLLECTIONS.accounts).where("userId", "==", uid).get();
  const current = accounts.docs.find(
    (document) => document.get("type") === "current" || document.get("isPrimary") === true
  );
  if (current) return current.id;

  // Some older SSO identities exist without a corresponding account record.
  // Create the minimum complete current-account record rather than writing an
  // orphaned balance-only document that the dashboard query cannot display.
  const accountId = `acc_${uid}_current`;
  const digits = BigInt(`0x${createHash("sha256").update(uid).digest("hex").slice(0, 14)}`)
    .toString()
    .slice(0, 10)
    .padStart(10, "0");
  await db.collection(COLLECTIONS.accounts).doc(accountId).set({
    userId: uid,
    type: "current",
    name: "Current Account",
    accountNumber: digits,
    balance: 0,
    currency: "USD",
    isPrimary: true,
    createdAt: new Date().toISOString(),
  });
  return accountId;
}

// Firestore's set() throws on any field explicitly valued undefined (as
// opposed to simply absent) — easy to produce here since Nexova's optional
// receipt fields (counterparty, fee, ...) come through as undefined when
// unset. Strip them rather than writing a literal undefined value.
function stripUndefined<T extends object>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Mirrors Nexova's transaction history into this account's own
 * transactions collection, under a `nexova_`-prefixed doc id so a re-sync
 * overwrites the same mirrored docs instead of duplicating them, and so
 * they can never collide with a transaction NovaBank itself created.
 */
async function syncTransactions(
  uid: string,
  transactions: NexovaTransaction[],
  accountId: string
): Promise<void> {
  const db = getAdminDb();
  const batch = db.batch();

  for (const tx of transactions) {
    const ref = db.collection(COLLECTIONS.transactions).doc(`nexova_${tx.id}`);
    batch.set(
      ref,
      stripUndefined({
        id: `nexova_${tx.id}`,
        userId: uid,
        accountId,
        type: tx.type,
        direction: tx.direction,
        amount: tx.amount,
        currency: tx.currency,
        status: tx.status,
        reference: tx.reference,
        description: tx.description,
        counterparty: tx.counterparty,
        counterpartyAccount: tx.counterpartyAccount,
        recipientBank: tx.recipientBank,
        fee: tx.fee,
        ...normalizeTransactionNote(tx.note, tx.noteType),
        createdAt: tx.createdAt,
      }),
    );
  }

  await batch.commit();
}
