/** Usage: pnpm judge:sync [--live on|off] */
import { isRecordingOn } from "@/lib/observability/is-recording-on";
import { langfuseJudgeApi, syncJudge } from "./judge-sync";
import { loadLocalEnv, withLangfuse } from "./langfuse-run";

async function main() {
  loadLocalEnv();
  const args = process.argv.slice(2);
  const live = args.length === 0 ? "keep" : args[0] === "--live" && args.length === 2 ? { on: true, off: false }[args[1]] : undefined;
  if (live === undefined) throw new Error("Usage: pnpm judge:sync [--live on|off]");
  if (!isRecordingOn()) throw new Error("Set the three LANGFUSE_* variables in .env.local first (see .env.example).");

  const result = await withLangfuse((client) => syncJudge(langfuseJudgeApi(client), { live }));
  for (const key of ["created", "updated", "unchanged"] as const) {
    if (result[key].length) console.log(`${key}: ${result[key].join(", ")}`);
  }
  console.log(`Live grading is ${result.live ? "ON" : "off"}.`);
  if (result.judgeChanged) {
    console.log(`The judge is new or changed, so live grading stays off until it passes: run pnpm eval:judge${result.wasLive || live === true ? ", then pnpm judge:sync --live on" : ""}.`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : "Unknown error");
  process.exitCode = 1;
});
