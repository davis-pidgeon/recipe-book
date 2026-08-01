# Recipe Book Tweaks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship five UX tweaks to the live Recipe Book — Friday week start, tap-to-cook modal, iPhone app icon, phone-collapsible filters, grocery section reorder — plus a tab-bar safe-area fix.

**Architecture:** All changes are app-layer (no schema/migration). Task 1 changes the shared week-math module that both `/plan` and `/grocery` consume. Task 4 adds a read-only cooking modal fed by a new server action. The rest are localized component edits and Next.js metadata files.

**Tech Stack:** Next.js 16.2.10 (App Router), React client components, Prisma/Neon, Vitest (unit), Playwright (e2e), Tailwind. macOS `sips` for image resizing.

## Global Constraints

- **Next.js 16.2.10** — this repo's Next has breaking changes vs. training data (`AGENTS.md`). `themeColor` must live in a `viewport` export, NOT `metadata` (verified in `node_modules/next/dist/docs/`). `apple-icon.png`/`icon.png` in `app/` auto-emit the correct `<link>` tags. Icons' `params` is a Promise in v16.
- **`"use server"` files:** every export must be `async` (a sync export trips a build error — see the note in `lib/plan/actions.ts`).
- **Palette:** Canyon `#DF6D41`, Buttercream `#F7D89A`, Morning Sky `#8DA6CC`, Olive Grove `#AAA648`, cream bg `#FDF6E7`, ink `#2F2A24`.
- **No data migration.** Friday-start orphans old Monday-keyed rows on purpose — do NOT write a migration.
- **iOS tap targets ≥ 44pt.** Modal body text ≥ 17px.
- **Commit after every task.** Run `npm test` (Vitest) and `npm run lint` before each commit; run relevant Playwright specs where noted.

---

## File Structure

- `lib/plan/week.ts` — week-boundary math (rename anchor Monday→Friday).
- `lib/plan/slots.ts` — day labels + weekend detection + default slot layouts.
- `lib/plan/cookData.ts` — **new** server action returning a recipe's cook view data.
- `components/plan/CookSheet.tsx` — **new** read-only cooking modal.
- `components/plan/SlotCell.tsx` / `PlanGrid.tsx` — route filled-recipe taps to CookSheet.
- `components/recipes/RecipeFilters.tsx` — collapsible on phone.
- `components/nav/BottomTabs.tsx` / `AppShell.tsx` — safe-area insets.
- `app/(app)/grocery/page.tsx` — reorder sections.
- `app/apple-icon.png`, `app/icon.png`, `public/icon-192.png`, `public/icon-512.png`, `app/manifest.ts` — **new** icon/manifest assets.
- `app/layout.tsx` — `appleWebApp` metadata + `viewport` export.

---

## Task 1: Friday week start

**Files:**
- Modify: `lib/plan/week.ts`
- Modify: `lib/plan/slots.ts`
- Modify: `lib/plan/week.test.ts`
- Modify: `lib/plan/slots.test.ts`
- Modify: `app/(app)/plan/page.tsx:2,15`, `app/(app)/grocery/page.tsx:2,16` (import rename)
- Modify: `components/plan/PlanGrid.tsx` (grid `items-start`)

**Interfaces:**
- Produces: `weekStartOf(date: Date): Date` (replaces `mondayOf`), `weekKey`, `parseWeekKey`, `addWeeks`, `formatWeekRange` (unchanged signatures). `DAY_LABELS` now `["Fri","Sat","Sun","Mon","Tue","Wed","Thu"]`. `isWeekend(i)` true for `i <= 2`.

- [ ] **Step 1: Find every consumer of `mondayOf`**

