import type { LangfuseClient } from "@langfuse/client";
import { describe, expect, it, vi } from "vitest";
import { describeApp, runName, syncDataset } from "@/scripts/langfuse-run";

describe("runName", () => {
  it("says which model and code version ran, and when", () => {
    const now = new Date(2026, 11, 12, 17, 30);
    expect(runName({ model: "gpt-5.4-mini", commit: "5012667", now })).toBe("gpt-5.4-mini · 5012667 · 2026-12-12 17:30");
  });
});

describe("describeApp", () => {
  const local = () => ({ model: "gpt-5.4-mini", commit: "5012667" });
  it("names the local model and code only for a local app", () => {
    expect(describeApp("http://localhost:3124", local)).toEqual(local());
    expect(describeApp("http://127.0.0.1:3000", local)).toEqual(local());
    expect(describeApp("https://openui-data-chat.vercel.app", local)).toEqual({ model: "unknown model", commit: "openui-data-chat.vercel.app" });
  });
});

describe("syncDataset", () => {
  it("sends the same item IDs every time, so nothing is duplicated", async () => {
    const createItem = vi.fn(async (item: { id?: string }) => item);
    const create = vi.fn(async () => ({}));
    const get = vi.fn().mockRejectedValueOnce(Object.assign(new Error("not found"), { statusCode: 404 })).mockResolvedValue({});
    const client = { api: { datasets: { create, get } }, dataset: { createItem } } as unknown as LangfuseClient;
    const items = [{ id: "a", input: 1 }, { id: "b", input: 2, expectedOutput: "x" }];
    await syncDataset(client, "known", items);
    await syncDataset(client, "known", items);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({ name: "known" });
    expect(createItem.mock.calls.map(([i]) => i.id)).toEqual(["known-a", "known-b", "known-a", "known-b"]);
    expect(createItem).toHaveBeenCalledWith({ id: "known-b", datasetName: "known", input: 2, expectedOutput: "x" });
  });
});
