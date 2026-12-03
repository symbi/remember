# P6 — Responsive Mobile Web + Installable PWA

> Status: **implementation complete, awaiting review; stacked on I18 and merge only after I18**. Product decision: 2026-12-03.
> This is an implementation task, not a native-app project. Use the existing Web/TypeScript codebase.

## Goal

Make remember comfortable to use from Android and iPhone immediately through the existing website, and let users install it to their home screen / launch it in an app-like standalone window. PWA is the chosen mobile delivery form for the current product requirements.

## Prerequisite and branch boundaries

- Implementation is on a separate branch based on the current I18 branch head.
- The PWA PR targets `feature/adjustable-arrow-difficulty`; after I18 is merged, retarget/rebase the PWA PR onto the updated `main`.
- Keep this task in its own branch and PR. Do not mix it into I18 or change I18 behavior.
- Do not merge the PR or deploy Production without explicit product-owner approval.
- First inspect `AGENTS.md`, `docs/DESIGN.md`, `docs/REVIEW-CHECKLIST.md`, current Vite/Cloudflare setup, and existing responsive layouts before editing.

## In scope

1. **Responsive mobile web**
   - Audit current layouts at representative widths (360, 375, 390, 430 CSS px) and desktop.
   - Fix only concrete mobile usability issues: overflow, clipped controls, unsafe-area spacing, touch target/gesture conflicts, viewport/keyboard issues, and text/board scaling.
   - Preserve the existing game UI style and English-first minimal copy.
   - Test Android Chrome and iOS Safari browser behavior; distinguish emulator/headless checks from physical-device checks.

2. **PWA installation**
   - Add a valid Web App Manifest with product name/short name, start URL, scope, standalone display mode, theme/background colors, and appropriate icon sizes.
   - Add original project icons in required sizes and link the manifest from the HTML entry.
   - Ensure HTTPS hosting and supported installability criteria on the existing Cloudflare deployment.
   - Verify add-to-home-screen / install and standalone launch on supported Android and iOS versions; document platform-specific steps/limitations without pretending iOS and Android install prompts behave identically.

3. **Service worker and updates**
   - Use versioned caches; remove obsolete caches; avoid caching personalized or mutable data incorrectly.
   - Navigations are network-first; fingerprinted Vite build assets under `/assets/` are cache-first.
   - Word levels, masks, glyphs, audio and icons are network-first with a cached fallback. This refreshes same-URL resources after deployment while keeping previously visited words available offline.
   - Other same-origin requests are not cached. Game progress remains in localStorage and is never read or written by the service worker.
   - Bump `SW_VERSION` whenever the service worker, precache list, or caching policy changes.
   - Offline support is conservative and evidence-based. Do not claim every feature works offline unless tested.

4. **Preserve existing behavior/data**
   - No account, cloud database, automatic sync, social features, or server-side personal-data upload.
   - No custom vocabulary import/export in this PR; that remains a separate local-first feature.
   - Do not change arrow rules, JLPT catalog, progress v2 schema, save keys, audio licensing, or game progression semantics.
   - No Capacitor integration, Android APK, native Swift/Kotlin code, Play Store / App Store / TestFlight work.

## Acceptance criteria

- [ ] Existing desktop game flow remains functional.
- [ ] At 360 / 375 / 390 / 430 px, no horizontal overflow; primary controls are visible, reachable, and usable by touch.
- [ ] PWA manifest validates and contains correct name, start URL, scope, standalone display, theme colors, and icons.
- [ ] App can be installed / added to home screen and launched standalone on supported Android Chrome and iOS Safari; record exact tested OS/browser versions.
- [ ] Service worker cache strategy is versioned and documented; update from an older installed build to a new build succeeds without stale/mixed assets.
- [ ] Offline behavior is tested and documented accurately; no unsupported offline claims.
- [ ] Existing local saves, achievements, daily challenge, audio, and gameplay remain intact after update/install.
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` pass.
- [ ] Browser tests cover manifest/service-worker registration and update behavior where practical; provide screenshots / test logs.
- [ ] Physical-device verification is explicitly separated from headless/emulated browser verification.

## Out of scope / future decisions

- Personal vocabulary TXT/CSV/JSON import/export: separate task.
- Cloud backup, account, cross-device sync, leaderboard, friends, messaging: future independent tasks requiring separate approval.
- Capacitor/native packaging: evaluate only if a concrete PWA limitation blocks a valuable requirement.
- Android/iOS native apps and app-store distribution: not current product requirements.

## Implementation notes (P6, 2026-12-03)

- **Manifest**: `public/manifest.webmanifest` — name "remember — Japanese Word Arrows", short_name "remember", `start_url` / `scope` = "/", `display: standalone`, theme/background `#F5ECDD`. Icons: original arrow-motif SVGs (`any` + `maskable`) plus PNG 192 / 512 / maskable-512 and a 180 px apple-touch-icon. The SVGs are committed; the PNGs are binary and delivered separately for upload to `public/icons/`.
- **HTML metadata**: manifest link, SVG favicon, apple-touch-icon, Android/iOS install metadata and description; existing viewport-fit and safe-area padding are unchanged.
- **Service worker** (`public/sw.js`, hand-written, zero new dependencies; registered from `main.ts` only in production builds): versioned shell/runtime caches; network-first navigation; cache-first only for fingerprinted Vite assets; network-first with cached offline fallback for levels, masks, glyphs, audio and icons; activate removes obsolete caches. Other same-origin requests are not cached.
- **Offline scope**: after a first online visit, the app shell loads offline and words already visited online can be set up and played offline (their level/mask/glyph/audio data is in the runtime cache). Words never visited are **not** available offline; there is no full-catalog offline precache.
- **Platform install behavior**: Android Chrome offers install UI when installability criteria are met (HTTPS on Cloudflare). iOS Safari has no install prompt: Share → "Add to Home Screen". Physical-device install checks remain pending; headless Chrome evidence does not substitute for them.
- **Responsive audit result**: home / setup / game at 360 / 375 / 390 / 430 px and desktop showed no horizontal overflow and no sub-32 px touch targets; no layout changes were needed.
