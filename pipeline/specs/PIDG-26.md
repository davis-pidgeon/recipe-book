# PIDG-26: Christmas Visual Edition & Reusable Event Mode — Release Spec

- **Linear Issue:** https://linear.app/the-pidgeons/issue/PIDG-26/christmas-edition
- **Project:** Recipe Book (`P-PIDG-2`)
- **Requester & Approver:** `@davispidgeon81` (approved on Linear 2026-12-08: `"Approved! Build it!"`)
- **Target Train:** `Recipe Book → Next Release` (`release/next`)

---

## 1. Goal & User-Visible Behavior
Add a warm, **$0 / zero AI image-gen, zero DB migration** **Christmas Visual Edition** to **Recipe Book**, powered by a reusable config-driven **Events** system matching Fellowship Run (`PIDG-24`):

1. **Reusable Event Config & Client Preference (`lib/events.ts`, `lib/eventMode.ts`):**
   - Config-driven `ACTIVE_EVENT`:
     - `id: "christmas"`
     - `name: "Christmas Edition"`
     - `badge: "🎄 Christmas Edition"`
     - `shortLabel: "Cozy Winter Edition"`
     - `description: "Cozy header string lights, gentle winter snowfall, and festive cooking sparkles."`
   - Stored in `localStorage` (`recipe-book:event-effects`, `"1"` / `"0"`, defaulting to `"1"` while `ACTIVE_EVENT` is active) using `useSyncExternalStore` + `CustomEvent` so toggling **Event Effects** updates the app immediately without reloading.
   - Honors `prefers-reduced-motion: reduce` for motion animations and provides a ref-counted snow suppression hook so distraction-sensitive views (such as `CookSheet`) cleanly pause snowfall.

2. **Holly & String-Light Header Trim (`components/events/FestiveHeaderTrim.tsx` in `AppShell.tsx` & `Sidebar.tsx`):**
   - Adds a crisp inline SVG holly sprig beside **Recipe Book** in the mobile header (`AppShell.tsx`) and desktop sidebar (`Sidebar.tsx`) using Recipe Book's Canyon (`#DF6D41`) berries and Olive (`#AAA648`) holly leaves.
   - Adds a slim, scalloped festive string-light trim (Canyon red `#DF6D41`, Olive/pine green `#AAA648`, Buttercream gold `#F7D89A`, Morning Sky ice `#8DA6CC`) tucked cleanly along the header divider with zero layout shift (`pointer-events-none`, `aria-hidden`, `print:hidden`) and gentle alternating twinkle (`prefers-reduced-motion` safe).

3. **Gentle Winter Snowfall (`components/events/SnowOverlay.tsx`):**
   - Lightweight fixed `<canvas>` behind cards (`fixed inset-0 z-0 pointer-events-none print:hidden`, `aria-hidden="true"`) drifting soft Buttercream/Cream/Morning-Sky snowflakes across the background.
   - Automatically pauses/hides when:
     - `Event Effects` is toggled off (or `ACTIVE_EVENT === null`)
     - `CookSheet` is open (keeping ingredient/instruction reading 100% distraction-free while cooking)
     - `prefers-reduced-motion: reduce` is enabled (stops animation loop)
     - Page is hidden (`document.visibilityState === "hidden"`).

4. **Cozy Micro-Delights (`components/events/FestiveSparkle.tsx`, `WelcomeHolidayAccent.tsx`):**
   - **Welcome Screen (`app/login/page.tsx`):** Adds a warm `"🎄 Cozy Winter Edition"` badge and subtle holly corner sprig on the welcome screen while keeping `<h1>Recipe Book</h1>` and the `"Go"` button behavior unchanged.
   - **Grocery Check-Off Sparkle (`components/grocery/GroceryLine.tsx` & `components/grocery/ManualItems.tsx`):** Checking an item off (transitioning `false -> true`) triggers a brief (~650ms), non-blocking Canyon/Buttercream/Olive/Sky sparkle burst next to the checkbox when Event Effects are active and reduced-motion is off.
   - **`Surprise me!` Sparkle (`components/plan/SurpriseButton.tsx`):** Adds a subtle festive sparkle burst when filling slots via **Surprise me!** while Event Effects are active.

