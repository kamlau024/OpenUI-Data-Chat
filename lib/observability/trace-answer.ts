import { startObservation } from "@langfuse/tracing";
import { context, ROOT_CONTEXT, trace } from "@opentelemetry/api";
import type { TelemetrySettings } from "ai";
import type { RunQueryOutput } from "@/lib/ai/run-query-tool";
import { getRecorder, recordingEnvironment } from "./langfuse";
import { buildRecord, type Outcome } from "./record";
import { autoScores } from "./scores";

export const TRACE_HEADER = "x-trace-id";
export const ANSWER_ENTRY = "chat-answer";

export type AnswerTrace = {
  traceId: string;
  /** For `experimental_telemetry`: model, tokens and timings, never conversation text. */
  telemetry: TelemetrySettings;
  /** Runs `fn` so the AI SDK's entries land under this answer. */
  run<T>(fn: () => T): T;
  /** Records and scores the answer. Only the first call counts. */
  finish(a: { answer: string; outputs: RunQueryOutput[]; outcome: Outcome; cutOff?: boolean; redo?: string[] }): void;
};

const logFailure = (what: string, error: unknown) =>
  console.error(`[langfuse] ${what}`, error instanceof Error ? error.message : error);

/** Starts recording one answer, or returns null when recording is off or can't start. */
export function startAnswerTrace(questions: string[]): AnswerTrace | null {
  try {
    const recorder = getRecorder();
    if (!recorder) return null;
    const entry = context.with(ROOT_CONTEXT, () => startObservation(ANSWER_ENTRY));
    const inside = trace.setSpan(ROOT_CONTEXT, entry.otelSpan);
    let done = false;

    return {
      traceId: entry.traceId,
      telemetry: { isEnabled: true, recordInputs: false, recordOutputs: false, tracer: recorder.tracer },
      run: (fn) => context.with(inside, fn),
      finish({ answer, outputs, outcome, cutOff, redo }) {
        if (done) return;
        done = true;
        try {
          const record = buildRecord({ questions, answer, outputs, outcome, cutOff, redo });
          entry.update(record);
          for (const score of autoScores(record, answer)) {
            recorder.client.score.create({
              ...score,
              traceId: entry.traceId,
              dataType: "BOOLEAN",
              environment: recordingEnvironment(),
            });
          }
        } catch (error) {
          logFailure("could not record an answer", error);
        } finally {
          entry.end();
        }
      },
    };
  } catch (error) {
    logFailure("could not start recording", error);
    return null;
  }
}
