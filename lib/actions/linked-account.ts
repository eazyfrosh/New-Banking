import "server-only";
import { createHash } from "crypto";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { AccountType } from "@/types";

export interface LinkedAccount { id: string; type: AccountType; name: string; currency: string; isPrimary: false }
export function parseLinkedAccount(value: unknown): LinkedAccount {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Choose a linked account.");
  const account = value as Record<string, unknown>;
  if (typeof account.id !== "string" || !account.id || account.id.length > 250 || account.id.includes("/") || !["current", "savings", "fixed_deposit"].includes(account.type as string) || typeof account.name !== "string" || !account.name.trim() || account.name.length > 40 || typeof account.currency !== "string" || !/^[A-Z]{3}$/.test(account.currency) || account.isPrimary !== false) throw new Error("Invalid linked account.");
  return { id: account.id, type: account.type as AccountType, name: account.name.trim(), currency: account.currency, isPrimary: false };
}

/** Bind each source account once, preserving existing native savings/fixed ledgers. */
export async function resolveLinkedAccount(uid: string, source: LinkedAccount) {
  const db = getAdminDb();
  return db.runTransaction(async write => {
    const snapshot = await write.get(db.collection(COLLECTIONS.accounts).where("userId", "==", uid));
    const linked = snapshot.docs.find(doc => doc.data().eazyToolAccountId === source.id);
    if (linked) {
      const account = linked.data();
      if (account.type !== source.type || account.currency !== source.currency || account.isPrimary === true) throw new Error("Linked account mismatch.");
      return linked.id;
    }
    const existing = source.type === "current" ? undefined : snapshot.docs.find(doc => {
      const account = doc.data();
      return !account.eazyToolAccountId && account.isPrimary !== true && account.type === source.type && account.currency === source.currency;
    });
    if (existing) {
      write.update(db.collection(COLLECTIONS.accounts).doc(existing.id), { eazyToolAccountId: source.id });
      return existing.id;
    }
    const hash = createHash("sha256").update(`${uid}\0${source.id}`).digest("hex");
    const id = `acc_${uid}_eazytool_${hash.slice(0, 24)}`;
    write.set(db.collection(COLLECTIONS.accounts).doc(id), { userId: uid, type: source.type, name: source.name, currency: source.currency, accountNumber: BigInt(`0x${hash.slice(0, 14)}`).toString().slice(0, 10).padStart(10, "0"), balance: 0, isPrimary: false, status: "active", eazyToolAccountId: source.id, createdAt: new Date().toISOString() });
    return id;
  });
}
