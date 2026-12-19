import { PanelLeft, PanelRight } from "lucide-react";
import type { PanelSide } from "@/lib/client/panels";
import { DATASET } from "@/lib/data/dataset";
import { ChartStyleSwitch } from "./chart-style";
import { Logo } from "./logo";

function GithubMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden className={className} fill="currentColor" viewBox="0 0 16 16">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

export const REPO_URL = "https://github.com/kamlau024/OpenUI-Data-Chat";

const toggleClass = "rounded-md p-1 text-zinc-500 hover:bg-zinc-100 aria-pressed:text-zinc-900 dark:hover:bg-zinc-800 dark:aria-pressed:text-zinc-100";

/**
 * panels says which side panels are on screen: their buttons then hide or show
 * them (and on small screens open the drawers instead, which AppShell decides).
 */
export function Header({
  onToggleSidebar,
  onToggleInspect,
  panels,
}: {
  onToggleSidebar?: () => void;
  onToggleInspect?: () => void;
  panels?: Record<PanelSide, boolean>;
}) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-100 px-4 dark:border-zinc-800">
      <div className="flex items-center gap-2">
        <button aria-label={panels?.left ? "Hide chats" : "Show chats"} aria-pressed={panels ? panels.left : undefined} className={toggleClass} onClick={onToggleSidebar} type="button">
          <PanelLeft className="size-4" />
        </button>
        <Logo className="size-6" />
        <span className="flex flex-col items-end gap-0.5 leading-none">
          <span className="font-semibold text-[14px] leading-none tracking-tight">OpenUIDataChat</span>
          <span className="rounded-full border border-zinc-200 bg-zinc-100 px-1.5 py-px font-medium text-[10px] text-zinc-600 tabular-nums leading-3 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
            {process.env.NEXT_PUBLIC_APP_VERSION}
          </span>
        </span>
      </div>
      <div className="flex items-center gap-3 text-[12px] text-zinc-500">
        <ChartStyleSwitch className="hidden md:flex" />
        <span className="hidden sm:inline">
          Kaggle dataset:{" "}
          <a className="underline-offset-4 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100" href={DATASET.url} rel="noreferrer" target="_blank" title="View the dataset on Kaggle">
            {DATASET.label}
          </a>
        </span>
        <a className="flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-zinc-600 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300" href={REPO_URL} rel="noreferrer" target="_blank">
          <GithubMark className="size-3.5" /> <span className="max-[359px]:sr-only">GitHub</span>
        </a>
        <button
          aria-label={panels?.right ? "Hide how answers were made" : "Show how answers were made"}
          aria-pressed={panels ? panels.right : undefined}
          className={toggleClass}
          onClick={onToggleInspect}
          type="button"
        >
          <PanelRight className="size-4" />
        </button>
      </div>
    </header>
  );
}
