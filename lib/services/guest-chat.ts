import { orderBy } from "firebase/firestore";

import { getGuestFirebaseDb } from "@/lib/firebase/guest-client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { subscribeMany, subscribeOne } from "@/lib/services/firestore-helpers";
import type { ChatMessage, ChatThread } from "@/types";

/**
 * Same chats/{uid} + messages subcollection as lib/services/chat.ts, but
 * read through the isolated guest Firebase app instance (see
 * lib/firebase/guest-client.ts) so an anonymous homepage visitor's session
 * never touches the main app's Firestore instance or auth state.
 */
export function subscribeGuestChatMessages(
  userId: string,
  cb: (items: ChatMessage[]) => void,
  onError?: (e: Error) => void
) {
  return subscribeMany<ChatMessage>(
    `${COLLECTIONS.chats}/${userId}/messages`,
    [orderBy("createdAt", "asc")],
    cb,
    onError,
    getGuestFirebaseDb()
  );
}

export function subscribeGuestChatThread(
  userId: string,
  cb: (thread: ChatThread | null) => void,
  onError?: (e: Error) => void
) {
  return subscribeOne<ChatThread>(COLLECTIONS.chats, userId, cb, onError, getGuestFirebaseDb());
}