Run: `grep -rn "mondayOf" --include=*.ts --include=*.tsx .`
Expected: hits in `lib/plan/week.ts`, `lib/plan/week.test.ts`, `app/(app)/plan/page.tsx`, `app/(app)/grocery/page.tsx`. (If any other file appears, include it in Step 5's rename.)

- [ ] **Step 2: Rewrite `lib/plan/week.test.ts` for the Friday model (failing test)**

Replace the file contents with:

```ts
import { expect, test } from "vitest";
import { addWeeks, formatWeekRange, weekStartOf, parseWeekKey, weekKey } from "./week";

test("weekStartOf returns the Friday for a mid-week date", () => {
  // 2026-07-22 is a Wednesday → previous Friday 2026-07-17
  expect(weekKey(weekStartOf(new Date("2026-07-22T12:00:00Z")))).toBe("2026-07-17");
});

test("weekStartOf on a Friday returns that same Friday", () => {
  // 2026-07-17 is a Friday
  expect(weekKey(weekStartOf(new Date("2026-07-17T00:00:00Z")))).toBe("2026-07-17");
});

test("weekStartOf on a Thursday returns the prior Friday (end of week)", () => {
  // 2026-07-23 is Thursday → Friday 2026-07-17
  expect(weekKey(weekStartOf(new Date("2026-07-23T23:00:00Z")))).toBe("2026-07-17");
});

test("weekKey/parseWeekKey round-trip", () => {
  const m = parseWeekKey("2026-07-17");
  expect(weekKey(m)).toBe("2026-07-17");
});

test("parseWeekKey invalid falls back to this week's Friday", () => {
  const m = parseWeekKey("not-a-date");
  expect(m.getUTCDay()).toBe(5); // 5 = Friday
});

test("parseWeekKey rejects calendar-invalid dates (month 13)", () => {
  const invalid = parseWeekKey("2026-13-01");
  const fallback = weekStartOf(new Date());
  expect(weekKey(invalid)).toBe(weekKey(fallback));
});

test("parseWeekKey rejects calendar-invalid dates (day 0)", () => {
  const invalid = parseWeekKey("2026-07-00");
  const fallback = weekStartOf(new Date());
  expect(weekKey(invalid)).toBe(weekKey(fallback));
});

test("addWeeks moves by 7-day multiples", () => {
  expect(weekKey(addWeeks(parseWeekKey("2026-07-17"), 1))).toBe("2026-07-24");
  expect(weekKey(addWeeks(parseWeekKey("2026-07-17"), -1))).toBe("2026-07-10");
});

test("formatWeekRange same month (Fri–Thu)", () => {
  // 2026-07-17 Fri → 2026-07-23 Thu
  expect(formatWeekRange(parseWeekKey("2026-07-17"))).toBe("Jul 17 – 23");
});

test("formatWeekRange spanning months", () => {
  // 2026-07-31 Fri → 2026-08-06 Thu
  expect(formatWeekRange(parseWeekKey("2026-07-31"))).toBe("Jul 31 – Aug 6");
});
```

- [ ] **Step 3: Run the week tests to verify they fail**

Run: `npm test -- lib/plan/week.test.ts`
Expected: FAIL — `weekStartOf` is not exported (import error / undefined).

- [ ] **Step 4: Rewrite `lib/plan/week.ts` anchored to Friday**

Replace the `mondayOf`/`weekKey` region (lines 5–15) with:

```ts
export function weekStartOf(date: Date): Date {
  const d = atUtcMidnight(date);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diff = (day + 2) % 7; // days since the most recent Friday (Fri=5)
  d.setUTCDate(d.getUTCDate() - diff);
  return d;
}

export function weekKey(weekStart: Date): string {
  return atUtcMidnight(weekStart).toISOString().slice(0, 10);
}
```

Then update the two internal callers of `mondayOf` in this same file:
- In `parseWeekKey`, both `return mondayOf(new Date());` → `return weekStartOf(new Date());` and the final `return mondayOf(d);` → `return weekStartOf(d);`.

(`addWeeks` and `formatWeekRange` reference the Friday-anchored `weekStart` param name conceptually but their bodies are unchanged — they already operate on whatever week-start Date they're given.)

- [ ] **Step 5: Rename `mondayOf` → `weekStartOf` in the page consumers**

In `app/(app)/plan/page.tsx`: change the import on line 2 to `import { weekStartOf, weekKey } from "@/lib/plan/week";` and line 15 `weekKey(mondayOf(new Date()))` → `weekKey(weekStartOf(new Date()))`.

In `app/(app)/grocery/page.tsx`: same edit — import `weekStartOf` instead of `mondayOf` (line 2) and use it on line 16.

- [ ] **Step 6: Rewrite `lib/plan/slots.test.ts` for the new indices (failing test)**

Replace lines 4–17 with:

```ts
test("weekend detection — Fri/Sat/Sun are weekend", () => {
  expect([0, 1, 2].map(isWeekend)).toEqual([true, true, true]);   // Fri, Sat, Sun
  expect([3, 4, 5, 6].map(isWeekend)).toEqual([false, false, false, false]); // Mon–Thu
});

test("work day (Mon, index 3) has 4 slots incl. two lunches", () => {
  const keys = defaultSlotsForDay(3).map((s) => s.slotKey);
  expect(keys).toEqual(["breakfast", "lunch-courtney", "lunch-davis", "dinner"]);
});

test("weekend day (Sat, index 1) has 3 slots", () => {
  const keys = defaultSlotsForDay(1).map((s) => s.slotKey);
  expect(keys).toEqual(["breakfast", "lunch", "dinner"]);
});
```

- [ ] **Step 7: Run slots tests to verify they fail**

Run: `npm test -- lib/plan/slots.test.ts`
Expected: FAIL — `isWeekend(0)` currently returns `false`, test expects `true`.

- [ ] **Step 8: Update `lib/plan/slots.ts`**

Change `DAY_LABELS` (line 3) and `isWeekend` (lines 5–7):

```ts
export const DAY_LABELS = ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Thu"];

export function isWeekend(dayIndex: number): boolean {
  // Fri/Sat/Sun = indices 0,1,2. Drives BOTH the canyon label color in
  // PlanGrid and the 3-slot (WEEKEND) vs 4-slot (WORK) layout below.
  return dayIndex <= 2;
}
```

(`WORK`, `WEEKEND`, `defaultSlotsForDay`, `mergeSlotsForDay`, `computeEmptyCoords` are unchanged — they branch on `isWeekend`.)

- [ ] **Step 9: Add `items-start` to the phone grid in `PlanGrid.tsx`**

Line 50: change `className="grid grid-cols-2 gap-3 md:grid-cols-7"` →
`className="grid grid-cols-2 items-start gap-3 md:grid-cols-7"` so a 3-slot weekend card beside a 4-slot card sizes to its own content instead of stretching.

- [ ] **Step 10: Run unit tests + lint**

Run: `npm test -- lib/plan/ && npm run lint`
Expected: PASS (all week/slots tests green, no lint errors).

- [ ] **Step 11: Commit**

```bash
git add lib/plan/week.ts lib/plan/week.test.ts lib/plan/slots.ts lib/plan/slots.test.ts app/\(app\)/plan/page.tsx app/\(app\)/grocery/page.tsx components/plan/PlanGrid.tsx
git commit -m "feat: start the week on Friday (Fri–Thu)"
```

---

## Task 2: Tab-bar safe-area inset

**Files:**
- Modify: `components/nav/BottomTabs.tsx:9`
- Modify: `components/nav/AppShell.tsx:8`

**Interfaces:** none (pure styling).

- [ ] **Step 1: Add safe-area padding to the bottom nav**

In `components/nav/BottomTabs.tsx`, line 9, append the inset padding class to the `<nav>`:

```tsx
    <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-buttercream bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
```

- [ ] **Step 2: Grow the content bottom padding to clear the taller bar**

In `components/nav/AppShell.tsx`, line 8, change `pb-16` so scrollable content clears the tab bar + home indicator:

```tsx
      <main className="flex-1 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">{children}</main>
```

- [ ] **Step 3: Verify build compiles**

Run: `npm run lint`
Expected: PASS (arbitrary `env()` values are valid Tailwind arbitrary properties).

- [ ] **Step 4: Commit**

```bash
git add components/nav/BottomTabs.tsx components/nav/AppShell.tsx
git commit -m "fix: respect iPhone safe-area inset on the bottom tab bar"
```

---

## Task 3: Grocery — move "add your own" above pantry

**Files:**
- Modify: `app/(app)/grocery/page.tsx:55-57`
- Modify/verify: `e2e/grocery-manual.spec.ts` or `e2e/grocery-pantry.spec.ts` (only if a spec asserts DOM order)

**Interfaces:** none.

- [ ] **Step 1: Swap the two section components**

In `app/(app)/grocery/page.tsx`, reorder so `<ManualItems>` renders before `<PantrySection>`:

```tsx
      <ManualItems weekStartKey={weekStartKey} items={manual} />

      <PantrySection weekStartKey={weekStartKey} lines={built.pantry} />
```

- [ ] **Step 2: Check grocery e2e specs for an order assumption**

Run: `grep -rn "PantrySection\|Pantry\|add your own\|main-list\|manual" e2e/grocery-*.spec.ts`
Expected: if any spec asserts the pantry section appears before manual items, update that assertion to the new order. If none assert order, no change needed.

- [ ] **Step 3: Run grocery e2e**

Run: `npx playwright test e2e/grocery-manual.spec.ts e2e/grocery-pantry.spec.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add app/\(app\)/grocery/page.tsx e2e/
git commit -m "feat: put add-your-own grocery items above the pantry check"
```

---

## Task 4: Tap a plan recipe → CookSheet (read-only), Edit in header

**Files:**
- Create: `lib/plan/cookData.ts`
- Create: `components/plan/CookSheet.tsx`
- Modify: `components/plan/SlotCell.tsx`
- Modify: `components/plan/PlanGrid.tsx`
- Create test: `e2e/plan-cook.spec.ts`

**Interfaces:**
- Produces: `fetchCookData(recipeId: string): Promise<CookData | null>` where
  `type CookData = { title: string; servings: number; instructions: string; ingredients: { quantity: number | null; unit: string | null; name: string }[] }`.
- Consumes (from existing code): `scaleQuantity`, `formatQuantity`, `scaleServings` from `@/lib/recipes/scale`.

- [ ] **Step 1: Create the cook-data server action**

Create `lib/plan/cookData.ts`:

```ts
"use server";
import { getRecipe } from "@/lib/recipes/queries";

export type CookData = {
  title: string;
  servings: number;
  instructions: string;
  ingredients: { quantity: number | null; unit: string | null; name: string }[];
};

export async function fetchCookData(recipeId: string): Promise<CookData | null> {
  const r = await getRecipe(recipeId);
  if (!r) return null;
  return {
    title: r.title,
    servings: r.servings,
    instructions: r.instructions,
    ingredients: r.ingredients.map((i) => ({
      quantity: i.quantity,
      unit: i.unit,
      name: i.name,
    })),
  };
}
```

- [ ] **Step 2: Create the CookSheet component**

Create `components/plan/CookSheet.tsx`:

```tsx
"use client";
import { useEffect, useRef, useState } from "react";
import { scaleQuantity, formatQuantity, scaleServings } from "@/lib/recipes/scale";
import { fetchCookData, type CookData } from "@/lib/plan/cookData";

export default function CookSheet({
  recipeId,
  scale,
  onClose,
  onEdit,
}: {
  recipeId: string;
  scale: number;
  onClose: () => void;
  onEdit: () => void;
}) {
  const [data, setData] = useState<CookData | null>(null);
  const [loading, setLoading] = useState(true);
  const closeRef = useRef<HTMLButtonElement>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    fetchCookData(recipeId).then((d) => {
      if (active) {
        setData(d);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [recipeId]);

  // Keep the screen awake while cooking (iOS Safari 16.4+; no-op elsewhere).
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock
      ?.request("screen")
      .then((l) => {
        lock = l;
      })
      .catch(() => {});
    return () => {
      lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-20 flex w-full flex-col justify-end bg-ink/40"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cooking view"
        className="flex max-h-[90vh] w-full flex-col rounded-t-2xl bg-cream shadow-lg"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          touchStartY.current = e.touches[0].clientY;
        }}
        onTouchEnd={(e) => {
          if (touchStartY.current !== null && e.changedTouches[0].clientY - touchStartY.current > 80) {
            onClose();
          }
          touchStartY.current = null;
        }}
      >
        {/* drag handle */}
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-buttercream" aria-hidden />
        <div className="sticky top-0 flex items-center justify-between gap-2 bg-cream px-4 pb-3 pt-2 pt-[env(safe-area-inset-top)]">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-xl text-canyon">{data?.title ?? "Loading…"}</h2>
            {scale !== 1 && (
              <span className="shrink-0 rounded-full bg-olive px-2 py-0.5 text-xs font-bold text-white">
                {scale}x
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onEdit}
              className="min-h-[44px] rounded-full border-2 border-buttercream px-4 py-1"
            >
              Edit
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-h-[44px] rounded-full border-2 border-buttercream px-4 py-1"
            >
              Close
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-[17px]">
          {loading ? (
            <p className="py-6 text-ink/60">Loading recipe…</p>
          ) : !data ? (
            <p className="py-6 text-ink/60">Recipe not found.</p>
          ) : (
            <>
              <section className="mt-2">
                <h3 className="text-lg text-ink">
                  Ingredients{" "}
                  <span className="text-sm text-ink/60">
                    (serves {scaleServings(data.servings, scale)})
                  </span>
                </h3>
                <ul className="mt-2 flex flex-col gap-1">
                  {data.ingredients.map((ing, i) => (
                    <li key={i}>
                      {[formatQuantity(scaleQuantity(ing.quantity, scale)), ing.unit, ing.name]
                        .filter(Boolean)
                        .join(" ")}
                    </li>
                  ))}
                </ul>
              </section>
              <section className="mt-6">
                <h3 className="text-lg text-ink">Instructions</h3>
                <p className="mt-2 whitespace-pre-wrap leading-8">{data.instructions}</p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Route filled-recipe taps in `SlotCell.tsx`**

Add an `onCook` prop and dispatch on it when the slot has a recipe. Replace the component body's opening `<button>` (lines 20–37) so the card's tap handler branches:

```tsx
export default function SlotCell({
  slot,
  onOpen,
  onCook,
  onRemove,
}: {
  slot: SlotData;
  onOpen: () => void;
  onCook: () => void;
  onRemove?: () => void;
}) {
  const handleTap = slot.recipe ? onCook : onOpen;
  return (
    <div className="relative">
      <button type="button" onClick={handleTap} className="w-full rounded-lg p-2 text-left text-sm">
```

(Leave the rest of the render — label span, recipe/note/empty branches, and the `onRemove` `×` button — unchanged. Add `onCook` to the props type at the top alongside `onOpen`.)

- [ ] **Step 4: Wire CookSheet into `PlanGrid.tsx`**

Add cook state and render the sheet. Concretely:

1. Import at top: `import CookSheet from "./CookSheet";`
2. Add state next to `openSlot` (after line 38):

```tsx
  const [cookSlot, setCookSlot] = useState<Slot | null>(null);
```

3. In the `<SlotCell>` render (lines 56–71), add the `onCook` prop:

```tsx
                <SlotCell
                  key={s.slotKey}
                  slot={s}
                  onOpen={() =>
                    setOpenSlot({
                      dayIndex: s.dayIndex,
                      slotKey: s.slotKey,
                      label: s.label,
                      sortOrder: s.sortOrder,
                      note: s.note,
                      scale: s.scale,
                      recipeId: s.recipe?.id ?? null,
                    })
                  }
                  onCook={() => setCookSlot(s)}
                  onRemove={s.isCustom ? () => handleRemove(s.dayIndex, s.slotKey) : undefined}
                />
```

4. After the existing `{openSlot && ( … )}` block (after line 92), add:

```tsx
      {cookSlot && cookSlot.recipe && (
        <CookSheet
          recipeId={cookSlot.recipe.id}
          scale={cookSlot.scale}
          onClose={() => setCookSlot(null)}
          onEdit={() => {
            setOpenSlot({
              dayIndex: cookSlot.dayIndex,
              slotKey: cookSlot.slotKey,
              label: cookSlot.label,
              sortOrder: cookSlot.sortOrder,
              note: cookSlot.note,
              scale: cookSlot.scale,
              recipeId: cookSlot.recipe?.id ?? null,
            });
            setCookSlot(null);
          }}
        />
      )}
```

- [ ] **Step 5: Write the e2e test**

Create `e2e/plan-cook.spec.ts`. Model it on the existing `e2e/plan-slot.spec.ts` for auth/setup (read that file first for the login + seeding helpers this repo uses, and reuse them verbatim). The test must:

```ts
// Pseudocode contract — fill in with this repo's existing auth/seed helpers from plan-slot.spec.ts:
// 1. Sign in, ensure a recipe with known instructions exists, add it to a plan slot at scale 2.
// 2. Navigate to /plan for that week.
// 3. Click the slot's recipe title.
// 4. Expect a dialog (role="dialog", aria-label="Cooking view") to appear showing the recipe's
//    instructions text AND scaled ingredient quantities (2x).
// 5. Click the "Edit" button in the dialog header → expect the editor dialog
//    (aria-label starting "Choose ...") to appear and the cook dialog to be gone.
// 6. Reopen cook view, press Escape → dialog closes.
```

Write real Playwright assertions using `page.getByRole("dialog", { name: "Cooking view" })`, `getByRole("button", { name: "Edit" })`, and a `getByText` for the known instructions substring.

- [ ] **Step 6: Run the cook e2e + unit + lint**

Run: `npx playwright test e2e/plan-cook.spec.ts && npm test && npm run lint`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add lib/plan/cookData.ts components/plan/CookSheet.tsx components/plan/SlotCell.tsx components/plan/PlanGrid.tsx e2e/plan-cook.spec.ts
git commit -m "feat: tap a planned recipe to open a read-only cooking view"
```

---

## Task 5: Collapsible filters (phone-collapsed, desktop-expanded)

**Files:**
- Modify: `components/recipes/RecipeFilters.tsx`
- Create test: `e2e/recipes-filter-collapse.spec.ts`

**Interfaces:** none exported; internal `useState` + computed active count.

- [ ] **Step 1: Add collapse state + active-count in `RecipeFilters.tsx`**

After the existing param reads (after line 15, `const minCost = ...`), add:

```tsx
  const [open, setOpen] = useState(false);
  const activeCount =
    selectedTags.size + selectedFlags.size + (minTaste ? 1 : 0) + (minCost ? 1 : 0);
```

Add `useState` to the React import at the top:

```tsx
import { useState } from "react";
```

- [ ] **Step 2: Add a Clear-all helper**

Add this function alongside the other handlers (after `setQuery`, ~line 51):

```tsx
  function clearFilters() {
    const next = new URLSearchParams();
    const q = params.get("q");
    if (q) next.set("q", q);
    router.push(`/recipes?${next.toString()}`);
  }
```

- [ ] **Step 3: Wrap the filter groups in a phone toggle**

Keep the search `<input>` (lines 56–62) exactly where it is — always visible. Immediately AFTER the input, insert the toggle row (visible on phone only):

```tsx
      <div className="flex items-center gap-2 md:hidden">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="min-h-[44px] rounded-full border-2 border-buttercream px-4 py-1 font-bold"
        >
          Filters
          {activeCount > 0 && (
            <span className="ml-2 rounded-full bg-canyon px-2 py-0.5 text-xs text-white">
              {activeCount}
            </span>
          )}
        </button>
        {activeCount > 0 && (
          <button type="button" onClick={clearFilters} className="text-sm underline">
            Clear
          </button>
        )}
      </div>
```

Then wrap the four existing filter-group blocks (the `groups.map(...)` through the Min-cost `<div>`, current lines 63–118) in a single container div whose visibility is state-driven on phone but always shown at `md`:

```tsx
      <div className={`${open ? "flex" : "hidden"} flex-col gap-3 md:flex`}>
        {/* existing groups.map(...) + Flags + Min taste + Min cost blocks unchanged */}
      </div>
```

The outer wrapper stays `<div className="flex flex-col gap-3">`. Net behavior: phone default collapsed (`hidden`), toggle reveals; desktop always `md:flex` and the toggle row is `md:hidden`, so desktop is unchanged from today. SSR renders `hidden` on phone → no hydration flash.

- [ ] **Step 4: Write the e2e test**

Create `e2e/recipes-filter-collapse.spec.ts` (model auth/setup on `e2e/recipes-filter.spec.ts`). Assertions:

```ts
// 1. Sign in, go to /recipes at an iPhone viewport (page.setViewportSize({ width: 390, height: 844 })).
// 2. Expect a "Filters" toggle button visible; expect a tag button (e.g. from a known seeded tag)
//    to be hidden (not visible) initially.
// 3. Click "Filters" → the tag button becomes visible.
// 4. Set a desktop viewport (width: 1280) on a fresh load → expect the tag button visible without
//    clicking (md:flex always shows) and the "Filters" toggle hidden.
```

Use `expect(locator).toBeVisible()` / `.toBeHidden()` and `page.getByRole("button", { name: "Filters" })`.

- [ ] **Step 5: Run filter e2e + lint**

Run: `npx playwright test e2e/recipes-filter.spec.ts e2e/recipes-filter-collapse.spec.ts && npm run lint`
Expected: PASS (existing filter spec still green — desktop behavior unchanged).

- [ ] **Step 6: Commit**

```bash
git add components/recipes/RecipeFilters.tsx e2e/recipes-filter-collapse.spec.ts
git commit -m "feat: collapse recipe filters by default on phone"
```

---

## Task 6: iPhone app icon + web manifest

**Files:**
- Create: `app/apple-icon.png` (180×180), `app/icon.png` (512×512)
- Create: `public/icon-192.png`, `public/icon-512.png`
- Create: `app/manifest.ts`
- Modify: `app/layout.tsx`
- Source: `public/illustrations/app-icon-source.png` (1254×1254, opaque cream)

**Interfaces:** none.

- [ ] **Step 1: Generate the icon PNGs from the source with `sips`**

The source is already opaque with cream to the edges and interior padding, so a straight downscale is correct. Run:

```bash
sips -z 180 180 public/illustrations/app-icon-source.png --out app/apple-icon.png
sips -z 512 512 public/illustrations/app-icon-source.png --out app/icon.png
sips -z 192 192 public/illustrations/app-icon-source.png --out public/icon-192.png
sips -z 512 512 public/illustrations/app-icon-source.png --out public/icon-512.png
```

Verify: `sips -g pixelWidth -g pixelHeight app/apple-icon.png` → 180 × 180.

- [ ] **Step 2: Create the web manifest**

Create `app/manifest.ts`:

```ts
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Recipe book",
    short_name: "Recipes",
    description: "Our household recipes, meal plans, and grocery lists.",
    start_url: "/",
    display: "standalone",
    background_color: "#FDF6E7",
    theme_color: "#FDF6E7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
```

- [ ] **Step 3: Add `appleWebApp` metadata + a `viewport` export in `app/layout.tsx`**

Extend the existing `metadata` object (lines 17–20) with `appleWebApp`, and add a new `viewport` export (themeColor must NOT go in `metadata` in this Next version):

```tsx
import type { Metadata, Viewport } from "next";
// ...existing imports...

export const metadata: Metadata = {
  title: "Recipe book",
  description: "Our household recipes, meal plans, and grocery lists.",
  appleWebApp: {
    capable: true,
    title: "Recipes",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#FDF6E7",
};
```

(Next auto-detects `app/apple-icon.png` and `app/icon.png` and emits the `<link rel="apple-touch-icon">` / `<link rel="icon">` tags — no manual `icons` metadata needed. The existing `app/favicon.ico` stays for browser tabs.)

- [ ] **Step 4: Verify the tags render**

Run: `npm run build` (or `npm run dev` and curl the homepage). Confirm the built HTML `<head>` includes `rel="apple-touch-icon"` with `sizes="180x180"`, `rel="manifest" href="/manifest.webmanifest"`, and `<meta name="theme-color" content="#FDF6E7">`.

Run: `npm run lint`
Expected: PASS, no `themeColor`-in-metadata deprecation warning.

- [ ] **Step 5: Commit**

```bash
git add app/apple-icon.png app/icon.png public/icon-192.png public/icon-512.png app/manifest.ts app/layout.tsx
git commit -m "feat: add iPhone home-screen app icon and web manifest"
```

- [ ] **Step 6: Manual verification (after deploy)**

On an iPhone, open the deployed site in Safari → Share → Add to Home Screen. Confirm the new recipe-book icon (not "R") appears, and launching it opens in standalone mode with a cream status bar.

---

## Self-Review Notes

- **Spec coverage:** Task 1 ↔ spec §1 (Friday) + phone-grid `items-start`; Task 4 ↔ §2 (CookSheet, Edit-in-header, Wake Lock, scaled ingredients, reused instructions treatment); Task 6 ↔ §3 (icon/manifest/viewport); Task 5 ↔ §4 (phone-collapse + count badge, inline expand); Task 3 ↔ §5 (grocery reorder); Task 2 ↔ cross-cutting safe-area. All spec sections covered.
- **No migration** — confirmed no schema change in any task.
- **Type consistency:** `weekStartOf` used identically across week.ts + both pages + tests; `CookData` defined in `cookData.ts` and imported by `CookSheet`; `onCook` added to both `SlotCell` props and `PlanGrid` call site.

## Deploy (after all tasks pass, per CLAUDE.md)

No migration needed. Merge `recipe-book-08-01-26` → `main`; Vercel auto-deploys. Then do the two manual device checks (icon on home screen, Wake Lock while cooking).
