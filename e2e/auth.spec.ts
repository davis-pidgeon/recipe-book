import { expect, test } from "@playwright/test";

test("unauthenticated visit to a protected page redirects to login", async ({ page }) => {
  await page.goto("/recipes");
  await expect(page).toHaveURL(/\/login/);
});

test("clicking Go grants access to recipes without a password", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByLabel("Password")).toHaveCount(0);
  await page.getByRole("button", { name: /^go$/i }).click();
  await expect(page).toHaveURL(/\/recipes/, { timeout: 15000 });
});
