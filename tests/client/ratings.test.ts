import { describe, expect, it, vi } from "vitest";
import { createRatings, sendRating } from "@/lib/client/ratings";
import { STORAGE_PREFIX, type KeyValueStore } from "@/lib/client/threads-storage";

function memoryStore(seed: Record<string, string> = {}): KeyValueStore {
  const data = new Map(Object.entries(seed));
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}
const id = (n: number) => n.toString(16).padStart(32, "0");

describe("createRatings", () => {
  it("remembers which recorded answer a rating belongs to, across reloads", () => {
    const store = memoryStore();
    const ratings = createRatings(store);
    expect(ratings.get("a")).toBeUndefined();
    ratings.saveTrace("a", id(1));
    expect(ratings.get("a")).toEqual({ traceId: id(1), value: null });
    ratings.rate("a", "down");
    expect(createRatings(store).get("a")).toEqual({ traceId: id(1), value: "down" });
  });

  it("starts fresh when the same answer is given again", () => {
    const ratings = createRatings(memoryStore());
    ratings.saveTrace("a", id(1));
    ratings.rate("a", "up");
    ratings.saveTrace("a", id(2));
    expect(ratings.get("a")).toEqual({ traceId: id(2), value: null });
  });

  it("ignores a rating for an answer that wasn't recorded", () => {
    const ratings = createRatings(memoryStore());
    ratings.rate("a", "up");
    expect(ratings.get("a")).toBeUndefined();
  });

  it("reads corrupt storage as empty", () => {
    for (const bad of ["{oops", "[]", "null", '{"a":{"traceId":5}}']) {
      expect(createRatings(memoryStore({ [`${STORAGE_PREFIX}:ratings`]: bad })).get("a")).toBeUndefined();
    }
  });

  it("keeps the newest 200", () => {
    const ratings = createRatings(memoryStore());
    for (let i = 0; i < 201; i++) ratings.saveTrace(`k${i}`, id(i));
    expect(ratings.get("k0")).toBeUndefined();
    expect(ratings.get("k1")).toBeDefined();
    expect(ratings.get("k200")).toBeDefined();
  });

  it("tells the page when something changed", () => {
    const ratings = createRatings(memoryStore());
    const changed = vi.fn();
    const stop = ratings.subscribe(changed);
    const before = ratings.version();
    ratings.saveTrace("a", id(1));
    expect(changed).toHaveBeenCalledTimes(1);
    expect(ratings.version()).not.toBe(before);
    stop();
    ratings.rate("a", "up");
    expect(changed).toHaveBeenCalledTimes(1);
  });
});

describe("sendRating", () => {
  it("posts the rating and swallows failures", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("offline");
    });
    await expect(sendRating({ traceId: id(1), value: "up" }, fetcher as unknown as typeof fetch)).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledWith("/api/feedback", expect.objectContaining({ method: "POST", body: JSON.stringify({ traceId: id(1), value: "up" }) }));
  });
});
