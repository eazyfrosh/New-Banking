"use client";

import * as React from "react";
import { Loader2, MessageCircle, Send, X } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { useChatMessages, useChatThread } from "@/hooks/use-chat";
import { markChatReadAsCustomer, sendCustomerChatMessage } from "@/lib/actions/chat-actions";
import { cn, formatDate } from "@/lib/utils";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ChatWidget() {
  const { user, profile } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  const { data: thread } = useChatThread(profile?.uid);
  const { data: messages, loading } = useChatMessages(profile?.uid);

  const unreadCount = thread?.customerUnreadCount ?? 0;

  React.useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages]);

  React.useEffect(() => {
    if (!open || !user || unreadCount === 0) return;
    user
      .getIdToken()
      .then((idToken) => markChatReadAsCustomer(idToken))
      .catch(() => {});
  }, [open, unreadCount, user]);

  async function handleSend() {
    if (!user || !text.trim()) return;
    setSending(true);
    try {
      const idToken = await user.getIdToken();
      const result = await sendCustomerChatMessage(idToken, text.trim());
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

  if (!profile) return null;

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

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {loading ? (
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
                        isCustomer
                          ? "bg-primary text-primary-foreground rounded-br-sm"
                          : "bg-muted rounded-bl-sm"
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
        </div>
      )}

      <Button
        size="icon"
        variant="gradient"
        className="relative size-14 rounded-full shadow-xl"
        onClick={() => setOpen((o) => !o)}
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
