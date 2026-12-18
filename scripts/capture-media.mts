/**
 * Records docs/demo.gif and docs/screenshot.png from a running app.
 * Usage: a production build (pnpm build && pnpm start), so no dev badges show,
 * then: pnpm exec tsx scripts/capture-media.mts [baseUrl]   (needs ffmpeg)
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3000";
const frames = mkdtempSync(join(tmpdir(), "datachat-frames-"));
const FPS = 8;

const DASHBOARD = "build me a comprehensive dashboard to show the sales performance of different product categories in different states over time.";

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const stop = (p: typeof page) => p.getByRole("button", { name: "Stop response" });
const charts = (p: typeof page) => p.locator("main .recharts-wrapper");

// A burst of screenshots stands in for video, so no extra Playwright download is needed.
let n = 0;
const snap = () => page.screenshot({ path: join(frames, `f${String(n++).padStart(4, "0")}.png`) });
const record = async (ms: number, everyMs = 1000 / FPS) => {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    const t = Date.now();
    await snap();
    await page.waitForTimeout(Math.max(0, everyMs - (Date.now() - t)));
  }
};

// Demo: type the dashboard question, then watch it build. The wait for queries
// is a time-lapse (one frame a second), so the GIF stays short.
await page.goto(base);
const box = page.getByRole("textbox", { name: "Message" });
await box.waitFor();
await record(800);
await box.click();
for (const word of DASHBOARD.split(/(?<= )/)) {
  await box.pressSequentially(word, { delay: 8 });
  await snap();
}
await record(600);
await page.keyboard.press("Enter");
await page.mouse.move(40, 400); // park the pointer on the sidebar, away from chart tooltips
await stop(page).waitFor();
while ((await charts(page).count()) === 0 && (await stop(page).isVisible())) await record(1000, 1000);
while (await stop(page).isVisible()) await record(1500, 500);
await page.waitForTimeout(1500); // let the charts finish drawing
await record(3500);
// Scroll through the finished dashboard.
const scroller = page.locator("main .overflow-y-auto").first();
for (let i = 0; i < 12; i++) {
  await scroller.evaluate((el) => el.scrollBy({ top: 180 }));
  await record(250);
}
await record(2500);

execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(frames, "f%04d.png"),
  "-vf", "scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer",
  "docs/demo.gif"]);

// Screenshot: a two-part question, so the inspect panel shows two queries.
const shot = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await shot.goto(base);
await shot.getByRole("textbox", { name: "Message" }).fill("Chart average review score for on-time vs late deliveries, then show which states get the most late deliveries.");
await shot.keyboard.press("Enter");
await stop(shot).waitFor();
await stop(shot).waitFor({ state: "hidden", timeout: 120_000 });
await shot.waitForTimeout(2500); // let the charts finish drawing
await shot.screenshot({ path: "docs/screenshot.png" });
await browser.close();
console.log("wrote docs/demo.gif and docs/screenshot.png");
