# Recipe Book — Tweaks (2026-08-01)

Five small changes to the live app, plus a cross-cutting mobile fix surfaced by an
iPhone UX review. This is a personal fun app (see `CLAUDE.md`); once approved, Claude
migrates the DB and deploys to Vercel directly.

> **Next.js note:** This repo runs a version of Next.js with breaking changes vs. training
> data (see `AGENTS.md`). Read the relevant guide in `node_modules/next/dist/docs/` before
> writing icon/metadata/viewport code especially.

## Decisions (locked)

| # | Change | Decision |
|---|--------|----------|
| 1 | Week starts Friday | Reorder to Fri→Thu; weekend = Fri/Sat/Sun; **no data migration** (old Monday-keyed plans orphaned, not deleted) |
| 2 | Tap plan recipe → cook view | Tap card opens read-only CookSheet; **Edit button in the CookSheet header** (no corner pencil) |
| 3 | iPhone app icon | Wire provided PNG → 180×180 opaque apple-icon + manifest |
| 4 | Collapsible filters | Collapsed by default **on phone only**, expanded on desktop; active-count badge |
| 5 | Grocery reorder | Move "add your own items" above the pantry-check section |
| — | Cross-cutting | Fix tab-bar safe-area inset (benefits 2, 4, 5) |

---

## 1. Week starts Friday

**Files:** `lib/plan/week.ts`, `lib/plan/slots.ts`, `lib/plan/week.test.ts`,
`lib/plan/slots.test.ts` (and any test referencing `mondayOf`).

- `mondayOf(date)` → `weekStartOf(date)` anchored to **Friday**. Offset math: days since
  Friday = `(day + 2) % 7` (day 0=Sun..6=Sat). Keep the UTC-midnight approach.
- Update `weekKey` / `parseWeekKey` / `addWeeks` / `formatWeekRange` to call the renamed
  function. `weekKey` now stores the **Friday** ISO date. `formatWeekRange` still spans
  start..start+6 (Fri..Thu).
- `DAY_LABELS` → `["Fri","Sat","Sun","Mon","Tue","Wed","Thu"]`.
- `isWeekend(dayIndex)` → `dayIndex <= 2` (Fri/Sat/Sun). This function does **double duty**:
  it drives both the canyon label color in `PlanGrid` *and* the 3-slot-vs-4-slot layout via
  `defaultSlotsForDay`. One change keeps them in sync — the canyon-colored Fri/Sat/Sun
  labels become the visual "week starts here" cue.
- `defaultSlotsForDay` unchanged in logic (still branches on `isWeekend`); WEEKEND =
  3 slots, WORK = 4 slots — same as today, just mapped to the new indices.
- **No migration.** Old plans/grocery rows keyed to Monday dates simply won't be queried;
  leave them. Update all affected unit tests to the Friday model.
- **Grocery follows automatically** — `/grocery` shares `weekStartOf`/`weekKey`, so its
  week boundaries shift consistently.

**Phone-grid nit (from review):** `PlanGrid` uses `grid-cols-2` on phone, so 3-slot and
4-slot cards can share a row with ragged heights. Add `items-start` to the grid container
so each card sizes to its own content instead of stretching.

## 2. Tap plan recipe → CookSheet (read-only), Edit in header

**Files:** new `components/plan/CookSheet.tsx`; edit `components/plan/PlanGrid.tsx`,
`components/plan/SlotCell.tsx`; server helper to fetch recipe cook data.

- **Slot card interaction:**
  - Filled **recipe** slot: tapping the card opens the **CookSheet**. The `×` remove icon
    stays for custom slots. **No pencil icon on the card** — keeps tap targets clean.
  - Empty / note-only slots: unchanged (tap opens the editor `RecipePickerSheet`).
- **CookSheet** (read-only cooking view):
  - Content: recipe title, the slot's `Nx` badge, **ingredients scaled to the slot's
    `scale`** (reuse the existing scaling logic from `ScaleControl` / recipe detail — do
    not reimplement), and instructions rendered with the **same treatment as the recipe
    detail page** (`whitespace-pre-wrap leading-8`, body ≥17px).
  - **Edit button in the sticky header** → closes CookSheet and opens the existing
    `RecipePickerSheet` editor for that slot. Also header: title + `Nx` badge + a 44pt
    close button.
  - Ergonomics: sticky header, scrollable body, dismiss via backdrop tap **and** swipe-down;
    respect `safe-area-inset-top/bottom`.
  - **Screen Wake Lock:** acquire `navigator.wakeLock` while open; release on close.
    Feature-detect (iOS Safari 16.4+) and no-op if unsupported. This is the core
    cooking-in-hand win.
  - **Data:** `PlanGrid` already has recipe IDs. Fetch the recipe's ingredients +
    instructions on open (lightweight server action / query keyed by recipe id) rather than
    loading every recipe's full body up front.

