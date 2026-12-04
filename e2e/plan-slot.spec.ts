import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { weekStartOf, weekKey, addWeeks, parseWeekKey } from "@/lib/plan/week";

const prisma = new PrismaClient();

function isolatedFutureWeek(baseWeeks: number, salt: number): string {
  const weeksAhead = baseWeeks + (salt % 150);
  return weekKey(weekStartOf(addWeeks(weekStartOf(new Date()), weeksAhead)));
}

async function cleanupTestWeek(weekKeyStr: string, recipeTitles: string[] = []) {
  const weekDate = parseWeekKey(weekKeyStr);
  await prisma.groceryItem.deleteMany({ where: { weekStart: weekDate } });
  await prisma.groceryLineFlag.deleteMany({ where: { weekStart: weekDate } });
  await prisma.planSlot.deleteMany({ where: { weekStart: weekDate } });
  await prisma.planWeekSync.deleteMany({ where: { weekStart: weekDate } });
  if (recipeTitles.length > 0) {
    await prisma.recipe.deleteMany({ where: { title: { in: recipeTitles } } });
  }
}

test.afterAll(async () => {
  await prisma.$disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /^go$/i }).click();
  await expect(page).toHaveURL(/\/recipes/);
});

test("pick a recipe for a dinner slot, it persists, then can be cleared", async ({ page }) => {
  const suffix = Date.now();
  const title = `Slot test dinner ${suffix}`;
  const futureWeekKey = isolatedFutureWeek(1400, suffix);

  try {
    await page.goto("/recipes/new");
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Servings").fill("2");
    await page.getByLabel("Paste ingredients").fill("1 cup rice");
    await page.getByRole("button", { name: /split into rows/i }).click();
    await page.getByLabel("Instructions").fill("Cook the rice.");
    await page.getByRole("button", { name: /save recipe/i }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();

    await page.goto(`/plan?week=${futureWeekKey}`);
    const grid = page.locator(`[data-week="${futureWeekKey}"]`);
    const dinnerSlot = grid.getByText("Dinner", { exact: true }).first();
    await dinnerSlot.click();
    const pickerDialog = page.getByRole("dialog");
    await expect(pickerDialog).toBeVisible();

    // The picker defaults to biasing toward the day's meal tag (e.g. "Weekend
    // dinner"), which can hide a brand-new, untagged recipe if other recipes
    // in this dev DB already carry that tag. Turn the bias off so the search
    // below is over the full recipe list, independent of tag data.
    const biasButton = pickerDialog.getByRole("button", { name: /^Showing: /i });
    if (await biasButton.count()) {
      await biasButton.click();
    }

    await pickerDialog.getByLabel("Search recipes").fill(title);
    await pickerDialog.getByRole("button", { name: title }).click();
    await expect(pickerDialog).not.toBeVisible();
    await expect(grid.getByText(title)).toBeVisible();

    await page.reload();
    await expect(grid.getByText(title)).toBeVisible();

    // Reopen the now-filled slot: tapping it opens the read-only CookSheet.
    // Click "Edit" to reach the editor, then clear via the note editor's Clear button.
    await grid.getByText(title).click();
    const cookDialog = page.getByRole("dialog", { name: "Cooking view" });
    await expect(cookDialog).toBeVisible();
    await cookDialog.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: /^Choose /i });
    await expect(editDialog).toBeVisible();
    await editDialog.getByRole("button", { name: /just a note instead/i }).click();
    await editDialog.getByRole("button", { name: "Clear" }).click();
    await expect(editDialog).not.toBeVisible();
    await expect(grid.getByText(title)).not.toBeVisible();
  } finally {
    await cleanupTestWeek(futureWeekKey, [title]);
  }
});

test("add a note to a slot instead of a recipe", async ({ page }) => {
  const futureWeekKey = isolatedFutureWeek(1600, Date.now());

  try {
    await page.goto(`/plan?week=${futureWeekKey}`);
    const grid = page.locator(`[data-week="${futureWeekKey}"]`);
    const dinnerSlot = grid.getByText("Dinner", { exact: true }).nth(1);
    await dinnerSlot.click();
    await expect(page.getByRole("dialog")).toBeVisible();

    await page.getByRole("button", { name: /just a note instead/i }).click();
    await page.getByLabel("Note").fill("Leftovers");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByRole("dialog")).not.toBeVisible();
    await expect(grid.getByText("Leftovers")).toBeVisible();

    // Clean up so repeated runs don't leave stale data for other slots/tests.
    await grid.getByText("Leftovers").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: /just a note instead/i }).click();
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await expect(grid.getByText("Leftovers")).not.toBeVisible();
  } finally {
    await cleanupTestWeek(futureWeekKey);
  }
});

