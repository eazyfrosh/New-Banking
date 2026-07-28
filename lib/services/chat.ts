import { orderBy } from "firebase/firestore";

import { COLLECTIONS } from "@/lib/firebase/collections";
import { getMany, subscribeMany, subscribeOne } from "@/lib/services/firestore-helpers";
import type { ChatMessage, ChatThread } from "@/types";

function messagesPath(userId: string) {
  return `${COLLECTIONS.chats}/${userId}/messages`;
}

export function listChatMessages(userId: string) {
  return getMany<ChatMessage>(messagesPath(userId), orderBy("createdAt", "asc"));
}

export function subscribeChatMessages(
  userId: string,
  cb: (items: ChatMessage[]) => void,
  onError?: (e: Error) => void
) {
  return subscribeMany<ChatMessage>(messagesPath(userId), [orderBy("createdAt", "asc")], cb, onError);
}

export function subscribeChatThread(
  userId: string,
  cb: (thread: ChatThread | null) => void,
  onError?: (e: Error) => void
) {
  return subscribeOne<ChatThread>(COLLECTIONS.chats, userId, cb, onError);
}

/** Every chat thread, most recently active first - single-field orderBy, no composite index needed. */
export function subscribeAllChatThreads(
  cb: (items: ChatThread[]) => void,
  onError?: (e: Error) => void
) {
  return subscribeMany<ChatThread>(COLLECTIONS.chats, [orderBy("lastMessageAt", "desc")], cb, onError);
}

export function listAllChatThreads() {
  return getMany<ChatThread>(COLLECTIONS.chats, orderBy("lastMessageAt", "desc"));
}
