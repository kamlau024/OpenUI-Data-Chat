/** Saves eval runs to Langfuse. Used by the eval scripts only, never by the app. */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { LangfuseClient } from "@langfuse/client";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { BasicTracerProvider } from "@opentelemetry/sdk-trace-base";
import { config } from "@/lib/config";

export function loadLocalEnv(): void {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
}

/** Starts Langfuse, runs `fn`, and always sends what is waiting. */
export async function withLangfuse<T>(fn: (client: LangfuseClient) => Promise<T>): Promise<T> {
  const settings = {
    publicKey: process.env.LANGFUSE_PUBLIC_KEY,
    secretKey: process.env.LANGFUSE_SECRET_KEY,
    baseUrl: process.env.LANGFUSE_BASE_URL,
  };
  const provider = new BasicTracerProvider({ spanProcessors: [new LangfuseSpanProcessor(settings)] });
  // Global is fine in a script; Langfuse's experiment runner only looks there.
  trace.setGlobalTracerProvider(provider);
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  const client = new LangfuseClient(settings);
  try {
    return await fn(client);
  } finally {
    await Promise.allSettled([provider.forceFlush(), client.flush()]);
    await Promise.allSettled([provider.shutdown()]);
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

export function runName({ model, commit, now }: { model: string; commit: string; now: Date }): string {
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `${model} · ${commit} · ${day} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

type Version = { model: string; commit: string };

/** This checkout's model and commit, with "+" when there are uncommitted changes. */
export function localVersion(): Version {
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
  let commit = "no git";
  try {
    commit = git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain") ? "+" : "");
  } catch {}
  return { model: config.openaiModel(), commit };
}

/** What was tested. A deployed app may run other code or another model, so only its address is certain. */
export function describeApp(base: string, local: () => Version = localVersion): Version {
  const { hostname } = new URL(base);
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname) ? local() : { model: "unknown model", commit: hostname };
}

type Item = { id: string; input: unknown; expectedOutput?: unknown; metadata?: unknown };
type DatasetItem = Awaited<ReturnType<LangfuseClient["dataset"]["createItem"]>>;

/** Creates the dataset and its items, or updates them. Item IDs are unique in a whole project, so the name goes in front. */
export async function syncDataset(client: LangfuseClient, name: string, items: Item[]): Promise<DatasetItem[]> {
  try {
    await client.api.datasets.get(name);
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode !== 404) throw error;
    await client.api.datasets.create({ name });
  }
  const saved: DatasetItem[] = [];
  for (const { id, ...item } of items) {
    saved.push(await client.dataset.createItem({ ...item, id: `${name}-${id}`, datasetName: name }));
  }
  return saved;
}

type Score = { name: string; value: number; dataType: "BOOLEAN" | "NUMERIC"; comment?: string };

/** Saves answers that already exist as one run, so a Langfuse problem can't disturb the questions themselves. */
export async function saveRun(
  client: LangfuseClient,
  run: {
    dataset: string;
    runName: string;
    metadata: Record<string, unknown>;
    items: (Item & { output: unknown; scores?: Score[] })[];
    runScores?: Score[];
  },
) {
  const saved = await syncDataset(
    client,
    run.dataset,
    run.items.map(({ id, input, expectedOutput, metadata }) => ({
      id,
      input,
      ...(expectedOutput !== undefined && { expectedOutput }),
      ...(metadata !== undefined && { metadata }),
    })),
  );
  const answers = new Map(run.items.map((item, i) => [saved[i].id, item]));
  const result = await client.experiment.run({
    name: run.dataset,
    runName: run.runName,
    metadata: run.metadata,
    data: saved,
    task: async (item) => answers.get((item as DatasetItem).id)?.output,
  });
  for (const { item, traceId } of result.itemResults) {
    for (const score of answers.get((item as DatasetItem).id)?.scores ?? []) {
      client.score.create({ ...score, traceId, environment: "sdk-experiment" });
    }
  }
  for (const score of run.runScores ?? []) client.score.create({ ...score, datasetRunId: result.experimentId });
  await client.score.flush();
  return result;
}
