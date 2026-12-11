import { STORAGE_PREFIX, type KeyValueStore } from "./threads-storage";

const KEY = `${STORAGE_PREFIX}:suggestions`;
const MAX_ENTRIES = 50;

type Entries = Record<string, string[]>;
const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string");

/**
 * Follow-up suggestions saved per answer, so reopening a chat shows its pills
 * without another model call. Only the most recent answers are kept.
 */
export function createSuggestionCache(store: KeyValueStore) {
  const read = (): Entries => {
    try {
      const parsed: unknown = JSON.parse(store.getItem(KEY) ?? "{}");
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
      return Object.fromEntries(Object.entries(parsed).filter(([, v]) => isStringList(v)));
    } catch {
      return {};
    }
  };
  return {
    get(answerId: string): string[] | undefined {
      return read()[answerId];
    },
    set(answerId: string, suggestions: string[]) {
      const entries = read();
      delete entries[answerId]; // re-insert so it counts as the newest
      entries[answerId] = suggestions;
      const kept = Object.entries(entries).slice(-MAX_ENTRIES);
      try {
        store.setItem(KEY, JSON.stringify(Object.fromEntries(kept)));
      } catch {}
    },
  };
}

export type SuggestionCache = ReturnType<typeof createSuggestionCache>;

/** Asks /api/suggest for follow-ups. Any failure (offline, rate limit, bad reply) means no pills. */
export async function fetchSuggestions(
  input: { question: string; queries: string[]; findings: string },
  fetcher: typeof fetch = fetch,
): Promise<string[]> {
  try {
    const res = await fetcher("/api/suggest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) return [];
    const data: unknown = await res.json();
    const list = (data as { suggestions?: unknown })?.suggestions;
    return isStringList(list) ? list : [];
  } catch {
    return [];
  }
}
