"use client";

import dynamic from "next/dynamic";

/** The chat reads saved chats from localStorage, so it renders in the browser only. */
export const AppClient = dynamic(() => import("./app-shell").then((m) => m.AppShell), {
  ssr: false,
  loading: () => <div className="h-dvh bg-white dark:bg-zinc-950" />,
});
