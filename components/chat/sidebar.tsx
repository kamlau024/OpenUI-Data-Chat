"use client";

import { useThreadList } from "@openuidev/react-headless";
import { Plus, Trash2 } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/lib/utils";

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { threads, selectedThreadId, loadThreads, selectThread, switchToNewThread, deleteThread } = useThreadList();
  useEffect(() => loadThreads(), [loadThreads]);

  return (
    <nav aria-label="Chats" className="flex h-full flex-col gap-1 p-2.5 text-[13px]">
      <button
        className="mb-3 flex items-center gap-1.5 rounded-[10px] border border-zinc-200 bg-white px-2.5 py-1.5 font-medium shadow-[0_1px_1px_rgb(0_0_0/0.03)] hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
        onClick={() => {
          switchToNewThread();
          onNavigate?.();
        }}
        type="button"
      >
        <Plus className="size-3.5" /> New chat
      </button>
      <p className="mx-2 mb-1 text-[11px] text-zinc-400 uppercase tracking-wider">Recent</p>
      {threads.length === 0 ? <p className="mx-2 text-zinc-400">No chats yet</p> : null}
      <ul className="flex flex-col gap-0.5 overflow-y-auto">
        {threads.map((t) => (
          <li className="group/thread relative" key={t.id}>
            <button
              className={cn(
                "w-full truncate rounded-lg px-2.5 py-1.5 pr-7 text-left text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
                t.id === selectedThreadId && "bg-zinc-200 font-medium text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
              )}
              onClick={() => {
                selectThread(t.id);
                onNavigate?.();
              }}
              title={t.title}
              type="button"
            >
              {t.title}
            </button>
            <button
              aria-label={`Delete chat ${t.title}`}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-1 text-zinc-400 opacity-0 hover:text-rose-600 focus-visible:opacity-100 group-hover/thread:opacity-100"
              onClick={() => deleteThread(t.id)}
              type="button"
            >
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
