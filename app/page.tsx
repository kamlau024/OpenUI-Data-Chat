import { Suspense } from "react";
import { connection } from "next/server";
import { AppClient } from "@/components/chat/app-client";
import { isRecordingOn } from "@/lib/observability/is-recording-on";

// The whole app is one client-rendered page (chats live in localStorage) with
// no in-app links, so there are no navigations for instant validation to check.
export const instant = false;

/** Checked when the page is opened, not when it is built, so visitors are always told if chats are recorded. */
async function Chat() {
  await connection();
  return <AppClient recording={isRecordingOn()} />;
}

export default function Home() {
  return (
    <Suspense fallback={<div className="h-dvh bg-white dark:bg-zinc-950" />}>
      <Chat />
    </Suspense>
  );
}
