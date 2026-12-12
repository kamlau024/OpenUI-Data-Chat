import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/data", () => ({
  getDataSource: () => ({
    runReadOnlyQuery: async () => {
      throw new Error("IO Error: /var/task/data/olist/orders.parquet not found");
    },
  }),
}));

describe("GET /api/health", () => {
  it("hides internal error details from the response", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("@/app/api/health/route");
    const res = await GET();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ ok: false, error: "database unavailable" });
    expect(spy).toHaveBeenCalled();
  });
});
