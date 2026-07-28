"use server";

import { FieldValue } from "firebase-admin/firestore";

import { getAdminDb, getAdminInitError } from "@/lib/firebase/admin";
import { requireAdmin } from "@/lib/actions/admin-guard";
import { verifyIdTokenRest } from "@/lib/actions/identity-rest";
import { COLLECTIONS } from "@/lib/firebase/collections";

const MAX_MESSAGE_LENGTH = 2000;

function errorMessage(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

function validateText(text: string): string | null {
  if (!text.trim()) return "Message can't be empty.";
  if (text.length > MAX_MESSAGE_LENGTH) return `Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`;
  return null;
}

/**
 * Customer (or anonymous website visitor) sends a message in their own
 * (single, ongoing) support chat. The sender's uid comes from a verified ID
 * token, never a client-passed value, so a message can never be attributed
 * to a different customer. Upserts the parent chat thread doc (creating it
 * on the very first message) and increments the admin's unread counter.
 *
 * A registered customer's real name/email (from their users/{uid} doc)
 * always wins. An anonymous homepage visitor has no such doc - `guestName`
 * (whatever they typed in the pre-chat prompt) is used instead, since
 * there's no verified identity to pull a name from.
 */
export async function sendCustomerChatMessage(idToken: string, text: string, guestName?: string) {
  const adminError = getAdminInitError();
  if (adminError) return { ok: false as const, error: `Server is not configured: ${adminError}` };

  const validationError = validateText(text);
  if (validationError) return { ok: false as const, error: validationError };

  let uid: string;
  let email: string;
  try {
    const decoded = await verifyIdTokenRest(idToken);
    uid = decoded.uid;
    email = decoded.email;
  } catch (err) {
    console.error("[sendCustomerChatMessage] token verification failed:", err);
    return { ok: false as const, error: "Invalid or expired session. Please sign in again." };
  }

  try {
    const db = getAdminDb();
    const userSnap = await db.collection(COLLECTIONS.users).doc(uid).get();
    const user = userSnap.data();

    const customerName = user ? `${user.firstName} ${user.lastName}` : guestName?.trim() || "Website visitor";
    const customerEmail = user ? email || user.email : email;
    const now = new Date().toISOString();
    const trimmed = text.trim();
    const chatRef = db.collection(COLLECTIONS.chats).doc(uid);
    const chatSnap = await chatRef.get();
    const isFirstMessage = !chatSnap.exists;

    await chatRef.collection("messages").add({
      senderId: uid,
      senderRole: "customer",
      senderName: customerName,
      text: trimmed,
      createdAt: now,
    });

    await chatRef.set(
      {
        userId: uid,
        customerName,
        customerEmail: customerEmail ?? "",
        status: "open",
        lastMessage: trimmed,
        lastMessageAt: now,
        lastSenderRole: "customer",
        adminUnreadCount: FieldValue.increment(1),
        customerUnreadCount: 0,
        ...(isFirstMessage ? { createdAt: now } : {}),
      },
      { merge: true }
    );

    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: errorMessage(e, "Failed to send message.") };
  }
}

/** Admin replies in a customer's chat thread. Requires admin privileges (requireAdmin). */
export async function sendAdminChatMessage(idToken: string, userId: string, text: string) {
  const admin = await requireAdmin(idToken);
  if (!admin.ok) return admin;

  const validationError = validateText(text);
  if (validationError) return { ok: false as const, error: validationError };

  try {
    const db = getAdminDb();
    const chatRef = db.collection(COLLECTIONS.chats).doc(userId);
    const chatSnap = await chatRef.get();
    if (!chatSnap.exists) return { ok: false as const, error: "Chat thread not found." };

    const now = new Date().toISOString();
    const trimmed = text.trim();

    await chatRef.collection("messages").add({
      senderId: admin.uid,
      senderRole: "admin",
      senderName: admin.email,
      text: trimmed,
      createdAt: now,
    });

    await chatRef.update({
      status: "open",
      lastMessage: trimmed,
      lastMessageAt: now,
      lastSenderRole: "admin",
      customerUnreadCount: FieldValue.increment(1),
      adminUnreadCount: 0,
    });

    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: errorMessage(e, "Failed to send message.") };
  }
}

export async function markChatReadAsCustomer(idToken: string) {
  let uid: string;
  try {
    const decoded = await verifyIdTokenRest(idToken);
    uid = decoded.uid;
  } catch (err) {
    console.error("[markChatReadAsCustomer] token verification failed:", err);
    return { ok: false as const, error: "Invalid or expired session. Please sign in again." };
  }

  try {
    await getAdminDb().collection(COLLECTIONS.chats).doc(uid).set({ customerUnreadCount: 0 }, { merge: true });
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: errorMessage(e, "Failed to update chat.") };
  }
}

export async function markChatReadAsAdmin(idToken: string, userId: string) {
  const admin = await requireAdmin(idToken);
  if (!admin.ok) return admin;

  try {
    await getAdminDb().collection(COLLECTIONS.chats).doc(userId).set({ adminUnreadCount: 0 }, { merge: true });
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: errorMessage(e, "Failed to update chat.") };
  }
}

export async function setChatStatus(idToken: string, userId: string, status: "open" | "closed") {
  const admin = await requireAdmin(idToken);
  if (!admin.ok) return admin;

  try {
    const ref = getAdminDb().collection(COLLECTIONS.chats).doc(userId);
    const snap = await ref.get();
    if (!snap.exists) return { ok: false as const, error: "Chat thread not found." };

    await ref.update({ status });
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: errorMessage(e, "Failed to update chat status.") };
  }
}
