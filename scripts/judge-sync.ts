/** Creates or updates the AI judge and its rules in Langfuse, to match lib/evals/judge.ts. */
import type { LangfuseClient } from "@langfuse/client";
import { calibrationRule, JUDGE_MODEL, judgeEvaluator, liveRule, type RuleBody } from "@/lib/evals/judge";
import { syncDataset } from "./langfuse-run";

export const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1";
export const CALIBRATION_DATASET = "judge-calibration";

type Named = { id: string; name: string };
type Store<Body> = { list(): Promise<Named[]>; create(body: Body): Promise<Named>; update(id: string, body: Body): Promise<void> };

/** The few Langfuse calls this needs, so tests can stand in for them. */
export type JudgeApi = {
  connections(): Promise<{ provider: string; baseURL?: string }[]>;
  datasetId(name: string): Promise<string>;
  evaluators: Store<ReturnType<typeof judgeEvaluator>>;
  rules: Store<RuleBody>;
};

/** Whether `actual` already has everything in `wanted`. Langfuse adds fields of its own, which don't count. */
function matches(wanted: unknown, actual: unknown): boolean {
  if (Array.isArray(wanted)) return Array.isArray(actual) && wanted.length === actual.length && wanted.every((w, i) => matches(w, actual[i]));
  if (wanted && typeof wanted === "object") {
    return Boolean(actual) && Object.entries(wanted).every(([k, v]) => matches(v, (actual as Record<string, unknown>)[k]));
  }
  return (wanted ?? null) === (actual ?? null);
}

function findOne(list: Named[], name: string): Named | undefined {
  const found = list.filter((x) => x.name === name);
  if (found.length > 1) throw new Error(`Langfuse has two or more entries named "${name}". Delete the extra ones, then run this again.`);
  return found[0];
}

export async function syncJudge(api: JudgeApi, opts: { live: boolean | "keep" }) {
  const provider = (await api.connections()).find((c) => c.baseURL?.replace(/\/+$/, "") === GATEWAY_URL)?.provider;
  if (!provider) {
    throw new Error(
      [
        "Langfuse has no LLM connection for the Vercel AI Gateway. In Langfuse, open Settings → LLM Connections and add one:",
        "  Adapter: openai",
        `  Base URL: ${GATEWAY_URL}`,
        "  API key: your AI Gateway key",
        `  Custom model: ${JUDGE_MODEL}`,
      ].join("\n"),
    );
  }

  const [evaluators, rules] = [await api.evaluators.list(), await api.rules.list()];
  const result = { created: [] as string[], updated: [] as string[], unchanged: [] as string[] };

  const sync = async <Body extends { name: string }>(store: Store<Body>, existing: Named | undefined, body: Body) => {
    if (!existing) {
      result.created.push(body.name);
      return (await store.create(body)).id;
    }
    if (matches(body, existing)) {
      result.unchanged.push(body.name);
    } else {
      await store.update(existing.id, body);
      result.updated.push(body.name);
    }
    return existing.id;
  };

  // Look for clashing names before changing anything.
  const evaluator = judgeEvaluator(provider);
  const oldEvaluator = findOne(evaluators, evaluator.name);
  const oldLive = findOne(rules, liveRule("", false).name) as (Named & { enabled?: boolean }) | undefined;
  const oldTest = findOne(rules, calibrationRule("", "").name);

  const evaluatorId = await sync(api.evaluators, oldEvaluator, evaluator);
  await sync(api.rules, oldTest, calibrationRule(evaluatorId, await api.datasetId(CALIBRATION_DATASET)));
  const live = opts.live === "keep" ? (oldLive?.enabled ?? false) : opts.live;
  await sync(api.rules, oldLive, liveRule(evaluatorId, live));
  return { ...result, live };
}

/** Reads every page of a list. */
async function all<T>(page: (cursor?: string) => Promise<{ data: T[]; meta: { cursor?: string } }>): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  do {
    const { data, meta } = await page(cursor);
    items.push(...data);
    cursor = meta.cursor;
  } while (cursor);
  return items;
}

export function langfuseJudgeApi(client: LangfuseClient): JudgeApi {
  const { evaluators, evaluationRules, llmConnections, datasets } = client.api;
  return {
    connections: async () => (await llmConnections.list({ limit: 100 })).data,
    async datasetId(name) {
      await syncDataset(client, name, []);
      return (await datasets.get(name)).id;
    },
    evaluators: {
      list: () => all((cursor) => evaluators.list({ limit: 100, cursor })),
      create: (body) => evaluators.create(body),
      update: async (id, body) => void (await evaluators.update(id, body)),
    },
    rules: {
      list: () => all((cursor) => evaluationRules.list({ limit: 100, cursor })),
      create: (body) => evaluationRules.create(body),
      update: async (id, body) => void (await evaluationRules.update(id, body)),
    },
  };
}
