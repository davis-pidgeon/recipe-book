import { expect, test } from "@playwright/test";

test("unauthenticated PWA icons, manifest, sw.js, and offline page return 200 without login redirect", async ({
  request,
}) => {
  const paths = [
    "/apple-icon.png",
    "/icon.png",
    "/icon-192.png",
    "/icon-512.png",
    "/manifest.webmanifest",
    "/sw.js",
    "/offline",
  ];

  for (const p of paths) {
    const res = await request.get(p, { maxRedirects: 0 });
    expect(res.status(), `Expected 200 for ${p}`).toBe(200);
  }

  const manifestRes = await request.get("/manifest.webmanifest");
  const manifest = await manifestRes.json();
  expect(manifest.name).toBe("Recipe Book");
  expect(manifest.short_name).toBe("Recipe Book");
  expect(manifest.display).toBe("standalone");
});

test("cron reminders endpoint requires CRON_SECRET rather than login cookie", async ({
  request,
}) => {
  const res = await request.get("/api/cron/reminders", { maxRedirects: 0 });
  expect(res.status()).toBe(401);
});

test("authenticated app exposes Recipe Book Apple metadata and App & Notifications modal", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Password").fill(process.env.APP_PASSWORD!);
  await page.getByRole("button", { name: /enter/i }).click();
  await expect(page).toHaveURL(/\/recipes/);

  const appleTitle = await page
    .locator('meta[name="apple-mobile-web-app-title"]')
    .getAttribute("content");
  expect(appleTitle).toBe("Recipe Book");

  const viewportContent = await page
    .locator('meta[name="viewport"]')
    .getAttribute("content");
  expect(viewportContent).toContain("viewport-fit=cover");

  await page.getByRole("button", { name: /app & alerts/i }).click();
  await expect(
    page.getByRole("dialog", { name: /app & notifications/i }),
  ).toBeVisible();
  await page
    .getByRole("dialog", { name: /app & notifications/i })
    .getByRole("button", { name: /close/i })
    .click();
  await expect(
    page.getByRole("dialog", { name: /app & notifications/i }),
  ).toBeHidden();
});
