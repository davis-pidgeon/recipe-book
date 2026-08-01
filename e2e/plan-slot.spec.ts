import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Password").fill(process.env.APP_PASSWORD!);
  await page.getByRole("button", { name: /enter/i }).click();
  await expect(page).toHaveURL(/\/recipes/);
});

test("pick a recipe for a dinner slot, it persists, then can be cleared", async ({ page }) => {
  const title = `Slot test dinner ${Date.now()}`;

  await page.goto("/recipes/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Servings").fill("2");
  await page.getByLabel("Paste ingredients").fill("1 cup rice");
  await page.getByRole("button", { name: /split into rows/i }).click();
  await page.getByLabel("Instructions").fill("Cook the rice.");
  await page.getByRole("button", { name: /save recipe/i }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  await page.goto("/plan");
  const dinnerSlot = page.getByText("Dinner", { exact: true }).first();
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
  await expect(page.getByText(title)).toBeVisible();

  await page.reload();
  await expect(page.getByText(title)).toBeVisible();

  // Reopen the now-filled slot: tapping it opens the read-only CookSheet.
  // Click "Edit" to reach the editor, then clear via the note editor's Clear button.
  await page.getByText(title).click();
  const cookDialog = page.getByRole("dialog", { name: "Cooking view" });
  await expect(cookDialog).toBeVisible();
  await cookDialog.getByRole("button", { name: "Edit" }).click();
  const editDialog = page.getByRole("dialog", { name: /^Choose /i });
  await expect(editDialog).toBeVisible();
  await editDialog.getByRole("button", { name: /just a note instead/i }).click();
  await editDialog.getByRole("button", { name: "Clear" }).click();
  await expect(editDialog).not.toBeVisible();
  await expect(page.getByText(title)).not.toBeVisible();
});

test("add a note to a slot instead of a recipe", async ({ page }) => {
  await page.goto("/plan");
  const dinnerSlot = page.getByText("Dinner", { exact: true }).nth(1);
  await dinnerSlot.click();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.getByRole("button", { name: /just a note instead/i }).click();
  await page.getByLabel("Note").fill("Leftovers");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByText("Leftovers")).toBeVisible();

  // Clean up so repeated runs don't leave stale data for other slots/tests.
  await page.getByText("Leftovers").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: /just a note instead/i }).click();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByText("Leftovers")).not.toBeVisible();
});

test("scaled slot round-trips: badge shows after picking, picker re-opens with scale selected", async ({
  page,
}) => {
  const title = `Slot test scaled ${Date.now()}`;

  await page.goto("/recipes/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Servings").fill("2");
  await page.getByLabel("Paste ingredients").fill("1 cup rice");
  await page.getByRole("button", { name: /split into rows/i }).click();
  await page.getByLabel("Instructions").fill("Cook the rice.");
  await page.getByRole("button", { name: /save recipe/i }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  await page.goto("/plan");
  const dinnerSlot = page.getByText("Dinner", { exact: true }).nth(2);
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
  const slotButton = page.getByRole("button", { name: new RegExp(title) });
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
  await expect(page.getByText(title)).not.toBeVisible();
});

test("switching slots without closing sheet remounts with fresh state (no stale draft notes)", async ({
  page,
}) => {
  await page.goto("/plan");

  // Open a slot and switch to note mode
  const mondayDinner = page.getByText("Dinner", { exact: true }).first();
  await mondayDinner.click();
  await expect(page.getByRole("dialog")).toBeVisible();

  // Switch to note mode and type a draft note WITHOUT saving
  await page.getByRole("button", { name: /just a note instead/i }).click();
  const noteInput = page.getByLabel("Note");
  await noteInput.fill("DRAFT_A");

  // Now switch to a DIFFERENT slot WITHOUT closing the sheet
  // Find Tuesday's dinner (second day's dinner)
  const tuesdayDinner = page.getByText("Dinner", { exact: true }).nth(1);
  await tuesdayDinner.click();

  // The sheet should remount with fresh state
  // Either the note input should be empty (Tuesday has no saved note)
  // or the sheet should have switched back to recipe-picker mode
  const noteInputAfterSwitch = page.getByLabel("Note");
  const noteVisibility = await noteInputAfterSwitch.isVisible();

  if (noteVisibility) {
    // If note input is visible, assert it's empty (Tuesday's fresh state)
    const noteValue = await noteInputAfterSwitch.inputValue();
    expect(noteValue).not.toContain("DRAFT_A");
  }
  // If note input is not visible, the sheet switched to recipe-picker mode (also valid)
});
