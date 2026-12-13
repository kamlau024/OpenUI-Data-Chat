import { describe, expect, it } from "vitest";
import { judgeEvaluator } from "@/lib/evals/judge";
import { GATEWAY_URL, syncJudge, type JudgeApi } from "@/scripts/judge-sync";

type Stored = { id: string; name: string; [k: string]: unknown };

function fakeApi(connections = [{ provider: "my-gateway", baseURL: GATEWAY_URL }]) {
  const evaluators: Stored[] = [];
  const rules: Stored[] = [];
  const calls: string[] = [];
  // Real responses come back with extra fields and nulls filled in.
  const store = (list: Stored[], kind: string) => ({
    list: async () => list as never,
    create: async (body: object) => {
      calls.push(`create ${kind}`);
      const item = { description: null, createdBy: null, ...structuredClone(body), id: `${kind}${list.length}` } as unknown as Stored;
      list.push(item);
      return item as never;
    },
    update: async (id: string, body: object) => {
      calls.push(`update ${kind}`);
      Object.assign(list.find((x) => x.id === id)!, structuredClone(body));
    },
  });
  const api: JudgeApi = {
    connections: async () => connections,
    datasetId: async () => "ds1",
    evaluators: store(evaluators, "evaluator"),
    rules: store(rules, "rule"),
  };
  return { api, evaluators, rules, calls };
}
const live = (rules: Stored[]) => rules.find((r) => /live/i.test(r.name))!;

describe("syncJudge", () => {
  it("creates the judge and both rules, with live grading off", async () => {
    const f = fakeApi();
    const result = await syncJudge(f.api, { live: "keep" });
    expect(result.created).toHaveLength(3);
    expect(live(f.rules).enabled).toBe(false);
  });

  it("changes nothing the second time", async () => {
    const f = fakeApi();
    await syncJudge(f.api, { live: "keep" });
    f.calls.length = 0;
    expect(await syncJudge(f.api, { live: "keep" })).toMatchObject({ created: [], updated: [], unchanged: [expect.any(String), expect.any(String), expect.any(String)] });
    expect(f.calls).toEqual([]);
  });

  it("updates only the judge when the prompt changed", async () => {
    const f = fakeApi();
    await syncJudge(f.api, { live: "keep" });
    f.evaluators[0].prompt = [{ role: "user", content: "old" }];
    f.calls.length = 0;
    expect((await syncJudge(f.api, { live: "keep" })).updated).toEqual(["judge_verdict"]);
    expect(f.calls).toEqual(["update evaluator"]);
    expect(f.evaluators[0].prompt).toEqual(judgeEvaluator("my-gateway").prompt);
  });

  it("only turns live grading on or off when told to", async () => {
    const f = fakeApi();
    await syncJudge(f.api, { live: true });
    expect(live(f.rules).enabled).toBe(true);
    await syncJudge(f.api, { live: "keep" });
    expect(live(f.rules).enabled).toBe(true);
    live(f.rules).sampling = 1;
    await syncJudge(f.api, { live: "keep" });
    expect(live(f.rules)).toMatchObject({ enabled: true, sampling: 0.2 });
    await syncJudge(f.api, { live: false });
    expect(live(f.rules).enabled).toBe(false);
  });

  it("stops when the gateway connection is missing or a name is used twice", async () => {
    await expect(syncJudge(fakeApi([]).api, { live: "keep" })).rejects.toThrow(/LLM connection/);
    const f = fakeApi();
    f.evaluators.push({ id: "a", name: "judge_verdict" }, { id: "b", name: "judge_verdict" });
    await expect(syncJudge(f.api, { live: "keep" })).rejects.toThrow(/two.*judge_verdict/i);
    expect(f.calls).toEqual([]);
  });

  it("accepts the gateway address with a trailing slash", async () => {
    const f = fakeApi([{ provider: "gw", baseURL: `${GATEWAY_URL}/` }]);
    expect((await syncJudge(f.api, { live: "keep" })).created).toHaveLength(3);
  });
});
