import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRatings, createRatingSender } from "@/lib/client/ratings";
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

describe("createRatingSender", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const setup = () => {
    const sent: unknown[] = [];
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      const { traceId, value } = JSON.parse(String(init.body));
      sent.push([traceId, value]);
      return new Response(null, { status: 204 });
    });
    return { sent, fetcher, send: createRatingSender(fetcher as unknown as typeof fetch) };
  };

  it("posts a rating right away", () => {
    const { send, sent, fetcher } = setup();
    send({ traceId: id(1), value: "up" });
    send({ traceId: id(1), value: "down" });
    expect(sent).toEqual([[id(1), "up"], [id(1), "down"]]);
    expect(fetcher).toHaveBeenCalledWith("/api/feedback", expect.objectContaining({ method: "POST" }));
  });

  it("sends the chart style with the rating", () => {
    const bodies: unknown[] = [];
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 204 });
    });
    const send = createRatingSender(fetcher as unknown as typeof fetch);
    send({ traceId: id(1), value: "up" }, "openui");
    send({ traceId: id(2), value: "down" });
    expect(bodies).toEqual([{ traceId: id(1), value: "up", chartStyle: "openui" }, { traceId: id(2), value: "down" }]);
  });

  it("swallows failures", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("offline");
    });
    createRatingSender(fetcher as unknown as typeof fetch)({ traceId: id(1), value: "up" });
    await vi.runAllTimersAsync();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("holds a quick take-back until Langfuse can delete the rating", () => {
    const { send, sent } = setup();
    send({ traceId: id(1), value: "up" });
    vi.advanceTimersByTime(2_000);
    send({ traceId: id(1), value: null });
    vi.advanceTimersByTime(12_999);
    expect(sent).toEqual([[id(1), "up"]]);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([[id(1), "up"], [id(1), null]]);
  });

  it("drops a held take-back when the visitor rates again", () => {
    const { send, sent } = setup();
    send({ traceId: id(1), value: "up" });
    send({ traceId: id(1), value: null });
    send({ traceId: id(2), value: "up" }); // another answer doesn't matter
    send({ traceId: id(1), value: "down" });
    vi.advanceTimersByTime(60_000);
    expect(sent).toEqual([[id(1), "up"], [id(2), "up"], [id(1), "down"]]);
  });

  it("takes back an older rating right away", () => {
    const { send, sent } = setup();
    send({ traceId: id(1), value: null }); // rated before a reload
    expect(sent).toEqual([[id(1), null]]);
  });
});
