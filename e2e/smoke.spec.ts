import { expect, test } from "@playwright/test";

test.skip(!process.env.OPENAI_API_KEY, "needs OPENAI_API_KEY (in .env.local) to get real answers");

test("a starter question becomes a chart with its SQL in the inspect panel", async ({ page }) => {
  await page.goto("/");

  // Empty state: four starter chips, and the dataset described in the side panel.
  for (const label of ["Profit by region", "Top 10 products by sales", "Monthly sales in 2017", "Do discounts hurt profit?"]) {
    await expect(page.getByRole("button", { name: label })).toBeVisible();
  }
  const inspect = page.locator("aside").filter({ hasText: /The dataset|How this was answered/i });
  await expect(inspect).toContainText("order_date");

  await page.getByRole("button", { name: "Profit by region" }).click();

  // An OpenUI chart (or a table) renders in the conversation within 60s.
  await expect(page.locator('main [class*="openui-"][class*="chart"], main table').first()).toBeVisible({ timeout: 60_000 });
  // The panel shows the query behind it.
  await expect(inspect).toContainText(/GROUP BY/i, { timeout: 60_000 });
});
