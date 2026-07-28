"use client";

import * as React from "react";
import { ArrowLeft, Loader2, MessageCircle, Search, Send } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { useAllChatThreads, useChatMessages } from "@/hooks/use-chat";
import { markChatReadAsAdmin, sendAdminChatMessage, setChatStatus } from "@/lib/actions/chat-actions";
import { cn, formatDate, initials } from "@/lib/utils";
import type { ChatThread } from "@/types";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";

function ThreadListItem({
  thread,
  active,
  onSelect,
}: {
  thread: ChatThread;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      onClick={onSelect}
      className={cn(
        "flex w-full items-start gap-3 rounded-xl p-3 text-left transition-colors",
        active ? "bg-primary/10" : "hover:bg-muted"
      )}
    >
      <Avatar className="size-9 shrink-0">
        <AvatarFallback className="text-xs">{initials(thread.customerName)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-medium">{thread.customerName}</p>
          {thread.adminUnreadCount > 0 && (
            <Badge variant="destructive" className="shrink-0 rounded-full px-1.5 py-0 text-[10px]">
              {thread.adminUnreadCount > 9 ? "9+" : thread.adminUnreadCount}
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground truncate text-xs">
          {thread.lastSenderRole === "admin" ? "You: " : ""}
          {thread.lastMessage}
        </p>
        <div className="mt-1 flex items-center gap-1.5">
          <Badge variant={thread.status === "open" ? "success" : "secondary"} className="text-[10px] capitalize">
            {thread.status}
          </Badge>
          <span className="text-muted-foreground text-[10px]">{formatDate(thread.lastMessageAt)}</span>
        </div>
      </div>
    </button>
  );
}

function ConversationPanel({ thread, onBack }: { thread: ChatThread; onBack: () => void }) {
  const { user } = useAuth();
  const { data: messages, loading } = useChatMessages(thread.userId);
  const [text, setText] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [updatingStatus, setUpdatingStatus] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  React.useEffect(() => {
    if (!user || thread.adminUnreadCount === 0) return;
    user
      .getIdToken()
      .then((idToken) => markChatReadAsAdmin(idToken, thread.userId))
      .catch(() => {});
  }, [user, thread.userId, thread.adminUnreadCount]);

  async function handleSend() {
    if (!user || !text.trim()) return;
    setSending(true);
    try {
      const idToken = await user.getIdToken();
      const result = await sendAdminChatMessage(idToken, thread.userId, text.trim());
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

  async function toggleStatus() {
    if (!user) return;
    setUpdatingStatus(true);
    try {
      const idToken = await user.getIdToken();
      const nextStatus = thread.status === "open" ? "closed" : "open";
      const result = await setChatStatus(idToken, thread.userId, nextStatus);
      if (result.ok) {
        toast.success(nextStatus === "closed" ? "Conversation closed" : "Conversation reopened");
      } else {
        toast.error(result.error);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setUpdatingStatus(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="border-border/60 flex items-center justify-between gap-3 border-b px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={onBack} aria-label="Back to list">
            <ArrowLeft className="size-4" />
          </Button>
          <Avatar className="size-9">
            <AvatarFallback className="text-xs">{initials(thread.customerName)}</AvatarFallback>
          </Avatar>
          <div>
            <p className="text-sm font-semibold">{thread.customerName}</p>
            <p className="text-muted-foreground text-xs">{thread.customerEmail || "Website visitor"}</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={toggleStatus} disabled={updatingStatus}>
          {thread.status === "open" ? "Close conversation" : "Reopen conversation"}
        </Button>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {loading ? (
          <Skeleton className="h-full w-full" />
        ) : (
          messages.map((m) => {
            const isAdmin = m.senderRole === "admin";
            return (
              <div key={m.id} className={cn("flex flex-col gap-0.5", isAdmin ? "items-end" : "items-start")}>
                <div
                  className={cn(
                    "max-w-[70%] rounded-2xl px-3 py-2 text-sm break-words",
                    isAdmin ? "bg-primary text-primary-foreground rounded-br-sm" : "bg-muted rounded-bl-sm"
                  )}
                >
                  {m.text}
                </div>
                <span className="text-muted-foreground px-1 text-[10px]">
                  {isAdmin ? "You" : thread.customerName} &middot; {formatDate(m.createdAt, { timeStyle: "short" })}
                </span>
              </div>
            );
          })
        )}
      </div>

      <div className="border-border/60 flex items-center gap-2 border-t p-3">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="Type a reply..."
          className="flex-1"
          disabled={sending}
        />
        <Button variant="gradient" onClick={handleSend} disabled={sending || !text.trim()}>
          {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          Send
        </Button>
      </div>
    </div>
  );
}

export default function AdminLiveChatPage() {
  const { data: threads, loading } = useAllChatThreads();
  const [query, setQuery] = React.useState("");
  const [selectedUserId, setSelectedUserId] = React.useState<string | null>(null);

  const filtered = threads.filter(
    (t) =>
      t.customerName.toLowerCase().includes(query.toLowerCase()) ||
      t.customerEmail.toLowerCase().includes(query.toLowerCase())
  );
  const selectedThread = threads.find((t) => t.userId === selectedUserId) ?? null;

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Live chat</h1>
        <p className="text-muted-foreground mt-1 text-sm">Respond to customers in real time.</p>
      </div>

      <div className="border-border/60 flex min-h-0 flex-1 overflow-hidden rounded-2xl border">
        <div
          className={cn(
            "border-border/60 flex w-full flex-col border-r lg:w-80 lg:shrink-0",
            selectedThread && "hidden lg:flex"
          )}
        >
          <div className="border-border/60 border-b p-3">
            <div className="relative">
              <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                placeholder="Search conversations..."
                className="pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)
            ) : filtered.length === 0 ? (
              <EmptyState icon={MessageCircle} title="No conversations" description="Customer chats will appear here." />
            ) : (
              filtered.map((t) => (
                <ThreadListItem
                  key={t.userId}
                  thread={t}
                  active={t.userId === selectedUserId}
                  onSelect={() => setSelectedUserId(t.userId)}
                />
              ))
            )}
          </div>
        </div>

        <div className={cn("min-h-0 flex-1 flex-col", selectedThread ? "flex" : "hidden lg:flex")}>
          {selectedThread ? (
            <ConversationPanel thread={selectedThread} onBack={() => setSelectedUserId(null)} />
          ) : (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState icon={MessageCircle} title="Select a conversation" description="Choose a chat from the list to reply." />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
