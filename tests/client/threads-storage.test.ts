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
    expect(STORAGE_PREFIX).toBe("openui-data-chat:v2");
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
    const store = memoryStore({ "ai-data-chat:v1:threads": JSON.stringify([{ id: "old", title: "x", createdAt: 1 }]) });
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

describe("createLocalChat linking answers to their records", async () => {
  const { vercelAIAdapter, vercelAIMessageFormat } = await import("@openuidev/react-headless");
  const { answerKey } = await import("@/lib/client/chat-view");

  const ask = async (headers: Record<string, string>) => {
    const events = [{ type: "start" }, { type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "the answer" }, { type: "text-end", id: "1" }, { type: "finish" }];
    const body = `${events.map((e) => `data: ${JSON.stringify(e)}`).join("\n\n")}\n\ndata: [DONE]\n\n`;
    const llm = {
      send: async () => new Response(body, { headers: { "content-type": "text/event-stream", ...headers } }),
      streamProtocol: vercelAIAdapter(),
      messageFormat: vercelAIMessageFormat,
    } as unknown as ChatLLM;
    const linked: [string, string][] = [];
    const store = memoryStore();
    const { llm: wrapped } = createLocalChat(llm, store, (key, traceId) => linked.push([key, traceId]));
    const res = await wrapped.send({ threadId: "t", messages: [firstMsg("why?")] } as unknown as Parameters<ChatLLM["send"]>[0]);
    await res.text();
    await new Promise((r) => setTimeout(r, 50));
    expect(store.data.get(`${STORAGE_PREFIX}:messages:t`)).toContain("the answer");
    return linked;
  };

  it("passes on the trace ID under the answer's key", async () => {
    expect(await ask({ "x-trace-id": "abc" })).toEqual([[answerKey("why?", "the answer"), "abc"]]);
  });

  it("passes on nothing when the answer wasn't recorded", async () => {
    expect(await ask({})).toEqual([]);
  });
});

describe("createLocalChat with damaged or unavailable storage", async () => {
  const { safeStore } = await import("@/lib/client/threads-storage");

  it("drops saved messages that aren't valid messages", async () => {
    const good = { id: "u1", role: "user", content: "hi" };
    const store = memoryStore({
      [`${STORAGE_PREFIX}:messages:t1`]: JSON.stringify([null, { id: "x" }, 7, { id: "y", role: "system", content: "x" }, good]),
    });
    const { storage } = createLocalChat(fakeLlm, store);
    expect(await storage.thread!.getMessages("t1")).toEqual([good]);
  });

  it("safeStore falls back to memory when the browser blocks storage", () => {
    const blocked = {
      get localStorage(): Storage {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    };
    const store = safeStore(blocked);
    store.setItem("k", "v");
    expect(store.getItem("k")).toBe("v");
  });

  it("safeStore uses localStorage when it's available", () => {
    const real = memoryStore();
    expect(safeStore({ localStorage: real as unknown as Storage })).toBe(real);
  });
});
