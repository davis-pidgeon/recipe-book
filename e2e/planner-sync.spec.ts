import { generateKeyPairSync } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { addWeeks, parseWeekKey, weekKey, weekStartOf } from "@/lib/plan/week";

const prisma = new PrismaClient();

async function cleanupTestArtifacts(opts: {
  recipeTitles?: string[];
  weekKeys?: string[];
}) {
  const { recipeTitles = [], weekKeys = [] } = opts;
  if (weekKeys.length > 0) {
    const weekDates = weekKeys.map((k) => parseWeekKey(k));
    await prisma.groceryItem.deleteMany({ where: { weekStart: { in: weekDates } } });
    await prisma.groceryLineFlag.deleteMany({ where: { weekStart: { in: weekDates } } });
    await prisma.planSlot.deleteMany({ where: { weekStart: { in: weekDates } } });
    await prisma.planWeekSync.deleteMany({ where: { weekStart: { in: weekDates } } });
  }
  if (recipeTitles.length > 0) {
    await prisma.recipe.deleteMany({ where: { title: { in: recipeTitles } } });
  }
}

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("auto-plan cron endpoint requires CRON_SECRET rather than login cookie", async ({
  request,
}) => {
  const res = await request.get("/api/cron/auto-plan", { maxRedirects: 0 });
  expect(res.status()).toBe(401);
});

