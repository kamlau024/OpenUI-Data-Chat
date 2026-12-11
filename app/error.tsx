"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { STORAGE_PREFIX } from "@/lib/client/threads-storage";

/** Last resort if the chat crashes: offer a retry, or clearing saved chats if they're the cause. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const clearChats = () => {
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith(STORAGE_PREFIX)) localStorage.removeItem(key);
    } catch {}
    window.location.reload();
  };

  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-white px-6 text-center text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <h1 className="font-semibold text-[18px]">Something went wrong</h1>
      <p className="max-w-sm text-[14px] text-zinc-500">The chat hit an unexpected error. Try again, or clear your saved chats if it keeps happening.</p>
      <div className="flex gap-2">
        <button className="rounded-[10px] bg-zinc-900 px-3 py-1.5 text-[13px] text-white dark:bg-zinc-100 dark:text-zinc-900" onClick={() => retry()} type="button">
          Try again
        </button>
        <button className="rounded-[10px] border border-zinc-200 px-3 py-1.5 text-[13px] dark:border-zinc-700" onClick={clearChats} type="button">
          Clear saved chats
        </button>
      </div>
    </div>
  );
}
