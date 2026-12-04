# PIDG-20: Collapsible Plan Draft Box & Post-Draft Meal Glow Indicator — Release Spec

- **Linear Issue:** https://linear.app/the-pidgeons/issue/PIDG-20/collapsible-plan-draft-box-post-draft-meal-glow-indicator
- **Project:** Recipe Book (`P-PIDG-2`)
- **Requester & Approver:** `@davispidgeon81`
- **Target Train:** `Recipe Book → Next Release`

---

## 1. Goal & User-Visible Behavior
Make `/plan` feel much cleaner on both phone (`390px`) and desktop after an auto-draft, while making it effortless to see which meals were added by the latest draft:

1. **Collapsible Nutrition Coach Draft Box (`PlanDraftBanner.tsx`):**
   - **Collapsed state (~68px tall on mobile):** Shows a compact header strip with the status badge (`Draft Ready` / `Approved` / `Synced to Sheet`), compact AI badge (`AI Coach`), quick-glance metadata (e.g., `Wk 14 · 11 drafted` + window label), a `▾` expand/collapse toggle button (`aria-expanded`, `min-h-[36px]`), and—when `status === "draft"`—a compact `Approve & Sync` quick-action button so common approval takes one tap without expanding.
   - **Expanded state:** Tapping the header/chevron expands the full drawer with `Re-draft Week`, `Approve & Sync to Google Sheet`, `Planner settings`, Training Week / Race / Long-Run / Calendar / Pantry pills, `coachSummary`, `Household trends`, and any warnings.
   - **Smart default + persistence:**
     - Defaults to **collapsed** whenever a draft already exists (`weekSync !== null`) and there is no `lastError` — immediately bringing Friday/Saturday meal slots above the fold on iPhone.
     - Defaults to **expanded** when `weekSync === null` (`Not Drafted Yet`) or `weekSync.lastError` is present so `Auto-Draft Week` or errors are never hidden.
     - Clicking **Re-draft Week** / **Auto-Draft Week** or toggling the chevron saves the user's preference in `localStorage` (`recipe-book:draft-banner-collapsed`).

2. **Drafted Meal Indicator & First-View Post-Draft Glow (`SlotCell.tsx` + `PlanGrid.tsx`):**
   - **Which meals are marked:** Any `PlanSlot` whose `sourceStatus` is non-null (`"Home Cooked"`, `"Batch Prep"`, `"Quick Staple"`, or `"Eating Out / Calendar"`). Manually picked or swapped meals already clear `sourceStatus` to `null` (`lib/plan/actions.ts`), so manual picks remain calm and unmarked.
   - **First-view glowing animation post-draft (persists until leaving `/plan`):**
     - Compare `weekSync.draftedAt` against `localStorage.getItem("recipe-book:seen-draft:<weekStartKey>")`.
     - The **first time** the user opens `/plan` for a week after a new draft — or immediately after clicking **Re-draft Week** / **Auto-Draft Week** (`seenDraftAt !== weekSync.draftedAt`) — every slot touched by that draft (`sourceStatus != null` and `updatedAt >= draftedAt - 5s`) plays a continuous warm Canyon (`#DF6D41`) + Buttercream (`#F7D89A`) **glow pulse animation** (`infinite`, staggered lightly across slots, respecting `prefers-reduced-motion`) alongside a crisp `✨ Draft` (or `✨ Cal` for calendar events) pill.
     - The glow animation **persists continuously for the entire visit while the user stays on `/plan`** (no fixed 3.5s timeout), while `localStorage` records `seenDraftAt = weekSync.draftedAt` for that draft.
     - Once the user **leaves `/plan`** (e.g., navigates to `/recipes` to edit a recipe, opens `/grocery`, switches weeks, or reloads/closes the page) and later **comes back** to `/plan`, the glow animation does **not** replay for that draft.
   - **Calm indicator on subsequent visits:**
     - After the first view, drafted slots settle into a calm, subtle warm outline + soft `✨ Draft` / `✨ Cal` pill while `weekSync.status !== "synced"` (and clears automatically if a user swaps/edits a slot or once the week is synced to Google Sheets).

---

## 2. Scope & Non-Goals
- **In Scope:**
  - `app/(app)/plan/page.tsx`: pass `sourceStatus` and `updatedAt` (ISO string) per slot, plus `draftedSlotCount` / `weekSync.status` / `weekSync.draftedAt` to `PlanGrid` and `PlanDraftBanner`.
  - `components/plan/PlanDraftBanner.tsx`: collapsible card UI with `aria-expanded`, `localStorage` persistence, smart default (collapsed when `weekSync` exists without errors), and compact `Approve & Sync` quick pill when `status === "draft"`.
  - `components/plan/PlanGrid.tsx` & `components/plan/SlotCell.tsx`: first-view `localStorage` seen-draft tracking (`recipe-book:seen-draft:<weekStartKey>`), `animate-draft-glow` CSS state for newly drafted slots, and calm `✨ Draft` / `✨ Cal` badge on subsequent visits prior to sync.
  - `app/globals.css`: `@keyframes draft-meal-glow` respecting `@media (prefers-reduced-motion: reduce)`.
  - Unit tests (Vitest) + Playwright E2E coverage (`e2e/plan-draft-ui.spec.ts` or extending `e2e/planner-sync.spec.ts`) for collapse/expand persistence, first-view glow class presence, and second-visit glow suppression.
