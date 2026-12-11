import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // DuckDB ships a native binary: load it from node_modules at runtime instead of bundling it.
  serverExternalPackages: ["@duckdb/node-api"],
  // Files read at runtime that the tracer cannot see: the Parquet snapshot, and
  // libduckdb.so, which DuckDB's native binding loads from beside itself on Linux.
  outputFileTracingIncludes: {
    "/api/*": [
      "./data/orders.parquet",
      "./node_modules/.pnpm/@duckdb+node-bindings-linux-x64@*/node_modules/@duckdb/node-bindings-linux-x64/*",
    ],
  },
};

export default nextConfig;
