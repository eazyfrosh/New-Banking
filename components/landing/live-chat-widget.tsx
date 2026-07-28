"use client";

import * as React from "react";
import { onAuthStateChanged, signInAnonymously, type User } from "firebase/auth";
import { Loader2, MessageCircle, Send, X } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { useChatMessages, useChatThread, useGuestChatMessages, useGuestChatThread } from "@/hooks/use-chat";
import { getGuestFirebaseAuth } from "@/lib/firebase/guest-client";
import { markChatReadAsCustomer, sendCustomerChatMessage } from "@/lib/actions/chat-actions";
import { cn, formatDate } from "@/lib/utils";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const GUEST_NAME_KEY = "novaofficial_chat_guest_name";

/**
 * Public-homepage version of the dashboard chat widget. A signed-in
 * customer browsing "/" continues their real chat thread as usual. An
 * anonymous visitor gets an isolated anonymous Firebase session (see
 * lib/firebase/guest-client.ts) so they can start a real, live conversation
 * before ever creating an account - without that anonymous session ever
 * touching the main app's auth state.
 */
export function LiveChatWidget() {
  const { user: realUser, profile } = useAuth();
  const isAuthenticated = !!realUser && !!profile;

  const [open, setOpen] = React.useState(false);
  const [guestUser, setGuestUser] = React.useState<User | null>(null);
  const [startingGuestSession, setStartingGuestSession] = React.useState(false);
  // Lazy initializer (not an effect) so this never causes an extra render -
  // guarded for SSR, where this component's first render has no window/localStorage.
  const [guestName, setGuestName] = React.useState<string | null>(() =>
    typeof window === "undefined" ? null : localStorage.getItem(GUEST_NAME_KEY)
  );
  const [nameInput, setNameInput] = React.useState("");
  const [text, setText] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const unsubscribe = onAuthStateChanged(getGuestFirebaseAuth(), (u) => setGuestUser(u));
    return unsubscribe;
  }, []);

  const effectiveUser = isAuthenticated ? realUser : guestUser;
  const effectiveUid = effectiveUser?.uid;
  const effectiveName = isAuthenticated && profile ? `${profile.firstName} ${profile.lastName}` : guestName;
  const needsNamePrompt = open && !isAuthenticated && !!guestUser && !effectiveName;

  const authedMessages = useChatMessages(isAuthenticated ? effectiveUid : undefined);
  const guestMessages = useGuestChatMessages(!isAuthenticated ? effectiveUid : undefined);
  const { data: messages, loading: messagesLoading } = isAuthenticated ? authedMessages : guestMessages;

  const authedThread = useChatThread(isAuthenticated ? effectiveUid : undefined);
  const guestThread = useGuestChatThread(!isAuthenticated ? effectiveUid : undefined);
  const { data: thread } = isAuthenticated ? authedThread : guestThread;

  const unreadCount = thread?.customerUnreadCount ?? 0;

  React.useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages]);

  React.useEffect(() => {
    if (!open || !effectiveUser || unreadCount === 0) return;
    effectiveUser
      .getIdToken()
      .then((idToken) => markChatReadAsCustomer(idToken))
      .catch(() => {});
  }, [open, unreadCount, effectiveUser]);

  async function handleOpen() {
    setOpen(true);
    if (isAuthenticated || guestUser || startingGuestSession) return;
    setStartingGuestSession(true);
    try {
      await signInAnonymously(getGuestFirebaseAuth());
    } catch (e) {
      console.error("[LiveChatWidget] anonymous sign-in failed:", e);
      toast.error("Couldn't start chat right now. Please try again.");
    } finally {
      setStartingGuestSession(false);
    }
  }

  function handleStartGuestChat() {
    if (!nameInput.trim()) return;
    localStorage.setItem(GUEST_NAME_KEY, nameInput.trim());
    setGuestName(nameInput.trim());
  }

  async function handleSend() {
    if (!effectiveUser || !text.trim()) return;
    setSending(true);
    try {
      const idToken = await effectiveUser.getIdToken();
      const result = await sendCustomerChatMessage(idToken, text.trim(), guestName ?? undefined);
      if (result.ok) {
        setText("");
      } else {
        toast.error(result.error);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col items-end gap-3 sm:right-6 sm:bottom-6">
      {open && (
        <div className="border-border/60 bg-card flex h-[28rem] w-[22rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border shadow-2xl">
          <div className="from-primary to-accent flex items-center justify-between gap-2 bg-gradient-to-r px-4 py-3 text-primary-foreground">
            <div>
              <p className="text-sm font-semibold">Live support</p>
              <p className="text-xs opacity-80">We typically reply within a few minutes</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-primary-foreground hover:bg-white/20 hover:text-primary-foreground"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
            >
              <X className="size-4" />
            </Button>
          </div>

          {startingGuestSession ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2">
              <Loader2 className="text-muted-foreground size-6 animate-spin" />
              <p className="text-muted-foreground text-xs">Starting chat...</p>
            </div>
          ) : needsNamePrompt ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
              <MessageCircle className="text-primary size-8" />
              <div>
                <p className="text-sm font-semibold">Let&apos;s get started</p>
                <p className="text-muted-foreground mt-1 text-xs">
                  What&apos;s your name? We&apos;ll use it to follow up with you.
                </p>
              </div>
              <Input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleStartGuestChat()}
                placeholder="Your name"
                className="text-center"
                autoFocus
              />
              <Button variant="gradient" className="w-full" onClick={handleStartGuestChat} disabled={!nameInput.trim()}>
                Start chatting
              </Button>
            </div>
          ) : (
            <>
              <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
                {messagesLoading ? (
                  <p className="text-muted-foreground text-center text-xs">Loading conversation...</p>
                ) : messages.length === 0 ? (
                  <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2 text-center text-sm">
                    <MessageCircle className="size-8 opacity-40" />
                    <p>Start a conversation with our support team.</p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isCustomer = m.senderRole === "customer";
                    return (
                      <div key={m.id} className={cn("flex flex-col gap-0.5", isCustomer ? "items-end" : "items-start")}>
                        <div
                          className={cn(
                            "max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words",
                            isCustomer ? "bg-primary text-primary-foreground rounded-br-sm" : "bg-muted rounded-bl-sm"
                          )}
                        >
                          {m.text}
                        </div>
                        <span className="text-muted-foreground px-1 text-[10px]">
                          {isCustomer ? "You" : "Support"} &middot; {formatDate(m.createdAt, { timeStyle: "short" })}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="border-border/60 flex items-center gap-2 border-t p-2.5">
                <Input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder="Type a message..."
                  className="flex-1"
                  disabled={sending}
                />
                <Button
                  size="icon"
                  variant="gradient"
                  onClick={handleSend}
                  disabled={sending || !text.trim()}
                  aria-label="Send message"
                >
                  {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      <Button
        size="icon"
        variant="gradient"
        className="relative size-14 rounded-full shadow-xl"
        onClick={() => (open ? setOpen(false) : handleOpen())}
        aria-label={open ? "Close live chat" : "Open live chat"}
      >
        {open ? <X className="size-6" /> : <MessageCircle className="size-6" />}
        {!open && unreadCount > 0 && (
          <Badge
            variant="destructive"
            className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full p-0 text-[10px]"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </Badge>
        )}
      </Button>
    </div>
  );
}
