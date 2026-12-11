/** The visitor's IP: on Vercel the first x-forwarded-for entry (Vercel overwrites the header). */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