## 3. iPhone home-screen app icon

**Files:** add `app/apple-icon.png` (180×180), `app/icon.png` (or sizes for PWA),
`app/manifest.ts` (or `.webmanifest`); update `app/layout.tsx` metadata + add a `viewport`
export. Source art: `public/illustrations/app-icon-source.png` (1254×1254, opaque cream bg).

- Downscale source → **180×180 opaque** `apple-icon.png` with ~10% interior padding (iOS
  masks to a squircle and fills transparency with black). Keep cream `#FDF6E7` to the edges.
- iOS uses `apple-touch-icon`, **not** manifest icons, for the home screen. In this Next
  version, dropping `app/apple-icon.png` auto-emits the `<link rel="apple-touch-icon">`.
- Manifest: `name` "Recipe book", `short_name` "Recipes" (≤12 chars), `display: "standalone"`,
  `background_color` + `theme_color` = cream `#FDF6E7`, 192/512 icons for Android/PWA.
- `app/layout.tsx`: add `appleWebApp: { capable: true, title: "Recipes", statusBarStyle:
  "default" }` to `metadata`. **Move `themeColor` into a separate `viewport` export** — in
  this Next version it is deprecated inside `metadata` (verify in `node_modules/next/dist/docs/`).
  Use status-bar style `"default"` (not `"black-translucent"`) given the cream background.

## 4. Collapsible filters — collapsed on phone, expanded on desktop

**Files:** `components/recipes/RecipeFilters.tsx`.

- Search input stays **always visible**, full-width, at top (most common action).
- Add a **"Filters" toggle pill** directly below the search: ≥44pt tall, left-aligned, with
  an **active-count badge** (count of selected tags + flags + active min-taste + min-cost).
  When count > 0, also show a "Clear" affordance.
- **Default state is responsive:** collapsed on phone, expanded on desktop (`md:`). Simplest
  robust approach: render collapsed/expanded via CSS at the `md` breakpoint for the default,
  with `useState` for user toggling. (Confirm the chosen mechanism handles SSR without a
  hydration flash — a CSS-driven default avoids JS-measuring the viewport.)
- **Expand inline (accordion)** that pushes the recipe list down — **not** an overlay/fixed
  sheet (an overlay fights the bottom tab bar and scroll position). Fits the existing
  `flex flex-col gap-3` layout.

## 5. Grocery — "add your own items" above pantry check

**Files:** `app/(app)/grocery/page.tsx`.

- Reorder JSX: main list → `<ManualItems>` → `<PantrySection>`. New flow puts the two
  "things to buy" blocks together at the top; pantry ("do I already have this?") becomes the
  final review step. Keep consistent `mt-6` spacing so the three read as distinct blocks.

## — Cross-cutting: tab-bar safe area

**Files:** `components/nav/BottomTabs.tsx`, `components/nav/AppShell.tsx`.

- On notched iPhones the home indicator overlaps the tab bar and the last line of scrollable
  content. Add `pb-[env(safe-area-inset-bottom)]` to the bottom nav and bump the content
  bottom padding (currently `pb-16`) so the last item clears the bar. Matters most for the
  now-bottom-most grocery pantry section.

---

## Testing

- **Unit:** update `week.test.ts` / `slots.test.ts` for the Friday model (week start math,
  `isWeekend` indices, `formatWeekRange`, day labels). Add cases for `weekStartOf` around a
  Friday boundary and DST-agnostic UTC handling.
- **e2e (Playwright):** update plan/grocery specs that assume Monday-first ordering or day
  labels. Add: tapping a filled recipe slot opens the CookSheet and shows scaled ingredients;
  Edit in the CookSheet header opens the editor; filters collapsed by default on a mobile
  viewport and expanded on desktop; grocery section order (manual before pantry).
- **Manual:** verify the app icon on an actual iPhone home screen (add to home screen), and
  Wake Lock behavior while the CookSheet is open.

## Rollout

Per `CLAUDE.md`: this branch (`recipe-book-08-01-26`) → after review, run any migration
(none expected — no schema change here) → merge to `main` → Vercel auto-deploys. No schema
migration is anticipated; all changes are app-layer.
