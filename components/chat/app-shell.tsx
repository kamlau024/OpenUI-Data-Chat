"use client";

import { ThemeProvider } from "@openuidev/intelligent-ui-library";
import { ChatProvider } from "@openuidev/react-headless";
import { useSystemThemeMode } from "@openuidev/react-ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { InspectPanel } from "@/components/inspect/inspect-panel";
import { createChartStyleStore } from "@/lib/client/chart-style";
import { llm } from "@/lib/client/llm";
import { createPromptHistory } from "@/lib/client/prompt-history";
import { createRatings } from "@/lib/client/ratings";
import { createSuggestionCache } from "@/lib/client/suggestions";
import { createLocalChat, safeStore } from "@/lib/client/threads-storage";
import { ChartStyleProvider, ChartStyleSwitch } from "./chart-style";
import { Drawer } from "./drawer";
import { Header } from "./header";
import { ResizeHandle } from "./resize-handle";
import { SelectionContext } from "./selection";
import { Sidebar } from "./sidebar";
import { darkTheme, lightTheme } from "./theme";
import { ThreadView } from "./thread-view";
import { usePanels } from "./use-panels";

export function AppShell({ recording }: { recording: boolean }) {
  const store = useMemo(() => safeStore(window), []);
  const ratings = useMemo(() => createRatings(store), [store]);
  const chat = useMemo(() => createLocalChat(llm, store, ratings.saveTrace), [store, ratings]);
  const promptHistory = useMemo(() => createPromptHistory(store), [store]);
  const suggestionCache = useMemo(() => createSuggestionCache(store), [store]);
  const chartStyles = useMemo(() => createChartStyleStore(store), [store]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeId, view] = useState<string | null>(null);
  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    view(id);
  }, []);
  const [drawer, setDrawer] = useState<"chats" | "inspect" | null>(null);
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const panels = usePanels(store);
  const mode = useSystemThemeMode();

  // Tailwind's dark: variant (and the Kokonut components) key off a .dark class.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", mode === "dark");
  }, [mode]);

  return (
    <ChatProvider llm={chat.llm} storage={chat.storage}>
      <ChartStyleProvider store={chartStyles}>
        <ThemeProvider darkTheme={darkTheme} lightTheme={lightTheme} mode={mode}>
          <SelectionContext.Provider value={{ selectedId, select, activeId, view }}>
            <div className="flex h-dvh flex-col bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
              <Header
                onToggleInspect={() => (panels.fits("right") ? panels.toggle("right") : setDrawer("inspect"))}
                onToggleSidebar={() => (panels.fits("left") ? panels.toggle("left") : setDrawer("chats"))}
                panels={panels.shown}
              />
              <div className="flex min-h-0 flex-1">
                {panels.shown.left ? (
                  <aside
                    className="relative shrink-0 border-zinc-100 border-r bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900"
                    style={{ width: panels.width.left }}
                  >
                    <div className="h-full overflow-y-auto">
                      <Sidebar />
                    </div>
                    <ResizeHandle
                      label="Resize chats"
                      onCommit={(px) => panels.commit("left", px)}
                      onReset={() => panels.reset("left")}
                      onResize={(px) => panels.resize("left", px)}
                      room={panels.room("left")}
                      side="left"
                      width={panels.width.left}
                    />
                  </aside>
                ) : null}
                <main className="min-w-0 flex-1 px-3 sm:px-4">
                  <ThreadView promptHistory={promptHistory} ratings={ratings} recording={recording} suggestionCache={suggestionCache} />
                </main>
                {panels.shown.right ? (
                  <aside
                    className="relative shrink-0 border-zinc-100 border-l bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900"
                    style={{ width: panels.width.right }}
                  >
                    <div className="h-full overflow-y-auto">
                      <InspectPanel />
                    </div>
                    <ResizeHandle
                      label="Resize how answers were made"
                      onCommit={(px) => panels.commit("right", px)}
                      onReset={() => panels.reset("right")}
                      onResize={(px) => panels.resize("right", px)}
                      room={panels.room("right")}
                      side="right"
                      width={panels.width.right}
                    />
                  </aside>
                ) : null}
              </div>
            </div>
            <Drawer label="Chats" onClose={closeDrawer} open={drawer === "chats"} side="left">
              <div className="pt-8">
                <Sidebar onNavigate={closeDrawer} />
                <ChartStyleSwitch className="flex border-zinc-100 border-t px-3 py-3 md:hidden dark:border-zinc-800" />
              </div>
            </Drawer>
            <Drawer label="How this was answered" onClose={closeDrawer} open={drawer === "inspect"} side="right">
              <div className="pt-6">
                <InspectPanel />
              </div>
            </Drawer>
          </SelectionContext.Provider>
        </ThemeProvider>
      </ChartStyleProvider>
    </ChatProvider>
  );
}
