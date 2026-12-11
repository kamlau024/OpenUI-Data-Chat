import { connection } from "next/server";
import { getDataSource } from "@/lib/data";

/** The dataset's tables and columns, for the inspect panel's empty state. */
export async function GET() {
  await connection();
  try {
    return Response.json(await getDataSource().getSchema());
  } catch (err) {
    console.error("[schema] failed", err);
    return Response.json({ error: "database unavailable" }, { status: 500 });
  }
}
