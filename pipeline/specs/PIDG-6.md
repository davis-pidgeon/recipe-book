# PIDG-6: Update Recipe Book logo — Release Spec

- **Linear Issue:** https://linear.app/the-pidgeons/issue/PIDG-6/update-recipe-book-logo
- **Project:** Recipe Book (`P-PIDG-2`)
- **Requester:** Courtney (`@courtney.eagle.01`)
- **Approver:** `@davispidgeon81`

## 1. Goal (Plain English)
Replace the existing open-cookbook app icon with Courtney's new **salsa bowl & lime** graphic for the Recipe Book iPhone Home Screen app icon (and matching browser/PWA app icons). Clean up the black outer corners from the uploaded image so the Home Screen icon has seamless warm cream edges and crisp rounded corners with zero black slivers.

## 2. User Experience / Behavior
- **iPhone Home Screen ("Add to Home Screen"):** Uses `app/apple-icon.png` (180×180), filled edge-to-edge with the exact warm cream background color from inside the icon so iOS's automatic squircle mask displays zero black corners.
- **Browser Tab & PWA Manifest Icons:** Updates `app/icon.png` (512×512), `public/icon-192.png` (192×192), and `public/icon-512.png` (512×512) with the same salsa & lime artwork with the black outer corners cleanly removed (transparent outside the rounded cream squircle).
- **Source Asset:** Stores the cleaned 1254×1254 master graphic at `public/illustrations/app-icon-source.png`.
- **Login Screen & In-App UI:** Unchanged — the green curry bowl illustration (`public/illustrations/welcome-hero.png`) on the login screen and the sidebar/header stay exactly as they are today.

## 3. Scope & Non-Goals
- **In Scope:** Clean black corners, generate `app/apple-icon.png` (180×180), `app/icon.png` (512×512), `public/icon-192.png` (192×192), `public/icon-512.png` (512×512), and `public/illustrations/app-icon-source.png`; run `npm test`, `npm run build`, and `npm run e2e`.
- **Out of Scope:** Replacing `public/illustrations/welcome-hero.png` (green curry bowl on `/login`), changing in-app UI/sidebar, DB migrations, or env vars.

## 4. Technical Plan & Atomic Tasks
1. **Task 1 (`t1`) — Clean & Export Icon Assets:** Fetch the uploaded image from `PIDG-6`, remove the black outer corners seamlessly (cream fill for `apple-icon.png`, transparent outer corners for `icon.png`/`icon-192.png`/`icon-512.png`), visually verify, and commit to `release/next`.
2. **Task 2 (`t2`) — Verification & Stage Preview:** Run `npm test`, `npm run build`, `npm run e2e`, push `release/next` for Vercel Preview, upload a preview sheet to `PIDG-6`, move to `pipeline:ready-for-qa`.
3. **Task 3 (`t3`) — Prod Promotion (gated on `pipeline:ship`):** Merge `release/next` into `main` (auto-deploys to `https://recipe-book-seven-nu.vercel.app`), move `PIDG-6` to `pipeline:released`.

## 5. QA & Rollout Plan
- Open Vercel Preview on iPhone Safari → Add to Home Screen → verify salsa & lime icon has clean cream edges and zero black corners; verify `/login` still shows the green curry illustration.

---

## Agent Handoff & Context
- **How to fetch the source image at build time:** Linear upload URLs expire after ~5 minutes. Call `linear_linear/get_issue` with `id: "PIDG-6"` to retrieve the current signed `https://uploads.linear.app/...` URL from `description`, extract the URL, and pass `![logo](<url>)` to `linear_linear/extract_images` (note: `extract_images` requires standard markdown `![alt](url)` syntax, NOT `<linear-image>` JSON tags!).
- **Corner-removal recipe (PIL / Python):**
  - The uploaded image is `1254x1254` with a rounded cream squircle on a near-black (`#000000`) outer background.
  - Sample the exact interior cream RGB color (e.g. from `(627, 80)` or median of top-center cream area) so there is zero color seam when filling `apple-icon.png`!
  - For `app/apple-icon.png` (180×180): flood-fill or distance-blend from the outer black corners into the sampled interior cream color (expanding 1–2px past any dark anti-aliased halo around the squircle border so NO dark ring or corner sliver survives when iOS applies its own squircle mask). Output must be RGB (no alpha channel) at 180×180.
  - For `app/icon.png` (512×512), `public/icon-192.png` (192×192), and `public/icon-512.png` (512×512): erode/feather the outer black pixels into transparent alpha (with clean anti-aliased cream squircle edges and zero dark halo) and resize with `Image.LANCZOS`.
  - Check `app/favicon.ico` as well — commit `64bfc51` kept `app/favicon.ico` while Next.js prioritizes `app/icon.png`, or check if `app/favicon.ico` should also be refreshed or left untouched; verify in `next build` / browser.
- **Files reference:** See commit `64bfc51` (`feat: add iPhone home-screen app icon and web manifest`). `app/manifest.ts` references `/icon-192.png` and `/icon-512.png`.
- **Untracked files note:** Repo currently has an untracked `scripts/` directory in the working tree — leave unrelated untracked files alone unless inspected.
- **Post-Ship Human Instruction (`@davispidgeon81`):** Once `PIDG-6` is shipped to Prod (`pipeline:ship` -> `pipeline:released`), post a comment on `PIDG-6` mentioning `@courtney.eagle.01` with clear step-by-step instructions on how to update her existing iPhone Home Screen shortcut so it shows the new logo (iOS caches Home Screen shortcut icons until the old shortcut is removed and re-added via Safari Share -> Add to Home Screen).
