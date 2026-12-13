import { expect, test } from "@playwright/test";

test.skip(!process.env.OPENAI_API_KEY, "needs OPENAI_API_KEY (in .env.local) to get real answers");

test("a starter question becomes a chart with its SQL in the inspect panel", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/^OpenUIDataChat/);

  await expect(page.getByText(/^v1\.0\.0(\.\d+)?$/)).toBeVisible();

  // The dataset label credits its source on Kaggle.
  await expect(page.getByRole("link", { name: /Olist · 99,441 orders/ })).toHaveAttribute("href", "https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce");

  // Empty state: four starter chips, and the dataset described in the side panel.
  for (const label of ["Monthly sales trend", "Top 10 categories", "Do late deliveries hurt reviews?", "How do customers pay?"]) {
    await expect(page.getByRole("button", { name: label })).toBeVisible();
  }
  const inspect = page.locator("aside").filter({ hasText: /The dataset|How this was answered/i });
  await expect(inspect).toContainText("purchased_at");

  await page.getByRole("button", { name: "Top 10 categories" }).click();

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

  // Up walks back through earlier prompts, Down returns to the unsent draft.
  const input = page.getByRole("textbox", { name: "Message" });
  const starter = "What are the top 10 product categories by sales?";
  await input.fill("my draft");
  await input.press("ArrowUp");
  await expect(input).toHaveValue(suggestion);
  await input.press("ArrowUp");
  await expect(input).toHaveValue(starter);
  await input.press("ArrowDown");
  await input.press("ArrowDown");
  await expect(input).toHaveValue("my draft");

  // The history also works on the start screen, after a reload.
  await page.reload();
  await page.getByRole("button", { name: "New chat" }).first().click();
  await expect(page.getByRole("button", { name: "Top 10 categories" })).toBeVisible();
  await input.press("ArrowUp");
  await input.press("ArrowUp");
  await expect(input).toHaveValue(starter);
});