test.describe("authenticated planner, settings & window flows", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /^go$/i }).click();
    await expect(page).toHaveURL(/\/recipes/, { timeout: 15000 });
  });

  test("settings exposes Meal Planner & Google Sync and persists auto-draft schedule", async ({
    page,
  }) => {
    await page.goto("/settings");
    await expect(
      page.getByRole("heading", { name: /meal planner & google sync/i }),
    ).toBeVisible();

    await expect(page.getByLabel("Window start day")).toHaveValue("5");
    await expect(page.getByLabel("Window start meal")).toHaveValue("dinner");
    await expect(page.getByLabel("Window end day")).toHaveValue("5");
    await expect(page.getByLabel("Window end meal")).toHaveValue("lunch");

    const timeInput = page.getByLabel(/auto-draft time/i);
    await expect(timeInput).toBeVisible();
    const originalTime = (await timeInput.inputValue()) || "19:00";
    const tempTime = originalTime === "18:30" ? "18:45" : "18:30";
    await timeInput.fill(tempTime);
    await page.getByRole("button", { name: "Save Planner Settings" }).click();
    await expect(
      page.getByText(/planner schedule, window, and google settings saved/i),
    ).toBeVisible();

    await page.reload();
    await expect(page.getByLabel(/auto-draft time/i)).toHaveValue(tempTime);

    // Restore user's original time
    await page.getByLabel(/auto-draft time/i).fill(originalTime);
    await page.getByRole("button", { name: "Save Planner Settings" }).click();
    await expect(
      page.getByText(/planner schedule, window, and google settings saved/i),
    ).toBeVisible();
  });

  test("plan banner auto-drafts open slots while protecting manual slots and displays coach summary", async ({
    page,
  }) => {
    const title = `AutoPlan Quick Skillet ${Date.now()}`;
    const weeksAhead = 740 + (Date.now() % 10000);
    const futureFriday = weekStartOf(addWeeks(weekStartOf(new Date()), weeksAhead));
    const futureWeekKey = weekKey(futureFriday);
    const nextFutureWeekKey = weekKey(addWeeks(futureFriday, 1));

    try {
      await page.goto("/recipes/new");
      await page.getByLabel("Title").fill(title);
      await page.getByLabel("Servings").fill("4");
      await page.getByLabel("Paste ingredients").fill("1 lb chicken breast\n2 cups rice");
      await page.getByRole("button", { name: /split into rows/i }).click();
      await page.getByLabel("Instructions").fill("Cook in a skillet for 15 minutes.");
      await page.getByRole("button", { name: /save recipe/i }).click();
      await expect(page.getByRole("heading", { name: title })).toBeVisible({ timeout: 15000 });

      await page.goto(`/plan?week=${futureWeekKey}`);
      const banner = page.getByTestId("plan-draft-banner");
      await expect(banner).toBeVisible();
      await expect(banner.getByText("Not Drafted Yet")).toBeVisible();

      // Manually set Monday Dinner note first to verify manual slot protection
      const grid = page.locator(`[data-week="${futureWeekKey}"]`);
      await grid.locator('[data-day="3"]').getByText("Dinner", { exact: true }).click();
      const dialog = page.getByRole("dialog", { name: /^Choose /i });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: /just a note instead/i }).click();
      await dialog.getByLabel("Note").fill("Manual Date Night");
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog).not.toBeVisible();
      await expect(grid.locator('[data-day="3"]').getByText("Manual Date Night")).toBeVisible();

      // Run Auto-Draft Week
      await banner.getByRole("button", { name: "Auto-Draft Week" }).click();
      await expect(banner.getByText("Draft Ready")).toBeVisible({ timeout: 15000 });
      await expect(banner.getByText(/Deterministic Fallback|AI Coach/i)).toBeVisible();

      // Reload and confirm manual slot survived intact alongside drafted slots
      await page.reload();
      await expect(banner.getByText("Draft Ready")).toBeVisible();
      await expect(grid.locator('[data-day="3"]').getByText("Manual Date Night")).toBeVisible();

      // Verify Approve & Sync CTA feedback cleanly via mocked Google Sheet sync response
      await page.route("**/api/plan/approve-sync", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            weekStartKey: futureWeekKey,
            syncedDays: 8,
            updatedRows: 0,
            appendedRows: 8,
            pantryUpdatedRows: 0,
          }),
        });
      });
      await banner.getByRole("button", { name: "Approve & Sync to Google Sheet" }).click();
      await expect(
        banner.getByText(/Approved & synced 8 days to Weekly Meal Plan!/i),
      ).toBeVisible();
    } finally {
      await cleanupTestArtifacts({
        recipeTitles: [title],
        weekKeys: [futureWeekKey, nextFutureWeekKey],
      });
    }
  });

  test("grocery aggregates default Fri Dinner -> next Fri Lunch window (includes next Fri Lunch, excludes current Fri Breakfast)", async ({
    page,
  }) => {
    const suffix = Date.now();
    const prevBreakTitle = `PrevFriBreak ${suffix}`;
    const nextLunchTitle = `NextFriLunch ${suffix}`;
    const weeksAhead = 810 + (suffix % 10000);
    const w1 = weekStartOf(addWeeks(weekStartOf(new Date()), weeksAhead));
    const w2 = addWeeks(w1, 1);
    const w1Key = weekKey(w1);
    const w2Key = weekKey(w2);

    try {
      // Create recipe 1 (to place on w1 Fri Breakfast -> should be excluded from w1 grocery)
      await page.goto("/recipes/new");
      await page.getByLabel("Title").fill(prevBreakTitle);
      await page.getByLabel("Paste ingredients").fill(`1 cup quinoa_${suffix}`);
      await page.getByRole("button", { name: /split into rows/i }).click();
      await page.getByLabel("Instructions").fill("Boil quinoa.");
      await page.getByRole("button", { name: /save recipe/i }).click();
      await expect(page.getByRole("heading", { name: prevBreakTitle })).toBeVisible({ timeout: 15000 });

      // Create recipe 2 (to place on w2 Fri Lunch -> should be included in w1 grocery)
      await page.goto("/recipes/new");
      await page.getByLabel("Title").fill(nextLunchTitle);
      await page.getByLabel("Paste ingredients").fill(`1 lb salmon_${suffix}`);
      await page.getByRole("button", { name: /split into rows/i }).click();
      await page.getByLabel("Instructions").fill("Bake salmon.");
      await page.getByRole("button", { name: /save recipe/i }).click();
      await expect(page.getByRole("heading", { name: nextLunchTitle })).toBeVisible({ timeout: 15000 });

      // Put prevBreakTitle on w1 Fri Breakfast
      await page.goto(`/plan?week=${w1Key}`);
      const g1 = page.locator(`[data-week="${w1Key}"]`);
      await g1.locator('[data-day="0"]').getByText("Breakfast", { exact: true }).click();
      const d1 = page.getByRole("dialog", { name: /^Choose /i });
      const bias1 = d1.getByRole("button", { name: /^Showing: /i });
      if (await bias1.count()) await bias1.click();
      await d1.getByLabel("Search recipes").fill(prevBreakTitle);
      await d1.getByRole("button", { name: prevBreakTitle }).click();
      await expect(d1).not.toBeVisible();

      // Put nextLunchTitle on w2 Fri Lunch
      await page.goto(`/plan?week=${w2Key}`);
      const g2 = page.locator(`[data-week="${w2Key}"]`);
      await g2.locator('[data-day="0"]').getByText("Lunch", { exact: true }).click();
      const d2 = page.getByRole("dialog", { name: /^Choose /i });
      const bias2 = d2.getByRole("button", { name: /^Showing: /i });
      if (await bias2.count()) await bias2.click();
      await d2.getByLabel("Search recipes").fill(nextLunchTitle);
      await d2.getByRole("button", { name: nextLunchTitle }).click();
      await expect(d2).not.toBeVisible();

      // Check w1 grocery list
      await page.goto(`/grocery?week=${w1Key}`);
      await expect(page.getByTestId("grocery-window-label")).toContainText(/Shopping window:/i);
      await expect(page.getByTestId("main-list").getByText(`1 lb salmon_${suffix}`)).toBeVisible();
      await expect(page.getByTestId("main-list").getByText(`1 cup quinoa_${suffix}`)).toHaveCount(0);
    } finally {
      await cleanupTestArtifacts({
        recipeTitles: [prevBreakTitle, nextLunchTitle],
        weekKeys: [w1Key, w2Key],
      });
    }
  });

  test("settings allows 1-click upload and removal of Google Service Account .json key", async ({
    page,
  }) => {
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const testEmail = `e2e-upload-${Date.now()}@test.iam.gserviceaccount.com`;
    const jsonPayload = JSON.stringify({
      type: "service_account",
      client_email: testEmail,
      private_key: privateKey,
    });

    // Keep test isolated from Neon dev's live PlannerConfig.encryptedServiceAccountJson
    // so running E2E never overwrites or deletes a human's uploaded Stage key.
    let uploadedEmail: string | null = null;
    await page.route("**/api/settings/planner", async (route) => {
      const response = await route.fetch();
      const data = (await response.json()) as Record<string, unknown>;
      if (route.request().method() === "GET") {
        data.googleStatus = uploadedEmail
          ? { configured: true, clientEmail: uploadedEmail, source: "uploaded" }
          : { configured: false, clientEmail: null, source: "none" };
      }
      await route.fulfill({
        status: response.status(),
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.route("**/api/settings/planner/google-key", async (route) => {
      if (route.request().method() === "POST") {
        const body = JSON.parse(route.request().postData() || "{}") as { rawJson?: string };
        const parsed = JSON.parse(body.rawJson || "{}") as { client_email?: string };
        uploadedEmail = parsed.client_email ?? null;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            googleStatus: { configured: true, clientEmail: uploadedEmail, source: "uploaded" },
          }),
        });
        return;
      }
      if (route.request().method() === "DELETE") {
        uploadedEmail = null;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            googleStatus: { configured: false, clientEmail: null, source: "none" },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto("/settings");
    const fileInput = page.getByLabel("Upload Google Service Account JSON key file");
    await fileInput.setInputFiles({
      name: "service-account.json",
      mimeType: "application/json",
      buffer: Buffer.from(jsonPayload, "utf8"),
    });

    await expect(page.getByText(testEmail)).toBeVisible({ timeout: 15000 });
    await page.reload();
    await expect(page.getByText(testEmail)).toBeVisible({ timeout: 15000 });

    await page.getByRole("button", { name: "Remove uploaded key" }).click();
    await expect(page.getByText(/Uploaded Service Account key removed/i)).toBeVisible();
  });
});