- **Out of Scope / Non-Goals:**
  - **No database schema changes or migrations** (`PlanSlot.sourceStatus`, `PlanSlot.updatedAt`, and `PlanWeekSync.draftedAt` already exist in `prisma/schema.prisma`).
  - No changes to the Gemini Flash selection logic, Google Sheets sync format, or Recipe Book PWA navigation.
  - Swap-rejection memory / post-week qualitative feedback (discussed in `PIDG-10`) remains a separate future ticket.

---

## 3. Technical Design & Atomic Tasks
> **Next.js 16 Note (`AGENTS.md`):** `app/(app)/plan/page.tsx` is a Server Component passing plain JSON-serializable props (`string | null`) to `"use client"` components (`PlanDraftBanner`, `PlanGrid`). Verify `node_modules/next/dist/docs/` if modifying any Next.js route/page APIs.

1. **Task 1 (`t1`) — Collapsible `PlanDraftBanner`:**
   - Update `components/plan/PlanDraftBanner.tsx` to support collapsed vs. expanded state with `aria-expanded`, `localStorage` persistence (`recipe-book:draft-banner-collapsed`), smart default (collapsed when `weekSync` exists and `!weekSync.lastError`), and compact `Approve & Sync` pill in the collapsed row when `weekSync.status === "draft"`.
   - Pass `draftedSlotCount` from `app/(app)/plan/page.tsx` (count of slots with `sourceStatus != null`) so the collapsed strip can show e.g. `Wk 14 · 11 drafted`.
   - Run `npm test` and `npm run build`. Commit.
2. **Task 2 (`t2`) — Post-Draft Meal Indicator & First-View Glow Animation:**
   - Add `@keyframes draft-meal-glow` (warm `#DF6D41` / `#F7D89A` box-shadow pulse, `prefers-reduced-motion` safe) in `app/globals.css`.
   - Update `app/(app)/plan/page.tsx`, `components/plan/PlanGrid.tsx`, and `components/plan/SlotCell.tsx` to pass `sourceStatus`, `updatedAt`, and `weekSync` (`status`, `draftedAt`), compute `isDraftedSlot` (`sourceStatus != null && weekSync?.status !== "synced"`) and `isNewlyDraftedGlow` (first view where `seenDraftAt !== weekSync.draftedAt` and `updatedAt >= draftedAt - 2000ms`), and mark `seenDraftAt` in `localStorage` after the entrance window.
   - Add Vitest unit tests for the draft-indicator / newly-drafted helper (`lib/plan/draftHighlight.ts`).
   - Run `npm test` and `npm run build`. Commit.
3. **Task 3 (`t3`) — Mobile & Desktop Playwright E2E + Stage Preview Verification:**
   - Add Playwright E2E assertions covering:
     - Collapsible `PlanDraftBanner` defaults collapsed when `PlanWeekSync` exists, expands/collapses on click, and persists across reload.
     - First load post-draft marks drafted slots with `data-draft-glow="true"` and `✨ Draft` / `✨ Cal` indicator while manual slots remain unmarked; second reload removes `data-draft-glow="true"` while keeping the calm `✨ Draft` indicator until edited or synced.
   - Run `npm test`, `npm run build`, and `npm run e2e` against Neon `dev`.
   - Push `release/next`, verify Vercel Stage Preview, capture Stage screenshots, upload to Linear, and transition `PIDG-20` to `pipeline:ready-for-qa`.
4. **Task 4 (`t4`) — Production Promotion (Gated on `pipeline:ship`):**
   - After `@davispidgeon81` approves Stage QA (`pipeline:ship` / `SHIP RELEASE`), merge `release/next` → `main` and transition `PIDG-20` to `pipeline:released`.

---

## 4. Visual Sign-Off Plan
- UI layout mockups (`pidg-20-banner-mockup.png` and `pidg-20-glow-mockup.png`) use Recipe Book's existing palette (`#FDF6E7` Cream, `#DF6D41` Canyon, `#F7D89A` Buttercream, `#8DA6CC` Morning Sky, `#2F2A24` Ink) and are attached to `PIDG-20` for `@davispidgeon81`'s review before any code is written.

---

## 5. Verification Plan
- **Automated:** `npm test` (Vitest), `npm run build` (`prisma generate && next build`), `npm run e2e` (Playwright).
- **Stage QA Checklist (for `@davispidgeon81` & `@courtney.eagle.01`):**
  1. Open `/plan` on iPhone (`390px`) after a week has been drafted — confirm the draft box is collapsed into a sleek single strip so Friday/Saturday meals appear right away, and tap `▾` to expand/collapse the coach summary.
  2. Trigger `Re-draft Week` (or visit a newly drafted week for the first time) — confirm newly drafted meals play the warm glowing animation and show `✨ Draft` / `✨ Cal`, while any manual meals stay calm.
  3. Refresh `/plan` — confirm the glow does not replay on the second visit, and editing/swapping a drafted meal removes its `✨ Draft` badge.
