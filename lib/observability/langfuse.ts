import { LangfuseClient } from "@langfuse/client";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { setLangfuseTracerProvider } from "@langfuse/tracing";
import { context, type Tracer } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { BasicTracerProvider, type ReadableSpan } from "@opentelemetry/sdk-trace-base";

/**
 * The AI SDK copies a failed call's message and stack into its entries, and a
 * provider's message can quote the visitor. Keep only that it failed.
 */
class QuietSpanProcessor extends LangfuseSpanProcessor {
  onEnd(span: ReadableSpan): void {
    span.events.length = 0;
    delete span.status.message;
    super.onEnd(span);
  }
}

type Recorder = { client: LangfuseClient; processor: LangfuseSpanProcessor; tracer: Tracer };

const settings = () => ({
  publicKey: process.env.LANGFUSE_PUBLIC_KEY,
  secretKey: process.env.LANGFUSE_SECRET_KEY,
  baseUrl: process.env.LANGFUSE_BASE_URL,
});

/** Recording is optional: without all three variables nothing is sent anywhere. */
export function isRecordingOn(): boolean {
  return Object.values(settings()).every(Boolean);
}

/** "production", "preview" or "development". The AI judge only looks at production. */
export function recordingEnvironment(): string {
  return process.env.VERCEL_ENV || "development";
}

let recorder: Recorder | null = null;

/**
 * Starts Langfuse once, on its own tracer provider. It is never registered as
 * the global one: Next.js would then add an entry for every request, with
 * addresses in it.
 */
export function getRecorder(): Recorder | null {
  if (!isRecordingOn()) return null;
  if (!recorder) {
    const processor = new QuietSpanProcessor({
      ...settings(),
      environment: recordingEnvironment(),
      release: process.env.VERCEL_GIT_COMMIT_SHA,
      mediaUploadEnabled: false, // answers are text; never fetch or upload anything a visitor pasted
    });
    const provider = new BasicTracerProvider({ spanProcessors: [processor] });
    setLangfuseTracerProvider(provider);
    // Lets the AI SDK's entries find their parent across awaits. Does nothing if one is already set.
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    recorder = { client: new LangfuseClient(settings()), processor, tracer: provider.getTracer("ai") };
  }
  return recorder;
}

export function getLangfuse(): LangfuseClient | null {
  return getRecorder()?.client ?? null;
}

/** Sends whatever is waiting. Never rejects: a Langfuse problem must not reach a visitor. */
export async function flushLangfuse(): Promise<void> {
  if (!recorder) return;
  const results = await Promise.allSettled([recorder.processor.forceFlush(), recorder.client.score.flush()]);
  if (results.some((r) => r.status === "rejected")) console.error("[langfuse] could not send records");
}
