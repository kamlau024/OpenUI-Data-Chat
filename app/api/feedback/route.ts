import { after } from "next/server";
import { z } from "zod";
import { clientIp } from "@/lib/http";
import { flushLangfuse, getLangfuse, recordingEnvironment } from "@/lib/observability/langfuse";
import { checkRateLimit, getLimiters } from "@/lib/rate-limit";

const MAX_BODY_CHARS = 1000;
/** The ID is random and only the visitor who got the answer has it. */
const bodySchema = z.object({
  traceId: z.string().regex(/^[0-9a-f]{32}$/),
  value: z.enum(["up", "down"]).nullable(),
  /** Which chart style the visitor saw the answer in, while both styles are on offer. */
  chartStyle: z.enum(["recharts", "openui"]).optional(),
});

function parseBody(raw: string) {
  if (raw.length > MAX_BODY_CHARS) return null;
  try {
    return bodySchema.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}

/** Thumbs up, down, or taken back (null), for one recorded answer. */
export async function POST(req: Request) {
  const rating = parseBody(await req.text());
  if (!rating) return Response.json({ error: "Invalid rating" }, { status: 400 });

  const limit = await checkRateLimit(clientIp(req), getLimiters("feedback"));
  if (!limit.ok) {
    return Response.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } });
  }

  const langfuse = getLangfuse();
  if (langfuse) {
    const { traceId, value, chartStyle } = rating;
    const id = `${traceId}-visitor-rating`; // fixed, so a new rating replaces the old one
    after(async () => {
      try {
        if (value === null) {
          await langfuse.api.scores.delete(id);
        } else {
          langfuse.score.create({
            id,
            traceId,
            name: "visitor_rating",
            value: value === "up" ? 1 : 0,
            dataType: "BOOLEAN",
            environment: recordingEnvironment(),
            ...(chartStyle ? { metadata: { chartStyle } } : {}),
          });
          await flushLangfuse();
        }
      } catch (error) {
        console.error("[feedback] could not save a rating:", error instanceof Error ? error.message : "unknown error");
      }
    });
  }
  return new Response(null, { status: 204 });
}
