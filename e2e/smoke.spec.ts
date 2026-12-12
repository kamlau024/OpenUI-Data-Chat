import { expect, test } from "@playwright/test";

test.skip(!process.env.OPENAI_API_KEY, "needs OPENAI_API_KEY (in .env.local) to get real answers");

test("a starter question becomes a chart with its SQL in the inspect panel", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/^OpenUIDataChat/);

  // The dataset label credits its source on Kaggle.
  await expect(page.getByRole("link", { name: /Superstore · 9,994 order lines/ })).toHaveAttribute("href", "https://www.kaggle.com/datasets/vivek468/superstore-dataset-final");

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

  // A follow-up in the same chat resends the first answer's query result and must still work.
  // Wait for the first answer to finish (its action row appears) before asking.
  await expect(page.getByRole("button", { name: "Retry" }).first()).toBeVisible({ timeout: 60_000 });

  // Three suggested follow-ups appear above the input; clicking one asks it.
  const pills = page.getByRole("group", { name: "Suggested follow-up questions" }).getByRole("button");
  await expect(pills).toHaveCount(3, { timeout: 30_000 });
  const suggestion = await pills.first().innerText();
  await pills.first().click();
  await expect(page.locator("main")).toContainText(suggestion);
  await expect(inspect).toContainText("2 of 2", { ignoreCase: true, timeout: 60_000 });
  await expect(page.locator("main")).not.toContainText(/went wrong|Unexpected part|too large/i);
});