test("scaled slot round-trips: badge shows after picking, picker re-opens with scale selected", async ({
  page,
}) => {
  const suffix = Date.now();
  const title = `Slot test scaled ${suffix}`;
  const futureWeekKey = isolatedFutureWeek(1800, suffix);

  try {
    await page.goto("/recipes/new");
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Servings").fill("2");
    await page.getByLabel("Paste ingredients").fill("1 cup rice");
    await page.getByRole("button", { name: /split into rows/i }).click();
    await page.getByLabel("Instructions").fill("Cook the rice.");
    await page.getByRole("button", { name: /save recipe/i }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();

    await page.goto(`/plan?week=${futureWeekKey}`);
    const grid = page.locator(`[data-week="${futureWeekKey}"]`);
    const dinnerSlot = grid.getByText("Dinner", { exact: true }).nth(2);
    await dinnerSlot.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    // The picker defaults to biasing toward the day's meal tag, which can hide
    // a brand-new, untagged recipe if other recipes in this dev DB already
    // carry that tag. Turn the bias off so the search below is over the full
    // recipe list, independent of tag data.
    const biasButton = dialog.getByRole("button", { name: /^Showing: /i });
    if (await biasButton.count()) {
      await biasButton.click();
    }

    await dialog.getByLabel("Search recipes").fill(title);
    await dialog.getByRole("button", { name: "2x", exact: true }).click();
    await dialog.getByRole("button", { name: title }).click();
    await expect(dialog).not.toBeVisible();

    // The slot shows the recipe with a "2x" scale badge next to it. Scope to
    // the slot's own button so we don't also match the picker's scale control.
    const slotButton = grid.getByRole("button", { name: new RegExp(title) });
    await expect(slotButton).toBeVisible();
    await expect(slotButton.getByText("2x", { exact: true })).toBeVisible();

    // Reopening the slot shows the read-only CookSheet, not the picker
    // directly. Click "Edit" to reach the editor.
    await slotButton.click();
    const cookDialog = page.getByRole("dialog", { name: "Cooking view" });
    await expect(cookDialog).toBeVisible();
    await cookDialog.getByRole("button", { name: "Edit" }).click();

    // The CookSheet closes and only the editor dialog remains, so `dialog`
    // now resolves to the editor with 2x selected, not a silent 1x.
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "2x", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(dialog.getByRole("button", { name: "1x", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    // Clean up so repeated runs don't leave stale data for other slots/tests.
    await dialog.getByRole("button", { name: /just a note instead/i }).click();
    await dialog.getByRole("button", { name: "Clear" }).click();
    await expect(dialog).not.toBeVisible();
    await expect(grid.getByText(title)).not.toBeVisible();
  } finally {
    await cleanupTestWeek(futureWeekKey, [title]);
  }
});

test("dismissing modal and opening a different slot remounts with fresh state (no stale draft notes)", async ({
  page,
}) => {
  const futureWeekKey = isolatedFutureWeek(2000, Date.now());

  try {
    await page.goto(`/plan?week=${futureWeekKey}`);
    const grid = page.locator(`[data-week="${futureWeekKey}"]`);

    // Open a slot and switch to note mode
    const mondayDinner = grid.getByText("Dinner", { exact: true }).first();
    await mondayDinner.click();
    const dialog = page.getByRole("dialog", { name: /^Choose /i });
    await expect(dialog).toBeVisible();

    // Switch to note mode and type a draft note WITHOUT saving
    await dialog.getByRole("button", { name: /just a note instead/i }).click();
    const noteInput = dialog.getByLabel("Note");
    await noteInput.fill("DRAFT_A");

    // Dismiss the floating modal backdrop before opening a different slot
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).not.toBeVisible();

    // Open Tuesday's dinner (second day's dinner)
    const tuesdayDinner = grid.getByText("Dinner", { exact: true }).nth(1);
    await tuesdayDinner.click();
    await expect(dialog).toBeVisible();

    // The sheet should remount in recipe-picker mode with fresh note state
    await dialog.getByRole("button", { name: /just a note instead/i }).click();
    const noteValue = await dialog.getByLabel("Note").inputValue();
    expect(noteValue).not.toContain("DRAFT_A");

    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).not.toBeVisible();
  } finally {
    await cleanupTestWeek(futureWeekKey);
  }
});

test("mobile 390x844 viewport: recipe picker floats inside current viewport without scrolling to page bottom", async ({
  page,
}) => {
  const suffix = Date.now();
  const title = `Mobile floating picker ${suffix}`;
  const futureWeekKey = isolatedFutureWeek(2200, suffix);

  try {
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto("/recipes/new");
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Servings").fill("2");
    await page.getByLabel("Paste ingredients").fill("1 cup rice");
    await page.getByRole("button", { name: /split into rows/i }).click();
    await page.getByLabel("Instructions").fill("Cook the rice.");
    await page.getByRole("button", { name: /save recipe/i }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();

    await page.goto(`/plan?week=${futureWeekKey}`);
    const grid = page.locator(`[data-week="${futureWeekKey}"]`);
    await expect(grid.getByText("Fri", { exact: true }).first()).toBeVisible();

    const docScrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(docScrollHeight).toBeGreaterThan(844);

    const friSlot = grid.locator('[data-day="0"]').getByText("Dinner", { exact: true });
    await friSlot.click();

    const dialog = page.getByRole("dialog", { name: /^Choose /i });
    await expect(dialog).toBeVisible();

    const scrollYAfterOpen = await page.evaluate(() => window.scrollY);
    expect(scrollYAfterOpen).toBeLessThan(50);

    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);

    const searchInput = dialog.getByLabel("Search recipes");
    const searchBox = await searchInput.boundingBox();
    expect(searchBox).not.toBeNull();
    const topElAtSearch = await page.evaluate(
      ({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return el ? el.id || el.tagName : null;
      },
      { x: searchBox!.x + searchBox!.width / 2, y: searchBox!.y + searchBox!.height / 2 },
    );
    expect(topElAtSearch).toBe("recipe-search");

    const searchFontSize = await searchInput.evaluate(
      (el) => parseFloat(getComputedStyle(el).fontSize),
    );
    expect(searchFontSize).toBeGreaterThanOrEqual(16);

    // Tap dimmed backdrop outside the centered card to close
    await page.mouse.click(5, 5);
    await expect(dialog).not.toBeVisible();

    // Scroll to Monday Lunch (Davis) and verify the picker floats within the scrolled viewport
    const monLunchDavis = grid
      .locator('[data-day="3"]')
      .getByText("Lunch (Davis)", { exact: true });
    await monLunchDavis.scrollIntoViewIfNeeded();
    await monLunchDavis.click();
    await expect(dialog).toBeVisible();

    const monDialogBox = await dialog.boundingBox();
    expect(monDialogBox).not.toBeNull();
    expect(monDialogBox!.y).toBeGreaterThanOrEqual(0);
    expect(monDialogBox!.y + monDialogBox!.height).toBeLessThanOrEqual(844);

    const biasButton = dialog.getByRole("button", { name: /^Showing: /i });
    if (await biasButton.count()) {
      await biasButton.click();
    }
    await searchInput.fill(title);
    await dialog.getByRole("button", { name: title }).click();
    await expect(dialog).not.toBeVisible();
    await expect(grid.locator('[data-day="3"]').getByText(title)).toBeVisible();

    // Clean up via CookSheet -> Edit -> Clear
    await grid.locator('[data-day="3"]').getByText(title).click();
    const cookDialog = page.getByRole("dialog", { name: "Cooking view" });
    await expect(cookDialog).toBeVisible();
    await cookDialog.getByRole("button", { name: "Edit" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /just a note instead/i }).click();
    await dialog.getByRole("button", { name: "Clear" }).click();
    await expect(dialog).not.toBeVisible();
    await expect(grid.locator('[data-day="3"]').getByText(title)).not.toBeVisible();
  } finally {
    await cleanupTestWeek(futureWeekKey, [title]);
  }
});
