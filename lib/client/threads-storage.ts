import {
  processStreamedMessage,
  type ChatLLM,
  type ChatStorage,
  type Message,
  type Thread,
  type UserMessage,
} from "@openuidev/react-headless";
import { latestAnswerKey } from "./chat-view";

/** Bump the version when the saved shape changes; old data is then ignored, never parsed. */
export const STORAGE_PREFIX = "openui-data-chat:v2";

export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const threadsKey = `${STORAGE_PREFIX}:threads`;
const messagesKey = (threadId: string) => `${STORAGE_PREFIX}:messages:${threadId}`;

const isThread = (t: unknown): t is Thread =>
  typeof t === "object" && t !== null && typeof (t as Thread).id === "string" && typeof (t as Thread).title === "string";

/** The roles this app saves; content, when present, is text or parts. */
const isMessage = (m: unknown): m is Message => {
  if (typeof m !== "object" || m === null) return false;
  const { id, role, content } = m as { id?: unknown; role?: unknown; content?: unknown };
  if (typeof id !== "string") return false;
  if (role !== "user" && role !== "assistant" && role !== "tool") return false;
  return content === undefined || content === null || typeof content === "string" || Array.isArray(content);
};

/**
 * localStorage, or an in-memory stand-in when the browser blocks it (for
 * example with all site data disabled, where merely reading it throws).
 * Chats then last until the tab closes instead of crashing the app.
 */
export function safeStore(win: { localStorage: Storage }): KeyValueStore {
  try {
    const store = win.localStorage;
    const probe = `${STORAGE_PREFIX}:probe`;
    store.setItem(probe, "1");
    store.removeItem(probe);
    return store;
  } catch {
    const data = new Map<string, string>();
    return {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    };
  }
}

/**
 * Chats saved in the visitor's own browser (spec §6): no accounts, nothing
 * stored on the server. Wraps the LLM so each finished reply is saved too.
 * Every read tolerates missing, corrupt or old-format data.
 */
export function createLocalChat(
  llm: ChatLLM,
  store: KeyValueStore,
  /** Called when a finished answer was recorded, with the key to rate it by. */
  onRecorded?: (answerKey: string, traceId: string) => void,
): { llm: ChatLLM; storage: ChatStorage } {
  const readArray = (key: string): unknown[] => {
    try {
      const value: unknown = JSON.parse(store.getItem(key) ?? "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  };
  const write = (key: string, value: unknown) => {
    try {
      store.setItem(key, JSON.stringify(value));
    } catch {
      // Storage full or disabled: the chat still works, it just isn't saved.
    }
  };
  const threads = () => readArray(threadsKey).filter(isThread);

  const send: ChatLLM["send"] = async (params) => {
    write(messagesKey(params.threadId), params.messages);
    const response = await llm.send(params);
    if (!response.ok || !response.body) return response;

    const traceId = response.headers.get("x-trace-id"); // TRACE_HEADER, named here to keep server code out of the browser
    const [forChat, forStorage] = response.body.tee();
    const reply = new Map<string, Message>();
    const keep = (message: Message) => reply.set(message.id, message);
    processStreamedMessage({
      response: new Response(forStorage, response),
      createMessage: keep,
      updateMessage: keep,
      adapter: llm.streamProtocol,
    })
      .catch(() => {})
      .finally(() => {
        const messages = [...params.messages, ...reply.values()];
        write(messagesKey(params.threadId), messages);
        const key = traceId && latestAnswerKey(messages);
        if (key) onRecorded?.(key, traceId);
      });

    return new Response(forChat, response);
  };

  return {
    llm: { ...llm, send },
    storage: {
      thread: {
        async listThreads() {
          return { threads: threads() };
        },
        async createThread(firstMessage: UserMessage) {
          const text = typeof firstMessage.content === "string" ? firstMessage.content.trim() : "";
          const thread: Thread = {
            id: crypto.randomUUID(),
            title: text.slice(0, 60) || "New chat",
            createdAt: Date.now(),
          };
          write(threadsKey, [thread, ...threads()]);
          return thread;
        },
        async getMessages(threadId: string) {
          return readArray(messagesKey(threadId)).filter(isMessage);
        },
        async updateThread(thread: Thread) {
          write(threadsKey, threads().map((t) => (t.id === thread.id ? thread : t)));
          return thread;
        },
        async deleteThread(id: string) {
          write(threadsKey, threads().filter((t) => t.id !== id));
          try {
            store.removeItem(messagesKey(id));
          } catch {}
        },
      },
    },
  };
}
