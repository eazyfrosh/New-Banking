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

export interface DeletedTransaction {
  id: string;
  novaBankTransactionId?: string;
  novaBankUserId?: string;
  novaBankAccountId?: string;
}

export function parseDeletedTransactions(value: unknown): DeletedTransaction[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 10000) throw new Error("Invalid deleted transactions.");
  const ids = new Set<string>();
  return value.map(item => {
    if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id || item.id.length > 200 || item.id.includes("/") || ids.has(item.id)) throw new Error("Invalid deleted transaction ID.");
    ids.add(item.id);
    const original = [item.novaBankTransactionId, item.novaBankUserId, item.novaBankAccountId];
    if (original.some(value => value !== undefined) && !original.every(value => typeof value === "string" && value.length > 0 && value.length <= 200 && !value.includes("/"))) throw new Error("Invalid deleted transaction source.");
    return { id: item.id, ...(item.novaBankTransactionId ? { novaBankTransactionId: item.novaBankTransactionId, novaBankUserId: item.novaBankUserId, novaBankAccountId: item.novaBankAccountId } : {}) };
  });
}

const nativeTypes = new Set(["transfer_internal", "transfer_bank", "transfer_international", "bill_payment", "deposit", "withdrawal", "loan_disbursement", "loan_repayment", "investment", "card_payment", "interest", "currency_conversion"]);
const nativeStatuses = new Set(["pending", "completed", "failed", "cancelled", "scheduled", "reversed"]);

export function nativeContribution(tx: NexovaTransaction) {
  if (["failed", "cancelled", "scheduled"].includes(tx.status)) return 0;
  if (tx.status === "reversed") return -Math.round((tx.fee ?? 0) * 100);
  return (tx.direction === "credit" ? 1 : -1) * Math.round(tx.amount * 100) - Math.round((tx.fee ?? 0) * 100);
}

/** Reconcile one linked current account without discarding transfers created on NovaBank. */
export async function reconcileEazyToolLedger(uid: string, accountId: string, balance: number, incoming: NexovaTransaction[], deletedInput?: DeletedTransaction[]): Promise<NativeLedger> {
  const deleted = parseDeletedTransactions(deletedInput);
  const db = getAdminDb();
  const clean = <T extends object>(value: T): T => JSON.parse(JSON.stringify(value));
  return db.runTransaction(async write => {
    const accountRef = db.collection(COLLECTIONS.accounts).doc(accountId);
    const account = (await write.get(accountRef)).data();
    if (!account || account.userId !== uid) throw new Error("Linked account not found.");
    const snapshot = await write.get(db.collection(COLLECTIONS.transactions).where("userId", "==", uid));
    const archived = await write.get(db.collection("eazyToolDeletedTransactions").where("userId", "==", uid));
    const tombstones = new Map(archived.docs.map(doc => [String(doc.data().transactionId), doc.data()]));
    const existing = new Map(snapshot.docs.map(doc => [doc.id, doc.data()]));
    const deletions = new Set<string>();
    for (const tx of deleted) {
      const id = tx.novaBankTransactionId || `nexova_${tx.id}`;
      if (deletions.has(id)) throw new Error("Duplicate deletion source.");
      deletions.add(id);
      if (tx.novaBankTransactionId && (tx.novaBankUserId !== uid || tx.novaBankAccountId !== accountId)) throw new Error("Invalid deletion ownership.");
      const previous = existing.get(id) ?? tombstones.get(id);
      if (previous && (previous.userId !== uid || previous.accountId !== accountId)) throw new Error("Deleted transaction account mismatch.");
      if (tx.novaBankTransactionId && !previous) throw new Error("Original transaction not found.");
    }
    const isDeleted = (id: string) => {
      const tombstone = tombstones.get(id);
      if (tombstone && tombstone.accountId !== accountId) throw new Error("Deleted transaction account mismatch.");
      return deletions.has(id) || Boolean(tombstone);
    };
    const active = incoming.filter(tx => !isDeleted(tx.novaBankTransactionId || `nexova_${tx.id}`));
    const native = new Map(snapshot.docs.filter(doc => !doc.id.startsWith("nexova_") && !doc.id.startsWith(`tx_${uid}_seed_`) && doc.data().accountId === accountId).map(doc => [doc.id, doc]));
    const acknowledged = new Set<string>();
    for (const tx of active) {
      if (!tx.novaBankTransactionId) continue;
      if (tx.novaBankUserId !== uid || tx.novaBankAccountId !== accountId || !native.has(tx.novaBankTransactionId) || acknowledged.has(tx.novaBankTransactionId)) throw new Error("Invalid original transaction ownership.");
      acknowledged.add(tx.novaBankTransactionId);
    }
    const fresh: NexovaTransaction[] = [];
    for (const [id, doc] of native) {
      if (acknowledged.has(id) || isDeleted(id)) continue;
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
    for (const id of deletions) {
      if (!tombstones.has(id)) write.set(db.collection("eazyToolDeletedTransactions").doc(`${uid}_${id}`), { userId: uid, accountId, transactionId: id, deletedAt: new Date().toISOString() });
      if (existing.has(id)) write.delete(db.collection(COLLECTIONS.transactions).doc(id));
    }
    for (const tx of active) {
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