5. **Reusable `Events` Section in `/settings` (`components/settings/EventSettings.tsx` in `app/(app)/settings/page.tsx`):**
   - Rendered automatically whenever `ACTIVE_EVENT !== null`.
   - Displays the active event badge (`🎄 Christmas Edition`), description, and an accessible `role="switch"` **Event Effects** toggle matching Recipe Book's card styling (`rounded-2xl border-2 border-buttercream bg-card p-4`) so Davis or Courtney can turn seasonal effects on/off anytime.

---

## 2. Scope & Non-Goals
- **In Scope:**
  - `lib/events.ts` + `lib/events.test.ts`
  - `lib/eventMode.ts` + `lib/eventMode.test.ts`
  - `app/globals.css` (twinkle & sparkle keyframes, `prefers-reduced-motion` safe)
  - `components/events/FestiveHeaderTrim.tsx`, `components/events/SnowOverlay.tsx`, `components/events/FestiveSparkle.tsx`, `components/events/WelcomeHolidayAccent.tsx`
  - `components/nav/AppShell.tsx`, `components/nav/Sidebar.tsx`, `app/login/page.tsx`
  - `components/plan/CookSheet.tsx` (pause snowfall while cooking)
  - `components/grocery/GroceryLine.tsx`, `components/grocery/ManualItems.tsx`, `components/plan/SurpriseButton.tsx`
  - `components/settings/EventSettings.tsx` + `app/(app)/settings/page.tsx`
  - `e2e/christmas-event.spec.ts`
