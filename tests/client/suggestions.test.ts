import { describe, expect, it, vi } from "vitest";
import { createSuggestionCache, fetchSuggestions } from "@/lib/client/suggestions";
import { STORAGE_PREFIX, type KeyValueStore } from "@/lib/client/threads-storage";

function memoryStore(seed: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed));
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe("createSuggestionCache", () => {
  it("remembers suggestions per answer", () => {
    const cache = createSuggestionCache(memoryStore());
    cache.set("a1", ["x", "y", "z"]);
    expect(cache.get("a1")).toEqual(["x", "y", "z"]);
    expect(cache.get("a2")).toBeUndefined();
  });

  it("keeps only the 50 most recent answers", () => {
    const store = memoryStore();
    const cache = createSuggestionCache(store);
    for (let i = 0; i < 55; i++) cache.set(`a${i}`, ["q"]);
    expect(cache.get("a0")).toBeUndefined();
    expect(cache.get("a54")).toEqual(["q"]);
  });

  it("ignores corrupt data", () => {
    const cache = createSuggestionCache(memoryStore({ [`${STORAGE_PREFIX}:suggestions`]: "{not json" }));
    expect(cache.get("a1")).toBeUndefined();
    cache.set("a1", ["ok"]);
    expect(cache.get("a1")).toEqual(["ok"]);
  });

  it("drops entries that aren't string lists", () => {
    const cache = createSuggestionCache(memoryStore({ [`${STORAGE_PREFIX}:suggestions`]: JSON.stringify({ a1: [1, 2], a2: "x" }) }));
    expect(cache.get("a1")).toBeUndefined();
    expect(cache.get("a2")).toBeUndefined();
  });
});

describe("fetchSuggestions", () => {
  it("posts the question and query purposes and returns the list", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ suggestions: ["a", "b", "c"] }));
    expect(await fetchSuggestions({ question: "q", queries: ["p"], findings: "" }, fetcher)).toEqual(["a", "b", "c"]);
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ question: "q", queries: ["p"], findings: "" });
  });

  it("returns [] on any failure", async () => {
    expect(await fetchSuggestions({ question: "q", queries: [], findings: "" }, vi.fn().mockResolvedValue(new Response("", { status: 429 })))).toEqual([]);
    expect(await fetchSuggestions({ question: "q", queries: [], findings: "" }, vi.fn().mockRejectedValue(new Error("offline")))).toEqual([]);
    expect(await fetchSuggestions({ question: "q", queries: [], findings: "" }, vi.fn().mockResolvedValue(Response.json({ nope: 1 })))).toEqual([]);
  });
});
