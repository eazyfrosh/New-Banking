"use client";

import * as React from "react";

import { subscribeAllChatThreads, subscribeChatMessages, subscribeChatThread } from "@/lib/services/chat";
import { subscribeGuestChatMessages, subscribeGuestChatThread } from "@/lib/services/guest-chat";
import type { ChatMessage, ChatThread } from "@/types";

export function useChatMessages(userId: string | undefined) {
  const [data, setData] = React.useState<ChatMessage[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!userId) {
      setData([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsubscribe = subscribeChatMessages(userId, (items) => {
      setData(items);
      setLoading(false);
    });
    return unsubscribe;
  }, [userId]);

  return { data, loading };
}

export function useChatThread(userId: string | undefined) {
  const [data, setData] = React.useState<ChatThread | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!userId) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsubscribe = subscribeChatThread(userId, (thread) => {
      setData(thread);
      setLoading(false);
    });
    return unsubscribe;
  }, [userId]);

  return { data, loading };
}

/** Same as useChatMessages, but read through the isolated guest Firebase app for anonymous homepage visitors. */
export function useGuestChatMessages(userId: string | undefined) {
  const [data, setData] = React.useState<ChatMessage[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!userId) {
      setData([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsubscribe = subscribeGuestChatMessages(userId, (items) => {
      setData(items);
      setLoading(false);
    });
    return unsubscribe;
  }, [userId]);

  return { data, loading };
}

export function useGuestChatThread(userId: string | undefined) {
  const [data, setData] = React.useState<ChatThread | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!userId) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsubscribe = subscribeGuestChatThread(userId, (thread) => {
      setData(thread);
      setLoading(false);
    });
    return unsubscribe;
  }, [userId]);

  return { data, loading };
}

/** Admin-only: every customer's chat thread, realtime, most recently active first. */
export function useAllChatThreads() {
  const [data, setData] = React.useState<ChatThread[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeAllChatThreads((items) => {
      setData(items);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  return { data, loading };
}
