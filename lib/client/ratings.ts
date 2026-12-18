import { STORAGE_PREFIX, type KeyValueStore } from "./threads-storage";
import type { ChartStyle } from "./chart-style";

const KEY = `${STORAGE_PREFIX}:ratings`;
const MAX_ENTRIES = 200;

/** The visitor's thumbs for one recorded answer. No entry means the answer wasn't recorded, so it can't be rated. */
export type Rating = { traceId: string; value: "up" | "down" | null };

const isRating = (v: unknown): v is Rating =>
  typeof v === "object" && v !== null && typeof (v as Rating).traceId === "string" && ["up", "down", null].includes((v as Rating).value);

/** Ratings saved in the browser by answer key, so a pressed thumb survives a reload. */
export function createRatings(store: KeyValueStore) {
  const load = (): Map<string, Rating> => {
    try {
      const parsed: unknown = JSON.parse(store.getItem(KEY) ?? "{}");
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return new Map();
      return new Map(Object.entries(parsed).filter((e): e is [string, Rating] => isRating(e[1])));
    } catch {
      return new Map();
    }
  };
  let entries = load();
  let version = 0;
  const listeners = new Set<() => void>();

  const put = (key: string, rating: Rating) => {
    entries = load(); // another tab may have added some
    entries.delete(key); // re-insert so it counts as the newest
    entries.set(key, rating);
    entries = new Map([...entries].slice(-MAX_ENTRIES));
    try {
      store.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Storage full or disabled: ratings still work until the page closes.
    }
    version++;
    for (const listener of listeners) listener();
  };

  return {
    get: (answerKey: string): Rating | undefined => entries.get(answerKey),
    saveTrace: (answerKey: string, traceId: string) => put(answerKey, { traceId, value: null }),
    rate(answerKey: string, value: Rating["value"]) {
      const known = entries.get(answerKey);
      if (known) put(answerKey, { ...known, value });
    },
    // For useSyncExternalStore: an answer's entry is saved just after it finishes drawing.
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    version: () => version,
  };
}

export type Ratings = ReturnType<typeof createRatings>;

/** Langfuse ignores a delete until it has finished storing the score, which took it 4 to 7 seconds when measured. */
const SETTLE_MS = 15_000;

/** Sends ratings. If one fails the visitor isn't bothered: it only helps the demo's own quality checks. */
export function createRatingSender(fetcher: typeof fetch = (...args) => fetch(...args)) {
  const ratedAt = new Map<string, number>();
  const held = new Map<string, ReturnType<typeof setTimeout>>();

  const post = (rating: Rating, chartStyle?: ChartStyle) =>
    void fetcher("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(chartStyle ? { ...rating, chartStyle } : rating),
    }).catch(() => {});

  /** `chartStyle` records which chart style the answer was seen in, so the two styles can be compared. */
  return (rating: Rating, chartStyle?: ChartStyle): void => {
    const { traceId, value } = rating;
    clearTimeout(held.get(traceId));
    held.delete(traceId);
    if (value !== null) {
      ratedAt.set(traceId, Date.now());
      return post(rating, chartStyle);
    }
    const wait = (ratedAt.get(traceId) ?? -Infinity) + SETTLE_MS - Date.now();
    if (wait <= 0) return post(rating, chartStyle);
    held.set(
      traceId,
      setTimeout(() => {
        held.delete(traceId);
        post(rating, chartStyle);
      }, wait),
    );
  };
}

export const sendRating = createRatingSender();
