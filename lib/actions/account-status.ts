import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";

export interface SyncedAccountStatus { status: "active" | "frozen" | "closed"; revision: number }

export function parseSyncedAccountStatus(value: unknown): SyncedAccountStatus | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid account status.");
  const state = value as Record<string, unknown>;
  if (typeof state.status !== "string" || !["active", "frozen", "closed"].includes(state.status) || !Number.isSafeInteger(state.revision) || (state.revision as number) < 0) throw new Error("Invalid account status.");
  return { status: state.status as SyncedAccountStatus["status"], revision: state.revision as number };
}

/** A delayed handoff must never undo a newer freeze. Requests without a status leave it untouched. */
export async function applyEazyToolAccountStatus(uid: string, accountId: string, input: SyncedAccountStatus, primary: boolean): Promise<SyncedAccountStatus> {
  const state = parseSyncedAccountStatus(input)!;
  const db = getAdminDb();
  return db.runTransaction(async write => {
    const ref = db.collection(COLLECTIONS.accounts).doc(accountId);
    const account = (await write.get(ref)).data();
    if (!account || account.userId !== uid) throw new Error("Linked account not found.");
    const previous = parseSyncedAccountStatus(account.eazyToolAccountStatus);
    if (previous && state.revision === previous.revision && state.status !== previous.status) throw new Error("Account status revision conflict.");
    if (!previous || state.revision > previous.revision) {
      // A connector cannot reopen an account closed independently by NovaBank.
      const status = account.status === "closed" && previous?.status !== "closed" ? "closed" : state.status;
      write.update(ref, { status, eazyToolAccountStatus: state });
      if (primary) write.set(db.collection(COLLECTIONS.users).doc(uid), { eazyToolBankingStatus: { ...state, status } }, { merge: true });
      return { ...state, status };
    }
    return { revision: previous.revision, status: account.status ?? "active" };
  });
}

/** Read the freeze in the same Firestore transaction as every outgoing debit. */
export async function assertAccountCanDebit(write: Transaction, db: Firestore, account: { userId?: string; status?: string } | undefined, uid: string): Promise<void> {
  if (!account || account.userId !== uid) throw new Error("Account not found.");
  if (account.status && account.status !== "active") throw new Error(`This account is ${account.status}. Outgoing payments are unavailable.`);
  const user = (await write.get(db.collection(COLLECTIONS.users).doc(uid))).data();
  const linked = user?.eazyToolBankingStatus;
  if (linked && linked.status !== "active") throw new Error(`Your banking account is ${linked.status}. Outgoing payments are unavailable.`);
  if (user?.status && user.status !== "active") throw new Error("Your banking account is unavailable. Contact support.");
}