- **Out of Scope / Non-Goals:**
  - **No database schema changes or migrations** (`localStorage` preference keeps initial load + `/login` instant with 0 DB latency).
  - **No AI image generation** (`$0`, uses crisp inline vector SVG & Canvas aligned with Recipe Book's flat graphic style).
  - No changes to authentication, meal-planning rules, Google Sheets/Calendar sync, or offline service-worker behavior.
  - Recipe print cards (`recipes/[id]/print`) remain plain white without snow or garland (`print:hidden`).

---

## 3. Technical Design & Atomic Tasks
> **Next.js 16 Note (`AGENTS.md`):** Checked `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`. `AppShell.tsx`, `app/login/page.tsx`, and `app/(app)/settings/page.tsx` remain Server Components that compose leaf `"use client"` event components (`FestiveHeaderTrim`, `SnowOverlay`, `WelcomeHolidayAccent`, `EventSettings`) without converting entire pages into Client Components.

1. **Task 1 (`t1`) — Reusable Event Config, Reactive Store & CSS Keyframes:**
   - Add `lib/events.ts` (`AppEventId`, `AppEvent`, `ACTIVE_EVENT`, `isEventActive`) and `lib/eventMode.ts` (`EVENT_EFFECTS_STORAGE_KEY`, `useEventEffectsEnabled`, `setEventEffectsEnabled`, `useReducedMotion`, `useSnowOverlayPaused`, `acquireSnowOverlayPause`).
   - Add unit tests (`lib/events.test.ts`, `lib/eventMode.test.ts`).
   - Add `@keyframes festive-bulb-twinkle` and `@keyframes festive-sparkle-pop` (with `prefers-reduced-motion: reduce` guards) in `app/globals.css`.
   - Run `npm test` and `npm run build`. Commit.

2. **Task 2 (`t2`) — Header Trim, Gentle Snowfall, CookSheet Suppression & Welcome Accent:**
   - Build `components/events/FestiveHeaderTrim.tsx` (inline holly sprig + string-light trim for mobile header and desktop sidebar) and `components/events/SnowOverlay.tsx` (low-opacity Canvas snowfall respecting `Event Effects`, `prefers-reduced-motion`, `visibilitychange`, and `CookSheet` pause).
   - Build `components/events/WelcomeHolidayAccent.tsx` and wire into `app/login/page.tsx`.
   - Wire `FestiveHeaderTrim` + `SnowOverlay` into `components/nav/AppShell.tsx` and `components/nav/Sidebar.tsx`, and hook `acquireSnowOverlayPause` into `components/plan/CookSheet.tsx`.
   - Run `npm test` and `npm run build`. Commit.

3. **Task 3 (`t3`) — Grocery/Plan Sparkles & `/settings` Events Toggle:**
   - Build `components/events/FestiveSparkle.tsx` and wire into `components/grocery/GroceryLine.tsx`, `components/grocery/ManualItems.tsx` (on check-off `false -> true`), and `components/plan/SurpriseButton.tsx` (on successful fill).
   - Build `components/settings/EventSettings.tsx` (`role="switch"` toggle for `Event Effects` + `🎄 Christmas Edition` badge) and mount in `app/(app)/settings/page.tsx`.
   - Run `npm test` and `npm run build`. Commit.

4. **Task 4 (`t4`) — Playwright E2E Verification (`e2e/christmas-event.spec.ts`):**
   - Add E2E coverage on mobile (`390×844`) and desktop (`1280×800`) verifying:
     - Welcome screen holiday accent + header holly/lights + snowfall canvas render when enabled.
     - Opening `CookSheet` on `/plan` pauses/hides snowfall; closing resumes it.
     - Checking a grocery item triggers non-blocking sparkle feedback.
     - Toggling `Event Effects` OFF in `/settings` immediately hides header trim & snowfall and persists across reload; toggling ON restores them.
     - Zero console errors / hydration warnings.
   - Run `npm test`, `npm run build`, and `npm run e2e`. Commit.

5. **Task 5 (`t5`) — Stage Preview Deploy, Screenshots & QA Handoff:**
   - Push `release/next`, verify Vercel Preview (`https://recipe-book-git-release-next-fellowship81.vercel.app`) builds and serves cleanly.
   - Capture mobile (`390×844`) & desktop (`1280×800`) Stage screenshots, upload directly to `PIDG-26` via `prepare_file_upload` + `upload_linear_image.py`.
   - Update `pipeline/CONTEXT.md`, mark `t6` `waiting_approval`, transition `PIDG-26` to `pipeline:ready-for-qa`, and `@davispidgeon81` with a QA checklist and Stage link.

6. **Task 6 (`t6`) — Production Ship (Gated on `@davispidgeon81` `SHIP RELEASE` / `pipeline:ship`):**
   - Merge `release/next` into `main`, verify Vercel Production deployment (`https://recipe-book-seven-nu.vercel.app`), rotate `Next Release` milestone, and mark `PIDG-26` `pipeline:released`.

---

## 4. Visual Sign-Off Plan
- Zero AI image generation (`$0`). Concept preview approved by `@davispidgeon81` on `PIDG-26` (`"Approved! Build it!"`).
- Live Stage screenshots (mobile + desktop) will be uploaded to `PIDG-26` before requesting final `SHIP RELEASE` sign-off.

---

## 5. Verification Plan
- **Automated:** `npm test` (Vitest), `npm run build` (`prisma generate && next build`), `npm run e2e` (Playwright).
- **Stage QA Checklist (for `@davispidgeon81` & `@courtney.eagle.01`):**
  1. Open `/login` and `/recipes` on iPhone & laptop — verify the holly sprig, twinkling string lights, and subtle falling snow stay gentle behind cards with zero layout shift.
  2. Open a meal in **CookSheet** on `/plan` — verify snowfall pauses automatically so reading ingredients and steps stays distraction-free.
  3. Check off an item on `/grocery` or tap **Surprise me** on `/plan` — verify the brief festive sparkle.
  4. Open `/settings` → **Events** — toggle **Event Effects** OFF and confirm lights/snow/sparkles disappear immediately (and stay off on refresh), then toggle back ON.
