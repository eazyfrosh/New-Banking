"use client";

import dynamic from "next/dynamic";

// Pulls in the Firebase client SDK (auth + firestore), which the rest of
// this marketing page doesn't otherwise need - loading it lazily, after the
// page is interactive, keeps the initial homepage bundle light. `ssr: false`
// must live inside a Client Component boundary, hence this small wrapper.
const LiveChatWidget = dynamic(
  () => import("@/components/landing/live-chat-widget").then((m) => m.LiveChatWidget),
  { ssr: false }
);

export function LiveChatWidgetLoader() {
  return <LiveChatWidget />;
}
