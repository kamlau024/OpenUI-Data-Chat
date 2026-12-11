import { describe, expect, it } from "vitest";
import type { ChatLLM, Message, UserMessage } from "@openuidev/react-headless";
import { createLocalChat, STORAGE_PREFIX, type KeyValueStore } from "@/lib/client/threads-storage";

function memoryStore(seed: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}
const fakeLlm = { send: async () => new Response("") } as unknown as ChatLLM;
const firstMsg = (content: string) => ({ id: "u1", role: "user", content }) as UserMessage;

describe("createLocalChat storage", () => {
  it("uses a versioned key prefix", () => {
    expect(STORAGE_PREFIX).toBe("ai-data-chat:v1");
  });

  it("creates a thread titled from the first question and lists it", async () => {
    const { storage } = createLocalChat(fakeLlm, memoryStore());
    const t = await storage!.thread!.createThread(firstMsg("  What's total profit by region?  "));
    expect(t.title).toBe("What's total profit by region?");
    const { threads } = await storage!.thread!.listThreads();
    expect(threads.map((x) => x.id)).toEqual([t.id]);
  });

  it("round-trips saved messages", async () => {
    const store = memoryStore();
    const { storage } = createLocalChat(fakeLlm, store);
    const t = await storage!.thread!.createThread(firstMsg("hi"));
    const msgs: Message[] = [{ id: "u1", role: "user", content: "hi" } as Message];
    store.setItem(`${STORAGE_PREFIX}:messages:${t.id}`, JSON.stringify(msgs));
    expect(await storage!.thread!.getMessages(t.id)).toEqual(msgs);
  });

  it("returns empty lists for corrupt data instead of throwing", async () => {
    const store = memoryStore({
      [`${STORAGE_PREFIX}:threads`]: "{not json",
      [`${STORAGE_PREFIX}:messages:x`]: '{"not":"an array"}',
    });
    const { storage } = createLocalChat(fakeLlm, store);
    expect((await storage!.thread!.listThreads()).threads).toEqual([]);
    expect(await storage!.thread!.getMessages("x")).toEqual([]);
  });

  it("drops thread entries that are not valid threads", async () => {
    const store = memoryStore({
      [`${STORAGE_PREFIX}:threads`]: JSON.stringify([{ id: "a", title: "ok", createdAt: 1 }, { nope: true }, null]),
    });
    const { storage } = createLocalChat(fakeLlm, store);
    expect((await storage!.thread!.listThreads()).threads.map((t) => t.id)).toEqual(["a"]);
  });

  it("ignores data saved under an older version prefix", async () => {
    const store = memoryStore({ "ai-data-chat:v0:threads": JSON.stringify([{ id: "old", title: "x", createdAt: 1 }]) });
    const { storage } = createLocalChat(fakeLlm, store);
    expect((await storage!.thread!.listThreads()).threads).toEqual([]);
  });

  it("deletes a thread and its messages", async () => {
    const store = memoryStore();
    const { storage } = createLocalChat(fakeLlm, store);
    const t = await storage!.thread!.createThread(firstMsg("hi"));
    store.setItem(`${STORAGE_PREFIX}:messages:${t.id}`, "[]");
    await storage!.thread!.deleteThread(t.id);
    expect((await storage!.thread!.listThreads()).threads).toEqual([]);
    expect(store.data.has(`${STORAGE_PREFIX}:messages:${t.id}`)).toBe(false);
  });
});
