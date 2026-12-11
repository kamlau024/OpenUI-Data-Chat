"use client";

import { ChatProvider } from "@openuidev/react-headless";
import { ThemeProvider } from "@openuidev/intelligent-ui-library";
import { useMemo, useState } from "react";
import { llm } from "@/lib/client/llm";
import { createLocalChat } from "@/lib/client/threads-storage";
import { Header } from "./header";
import { SelectionContext } from "./selection";
import { Sidebar } from "./sidebar";
import { ThreadView } from "./thread-view";

export function AppShell({ inspect }: { inspect?: React.ReactNode }) {
  const chat = useMemo(() => createLocalChat(llm, window.localStorage), []);
  const [selectedId, select] = useState<string | null>(null);

  return (
    <ChatProvider llm={chat.llm} storage={chat.storage}>
      <ThemeProvider mode="light">
        <SelectionContext.Provider value={{ selectedId, select }}>
          <div className="flex h-dvh flex-col bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
            <Header />
            <div className="flex min-h-0 flex-1">
              <aside className="hidden w-[200px] shrink-0 border-zinc-100 border-r bg-zinc-50 md:block dark:border-zinc-800 dark:bg-zinc-900">
                <Sidebar />
              </aside>
              <main className="min-w-0 flex-1 px-4">
                <ThreadView />
              </main>
              {inspect ? (
                <aside className="hidden w-[300px] shrink-0 overflow-y-auto border-zinc-100 border-l bg-zinc-50 lg:block dark:border-zinc-800 dark:bg-zinc-900">
                  {inspect}
                </aside>
              ) : null}
            </div>
          </div>
        </SelectionContext.Provider>
      </ThemeProvider>
    </ChatProvider>
  );
}
