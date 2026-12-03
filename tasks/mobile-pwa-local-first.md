# Mobile Web, PWA, and Local-First Personal Vocabulary Direction

> Status: product direction approved; planning only. No implementation authorization is implied by this document.
> Owner decision: 2026-12-03. Keep this work separate from I18.

## Goal

Let colleagues and players use remember comfortably on Android and iPhone as soon as practical, without requiring an app-store installation, account, or cloud service. Preserve one shared TypeScript/Web game core.

## Delivery order

1. Finish and review I18 independently.
2. Audit and improve responsive layouts for common phone widths, Android Chrome, and iOS Safari.
3. Add PWA support: web app manifest, icons, install metadata, standalone launch behavior, and a deliberate service-worker/cache strategy.
4. Verify file-picker behavior on real Android/iOS devices when personal vocabulary import is implemented.
5. Evaluate Capacitor only if PWA/browser limitations block a valuable capability. Do not default to a native rewrite.

## PWA definition and boundaries

PWA (Progressive Web App) is a way to deliver a web application with app-like installation and launch behavior. It remains built from web technologies (HTML, CSS, JavaScript/TypeScript); it is not a programming language or a separate native codebase. A manifest describes the app's name, icons, and launch/display preferences. A service worker can support caching and selected offline behavior, but offline capability must be designed and tested rather than assumed.

## Personal vocabulary data principles

- Local-first: personal lists are stored on the user's device by default.
- Import: support user-selected TXT, CSV, and JSON files, with validation, preview, clear errors, and duplicate handling.
- Export: provide a documented portable format so users can back up and transfer their lists independently (for example via phone Files, computer, email, or another service).
- No mandatory account, cloud database, or network connection for personal vocabulary.
- Keep custom lists separate from the canonical JLPT catalog and its source/licensing records.
- Do not alter progress v2 or existing saves without a separately reviewed migration.
- Do not claim an imported word is playable until its reading, meaning, level/mask, and required audio/asset requirements are satisfied.

## Cloud and social boundary

Cloud backup/sync is not required merely to store a small text vocabulary list. Consider it only if a concrete later feature justifies it, such as automatic multi-device synchronization or social functionality. Any cloud upload of personal vocabulary must be optional, transparent, and separately approved.

Leaderboards, friend activity, and messaging are future independent features. They require their own privacy, security, moderation, anti-abuse, and server-authoritative progress design; they are not part of the initial PWA or import/export scope.

## iOS / Android distribution

- Initial phone access should use responsive web + PWA; no Play Store or App Store listing is required for this route.
- TestFlight is not a prerequisite. Revisit it only if native iOS testing/distribution becomes important enough to justify Apple Developer Program membership and ongoing release work.
- Android APK distribution and Capacitor packaging are later options, not current requirements.

## Acceptance criteria for a future implementation task

- Mobile layouts are usable at representative narrow and wide phone widths, with no horizontal overflow or blocked primary actions.
- PWA manifest, icons, HTTPS, and install/launch behavior are verified on supported browsers.
- Cache/update behavior is documented; stale app versions and failed updates are handled safely.
- Offline claims match actual tested functionality.
- Personal import/export is separately tested on Android and iOS, including malformed files, duplicates, Unicode Japanese text, and round-trip preservation.
- Existing JLPT catalog, progress v2, and user saves remain intact.
- No account/cloud dependency is introduced without a separate approval.

## Scope exclusions

- No changes to I18.
- No forced account, cloud storage, or automatic sync.
- No native rewrite or Capacitor integration unless separately approved.
- No social/leaderboard/messaging implementation.
- No App Store / TestFlight submission as a prerequisite.
