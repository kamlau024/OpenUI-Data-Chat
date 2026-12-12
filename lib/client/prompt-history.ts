import { type KeyValueStore, STORAGE_PREFIX } from "./threads-storage";

export const MAX_PROMPTS = 50;
const KEY = `${STORAGE_PREFIX}:prompts`;

/** The visitor's own prompts, oldest first, kept in the browser across chats. */
export function createPromptHistory(store: KeyValueStore) {
  const list = (): string[] => {
    try {
      const saved: unknown = JSON.parse(store.getItem(KEY) ?? "[]");
      return Array.isArray(saved) && saved.every((p) => typeof p === "string") ? saved : [];
    } catch {
      return [];
    }
  };
  const add = (prompt: string) => {
    const prompts = list();
    if (!prompt.trim() || prompts.at(-1) === prompt) return;
    try {
      store.setItem(KEY, JSON.stringify([...prompts, prompt].slice(-MAX_PROMPTS)));
    } catch {
      // Storage is full: history is a convenience, so sending still works.
    }
  };
  return { list, add };
}

export type PromptHistory = ReturnType<typeof createPromptHistory>;

/** How far back the input is (0 = not walking), what it shows there, and the draft to return to. */
export type Walk = { back: number; shown: string; draft: string };
export const startWalk: Walk = { back: 0, shown: "", draft: "" };

/** What Up or Down does to the input, or null to leave the key to the browser. */
export function stepHistory({ key, value, caret, walk, prompts }: {
  key: "up" | "down";
  value: string;
  caret: number;
  walk: Walk;
  prompts: string[];
}): { value: string; walk: Walk } | null {
  // Editing a recalled prompt, or sending it, ends the walk.
  const walking = walk.back > 0 && value === walk.shown;
  if (key === "down" && !walking) return null;
  // In multi-line text, Up moves the caret until it's on the first line.
  if (key === "up" && !walking && value.slice(0, caret).includes("\n")) return null;
  if (prompts.length === 0) return null;

  const draft = walking ? walk.draft : value;
  const from = walking ? walk.back : 0;
  const back = key === "up" ? Math.min(from + 1, prompts.length) : from - 1;
  const shown = back === 0 ? draft : (prompts.at(-back) ?? draft);
  return { value: shown, walk: { back, shown, draft } };
}
