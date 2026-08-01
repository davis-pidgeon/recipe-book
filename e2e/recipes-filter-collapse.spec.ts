import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Password").fill(process.env.APP_PASSWORD!);
  await page.getByRole("button", { name: /enter/i }).click();
  await expect(page).toHaveURL(/\/recipes/);
});

test("filters are collapsed by default on phone and expand via toggle", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recipes");

  const toggle = page.getByRole("button", { name: "Filters" });
  const tagButton = page.getByRole("button", { name: "Italian" });

  await expect(toggle).toBeVisible();
  await expect(tagButton).toBeHidden();

  await toggle.click();
  await expect(tagButton).toBeVisible();
});

test("filters are always expanded on desktop with no toggle", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/recipes");

  const toggle = page.getByRole("button", { name: "Filters" });
  const tagButton = page.getByRole("button", { name: "Italian" });

  await expect(tagButton).toBeVisible();
  await expect(toggle).toBeHidden();
});
