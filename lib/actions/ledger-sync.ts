import "server-only";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { NexovaTransaction } from "./sso";

export interface NativeLedger {
  userId: string;
  accountId: string;
  currency: string;
  transactions: NexovaTransaction[];
}

const nativeTypes = new Set(["transfer_internal", "transfer_bank", "transfer_international", "bill_payment", "deposit", "withdrawal", "loan_disbursement", "loan_repayment", "investment", "card_payment", "interest", "currency_conversion"]);
const nativeStatuses = new Set(["pending", "completed", "failed", "cancelled", "scheduled", "reversed"]);

export function nativeContribution(tx: NexovaTransaction) {
  if (["failed", "cancelled", "scheduled"].includes(tx.status)) return 0;
  if (tx.status === "reversed") return -Math.round((tx.fee ?? 0) * 100);
  return (tx.direction === "credit" ? 1 : -1) * Math.round(tx.amount * 100) - Math.round((tx.fee ?? 0) * 100);
}

/** Reconcile one linked current account without discarding transfers created on NovaBank. */
export async function reconcileEazyToolLedger(uid: string, accountId: string, balance: number, incoming: NexovaTransaction[]): Promise<NativeLedger> {
  const db = getAdminDb();
  const clean = <T extends object>(value: T): T => JSON.parse(JSON.stringify(value));
  return db.runTransaction(async write => {
    const accountRef = db.collection(COLLECTIONS.accounts).doc(accountId);
    const account = (await write.get(accountRef)).data();
    if (!account || account.userId !== uid) throw new Error("Linked account not found.");
    const snapshot = await write.get(db.collection(COLLECTIONS.transactions).where("userId", "==", uid));
    const existing = new Map(snapshot.docs.map(doc => [doc.id, doc.data()]));
    const native = new Map(snapshot.docs.filter(doc => !doc.id.startsWith("nexova_") && !doc.id.startsWith(`tx_${uid}_seed_`) && doc.data().accountId === accountId).map(doc => [doc.id, doc]));
    const acknowledged = new Set<string>();
    for (const tx of incoming) {
      if (!tx.novaBankTransactionId) continue;
      if (tx.novaBankUserId !== uid || tx.novaBankAccountId !== accountId || !native.has(tx.novaBankTransactionId) || acknowledged.has(tx.novaBankTransactionId)) throw new Error("Invalid original transaction ownership.");
      acknowledged.add(tx.novaBankTransactionId);
    }
    const fresh: NexovaTransaction[] = [];
    for (const [id, doc] of native) {
      if (acknowledged.has(id)) continue;
      const tx = doc.data();
      if (!["credit", "debit"].includes(tx.direction) || !nativeTypes.has(tx.type) || !nativeStatuses.has(tx.status) || !Number.isFinite(tx.amount) || Math.round(tx.amount * 100) <= 0 || (tx.fee !== undefined && (!Number.isFinite(tx.fee) || tx.fee < 0)) || tx.currency !== account.currency || typeof tx.description !== "string" || typeof tx.reference !== "string" || typeof tx.createdAt !== "string" || !Number.isFinite(Date.parse(tx.createdAt)) || new Date(tx.createdAt).toISOString() !== tx.createdAt || (tx.note !== undefined && (typeof tx.note !== "string" || tx.note.length > 2000)) || (tx.noteType !== undefined && !["note", "warning"].includes(tx.noteType))) throw new Error("Invalid native transaction.");
      for (const field of ["counterparty", "counterpartyAccount", "recipientBank"]) if (tx[field] !== undefined && typeof tx[field] !== "string") throw new Error("Invalid native transaction.");
      fresh.push(clean({ id, type: tx.type, direction: tx.direction, amount: tx.amount, currency: tx.currency, status: tx.status, reference: tx.reference, description: tx.description, counterparty: tx.counterparty, counterpartyAccount: tx.counterpartyAccount, recipientBank: tx.recipientBank, fee: tx.fee, note: tx.note, noteType: tx.noteType, createdAt: tx.createdAt }));
    }
    const minor = Math.round(balance * 100) + fresh.reduce((sum, tx) => sum + nativeContribution(tx), 0);
    if (!Number.isSafeInteger(minor)) throw new Error("Invalid reconciled balance.");
    // Transfer creation reads/writes this same account in a transaction. If a new
    // transfer arrives during reconciliation, Firestore retries this snapshot.
    if (account.balance !== minor / 100) write.update(accountRef, { balance: minor / 100 });
    for (const tx of incoming) {
      const id = tx.novaBankTransactionId || `nexova_${tx.id}`;
      const ref = db.collection(COLLECTIONS.transactions).doc(id);
      const fields = { type: tx.type, direction: tx.direction, amount: tx.amount, currency: tx.currency, status: tx.status, reference: tx.reference, description: tx.description, counterparty: tx.counterparty, counterpartyAccount: tx.counterpartyAccount, recipientBank: tx.recipientBank, fee: tx.fee, note: tx.note, noteType: tx.noteType, createdAt: tx.createdAt };
      const record = clean({ ...fields, id, userId: uid, accountId });
      const previous = existing.get(id);
      if (previous && (previous.userId !== uid || previous.accountId !== accountId)) throw new Error("Transaction account mismatch.");
      const defaults: Record<string, unknown> = { id, fee: 0, note: "", noteType: "note", counterparty: "", counterpartyAccount: "", recipientBank: "" };
      if (previous && Object.entries(record).every(([key, value]) => JSON.stringify(previous[key] ?? defaults[key]) === JSON.stringify(value ?? defaults[key]))) continue;
      // Original NovaBank receipts keep their document IDs and unrelated metadata.
      write.set(ref, record, { merge: Boolean(tx.novaBankTransactionId) });
    }
    return { userId: uid, accountId, currency: String(account.currency || "USD"), transactions: fresh };
  });
}
