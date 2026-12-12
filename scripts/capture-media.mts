/**
 * Records docs/demo.gif and docs/screenshot.png from a running app.
 * Usage: pnpm dev, then: pnpm exec tsx scripts/capture-media.mts [baseUrl]   (needs ffmpeg)
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3000";
const frames = mkdtempSync(join(tmpdir(), "datachat-frames-"));
const FPS = 8;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const chart = page.locator('main [class*="openui-"][class*="chart"]').last();

// A burst of screenshots stands in for video, so no extra Playwright download is needed.
let n = 0;
const snap = () => page.screenshot({ path: join(frames, `f${String(n++).padStart(4, "0")}.png`) });
const record = async (ms: number) => {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    const t = Date.now();
    await snap();
    await page.waitForTimeout(Math.max(0, 1000 / FPS - (Date.now() - t)));
  }
};

await page.goto(base);
await page.getByRole("button", { name: "Monthly sales trend" }).waitFor();
await record(1200);
const clicked = page.getByRole("button", { name: "Monthly sales trend" }).click();
await record(400);
await clicked;
while (!(await chart.isVisible())) await record(300);
await record(3000);

execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(frames, "f%04d.png"),
  "-vf", "scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer",
  "docs/demo.gif"]);

// Screenshot: a two-part question, so the inspect panel shows two queries.
const shot = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await shot.goto(base);
await shot.getByRole("textbox", { name: "Message" }).fill("Chart average review score for on-time vs late deliveries, then show which states get the most late deliveries.");
await shot.keyboard.press("Enter");
await shot.locator('main [class*="openui-"][class*="chart"]').first().waitFor({ timeout: 60_000 });
await shot.waitForTimeout(3000);
await shot.screenshot({ path: "docs/screenshot.png" });
await browser.close();
console.log("wrote docs/demo.gif and docs/screenshot.png");
