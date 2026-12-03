# P6 — Responsive Mobile Web + Installable PWA

> Status: **approved for implementation now, stacked on I18; merge only after I18**. Product decision: 2026-12-03.
> This is an implementation task, not a native-app project. Use the existing Web/TypeScript codebase.

## Goal

Make remember comfortable to use from Android and iPhone immediately through the existing website, and let users install it to their home screen / launch it in an app-like standalone window. PWA is the chosen mobile delivery form for the current product requirements.

## Prerequisite and branch boundaries

- Implementation may start now on a separate branch based on the current `feature/adjustable-arrow-difficulty` (I18 PR #20) head, so PWA work can proceed without waiting idle.
- Open the PWA PR against `feature/adjustable-arrow-difficulty`, not `main`; this makes it an explicitly stacked, independently reviewable PR. After I18 is merged, retarget/rebase the PWA PR onto the updated `main`.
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
   - Decide and document a minimal, safe caching strategy compatible with the current Vite + Cloudflare static deployment.
   - Version caches; remove obsolete caches; avoid caching personalized or mutable data incorrectly.
   - Ensure a new deployment can update the installed app safely and avoid mixed old HTML/new asset states.
   - Offline support must be conservative and evidence-based. Do not claim every feature works offline unless tested. If full offline play is not safe, clearly state what is and is not available offline.
   - Do not introduce unnecessary runtime dependencies or a complex offline data layer.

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
