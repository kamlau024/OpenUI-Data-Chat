import { connection } from "next/server";
import { config } from "@/lib/config";
import { getDataSource } from "@/lib/data";

/** Liveness check that proves the database loads and answers in this environment. */
export async function GET() {
  // Opt out of build-time prerendering: this must run on every request.
  await connection();
  try {
    const r = await getDataSource().runReadOnlyQuery("SELECT COUNT(*) AS rows FROM orders", {
      maxRows: 1,
      timeoutMs: config.QUERY_TIMEOUT_MS,
    });
    return Response.json({ ok: true, rows: r.rows[0].rows, durationMs: r.durationMs });
  } catch (err) {
    // Details stay in the server logs; the public response says only what failed.
    console.error("[health] database check failed", err);
    return Response.json({ ok: false, error: "database unavailable" }, { status: 500 });
  }
}
