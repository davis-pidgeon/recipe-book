# PIDG-17: Floating Plan Recipe Selector on Phone (Fix Bottom-of-Page & Gray Backdrop Bug) — Release Spec

- **Linear Issue:** https://linear.app/the-pidgeons/issue/PIDG-17/plan-recipe-ui-improvements-for-phone
- **Project:** Recipe Book (`P-PIDG-2`)
- **Requester & Approver:** `@davispidgeon81`
- **Target Train:** `Recipe Book → Next Release`

---

## 1. Root Cause Confirmed from Screenshot & Code
Inspecting Davis's iPhone screenshot attached to `PIDG-17` alongside `components/plan/RecipePickerSheet.tsx`:
1. **Why the recipe selector appears at the bottom of the page:** `RecipePickerSheet` renders inside `PlanGrid.tsx` with `className="flex min-h-screen w-full flex-col justify-end bg-ink/40"` in normal document flow **without** `fixed inset-0` positioning (unlike `CookSheet.tsx`, which uses `fixed inset-0 z-20`). On mobile, tapping `+ add` opens the picker below the entire 7-day grid at the bottom of the page.
2. **Why a giant gray box appears above `Lunch (Davis)` (mistaken for an unloaded photo area):** That tall gray rectangle (`min-h-screen` + `bg-ink/40`) *is* the un-fixed backdrop div rendering inline on the page right above the cream dialog card, while the `Search recipes` input at the bottom is partially covered by `BottomTabs` (`z-10`).
3. **Recipe photos check:** Neither `RecipePickerSheet.tsx`, `SlotCell.tsx`, `RecipeCard.tsx`, `CookSheet.tsx`, `recipes/[id]/page.tsx`, nor `prisma/schema.prisma` renders per-recipe photos or image placeholders anywhere today. Making `RecipePickerSheet` a true viewport-fixed floating dialog removes the giant inline gray block completely.

---

## 2. Goal & User-Visible Behavior
Make the `/plan` recipe selector (`RecipePickerSheet`) open immediately as a **viewport-fixed floating modal** centered over whatever part of `/plan` the user is currently viewing — on both iPhone (Safari & standalone Home Screen PWA) and desktop:
1. **Immediate On-Screen Floating Modal (`fixed inset-0 z-30`):**
   - Tapping `+ add` (or **Edit** from `CookSheet`) on any day/slot immediately dims the current viewport (`bg-ink/40`) and displays the floating recipe selector card centered on screen (`flex items-center justify-center p-4`), regardless of scroll position.
   - `z-30` places the modal cleanly above `BottomTabs` (`z-10`) and `CookSheet` (`z-20`) so no inputs or buttons are clipped behind the bottom navigation bar.
   - Respects iPhone safe-area insets (`pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]`) and dynamic viewport height (`max-h-[85dvh]`) so the modal stays comfortably inside the visible screen even when the iOS keyboard opens for search/notes.
2. **Compact, Scroll-Friendly Interior Layout:**
   - Sticky/pinned modal header (`{label}` + `Close` button with `min-h-[44px]` touch target).
   - Search input (`text-base` so iOS Safari/PWA does not auto-zoom on focus), optional meal-tag bias toggle (`Showing: Work/Weekend <meal>`), `1x / 2x / 3x` scale pills, scrollable recipe list (`min-h-0 flex-1 overflow-y-auto overscroll-contain`) showing crisp text-only recipe buttons (no photos or extra vertical bloat), and `"Just a note instead"` toggle.
   - Tapping the dimmed backdrop or pressing `Escape` dismisses the floating dialog cleanly.

---

## 3. Scope & Non-Goals
- **In Scope:**
  - `components/plan/RecipePickerSheet.tsx`: convert from in-flow `min-h-screen` sheet to `fixed inset-0 z-30` floating centered modal with `max-h-[85dvh]`, safe-area padding, internal flex scrolling, and `text-base` search/note inputs (plus `components/plan/NoteEditor.tsx` `text-base` input check if needed).
  - `e2e/plan-slot.spec.ts` (and new mobile-viewport Playwright assertion at `390x844`):
    - Add an E2E test at mobile viewport (`390x844`) verifying that tapping `+ add` on a top/mid-page slot opens the dialog **immediately inside the viewport** (bounding box within `0..844` without scrolling to page bottom) and above `BottomTabs`.
    - Update `"switching slots without closing sheet remounts with fresh state"` so it dismisses the modal via `Close`/backdrop before tapping the second slot (since a `fixed inset-0` modal backdrop intentionally blocks background slot clicks while open).
- **Out of Scope / Non-Goals:**
  - Database schema changes or migrations (none needed).
  - Adding or removing recipe photo fields (no per-recipe photos exist in the schema or UI; deferred per original design spec).
  - Changing `CookSheet`, `SurpriseButton`, or `AddToPlanButton` behavior beyond ensuring `RecipePickerSheet` layers cleanly (`z-30`).

---

## 4. Technical Design & Atomic Tasks
> **Next.js 16 Note (`AGENTS.md`):** This change is pure client UI (`"use client"`) + Playwright E2E; check `node_modules/next/dist/docs/` only if touching Next.js routing/config APIs (not needed here).

1. **Task 1 (`t1`) — Make `RecipePickerSheet` a Viewport-Fixed Floating Modal:**
   - Update `components/plan/RecipePickerSheet.tsx`:
     - Backdrop: `fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]`
     - Dialog container: `flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-cream p-4 shadow-xl`
     - Keep header pinned at top; make recipe-mode body `mt-3 flex min-h-0 flex-1 flex-col gap-3` and recipe `<ul>` `min-h-0 flex-1 overflow-y-auto overscroll-contain flex flex-col gap-1.5`.
     - Ensure `Search recipes` input uses `text-base` (`16px`) to avoid iOS focus zoom, and `Close` button has `min-h-[44px]` touch target.
     - Check `NoteEditor.tsx` note input uses `text-base` for consistent iOS focus behavior.
   - Run `npm test` and `npm run build`. Commit.
2. **Task 2 (`t2`) — Mobile Viewport & Modal Interaction Playwright E2E Verification + Stage Preview:**
   - Update `e2e/plan-slot.spec.ts`:
     - Add mobile (`390x844`) test verifying tapping `+ add` on `/plan` opens `RecipePickerSheet` visibly inside the current viewport (`boundingBox()` inside viewport, no scroll to page bottom) and allows selecting/clearing a recipe cleanly.
     - Update the `"no stale draft notes"` test to dismiss the modal (backdrop/Close) before opening the second slot, matching real modal backdrop behavior.
   - Run `npm test`, `npm run build`, and `npm run e2e` against Neon `dev`.
   - Push `release/next` (or create `release/next` from `main` if needed), verify Vercel Preview builds cleanly, upload a mobile viewport screenshot to Linear, and transition `PIDG-17` to `pipeline:ready-for-qa`.
3. **Task 3 (`t3`) — Prod Promotion (Gated on `pipeline:ship`):**
   - After `@davispidgeon81` approves Stage QA (`pipeline:ship` / `SHIP RELEASE`), merge `release/next` into `main` (auto-deploys to `https://recipe-book-seven-nu.vercel.app`) and transition `PIDG-17` to `pipeline:released`.

---

## 5. Visual Sign-Off Plan
- **N/A** — No custom artwork, icons, or illustrations are created or modified. Uses Recipe Book's existing Cream (`#FDF6E7`), Canyon (`#DF6D41`), Buttercream (`#F7D89A`), Olive (`#AAA648`), and Ink (`#2F2A24`) Tailwind design tokens.

---

## 6. Verification Plan
- **Automated:**
  - `npm test` (Vitest)
  - `npm run build` (`prisma generate && next build`)
  - `npm run e2e` (Playwright, including new `390x844` mobile floating-picker viewport test)
- **Stage QA Checklist (for `@davispidgeon81` & `@courtney.eagle.01`):**
  1. Open `/plan` on iPhone (Safari or Home Screen PWA) and tap `+ add` on a top/middle day (e.g., Fri or Sat) — confirm the recipe selector floats directly onto your screen without scrolling, with no giant gray block above it and nothing hidden behind the bottom tab bar.
  2. Scroll down to a later day (e.g., Wed or Thu), tap `+ add`, search for a recipe (confirm no auto-zoom), pick a recipe or add a note, and confirm it saves cleanly.
  3. Confirm tapping an already-filled slot still opens the `CookSheet` and tapping `Edit` switches cleanly to the floating recipe selector.
