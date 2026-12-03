# remember — Product Roadmap

> Last updated: 2026-12-03. This is the product-level roadmap; implementation details and acceptance criteria live in `tasks/`. The core arrow-puzzle rules remain governed by `docs/DESIGN.md`.

## Product direction

**remember is an English-first Japanese vocabulary puzzle adventure game.**

The game is the product; vocabulary learning should happen naturally through play. The interface should feel like a polished, welcoming game rather than a vocabulary-management dashboard.

Principles:
- **Play first:** make the next action obvious; do not make players read instructions before playing.
- **English UI:** all navigation, controls, labels, feedback, settings, and system messages are in English. Japanese words and readings remain Japanese; vocabulary meanings are English.
- **Minimal words:** use the fewest words needed. Prefer familiar short labels, icons with clear affordances, and visual progress over explanatory paragraphs or redundant statistics.
- **Game feel:** bright, friendly, colorful, responsive, and rewarding. Avoid dense tables, admin-style panels, and academic terminology in player-facing screens.
- **Protect the core:** do not change arrow-puzzle rules, validated level data, audio licensing, or save semantics unless a separately approved task explicitly requires it.
- **Ship core value before decoration:** finish usability, playable content, persistence, and release checks before investing in a large world-map redesign.

## Roadmap

| Phase | Focus | Scope | Priority / status |
|---|---|---|---|
| M0–M5 | Core game and learning loop | Arrow puzzle, audio, N1–N5 catalog, 525 validated playable words, game library, daily challenge, achievements, save migration | **Completed / merged** |
| M6 | English UI + minimal UX | Translate all player-facing UI to English; remove unnecessary explanatory copy and redundant information; simplify hierarchy and flows; preserve all existing features and data | **Completed / merged (PR #16)** |
| M7 | Core gameplay and release readiness | Audit real gameplay across all five levels; verify level/seed variety, audio behavior, save continuity, responsive behavior, production deployment, and Android Chrome / iOS Safari device checks | **Completed / merged (PR #19)** |
| I18 | Adjustable arrow difficulty (Issue #18) | Pre-game setup screen with a continuous 0–100 difficulty slider; deterministic runtime generation (generate → validate → solver replay) in a Web Worker with verified fallback; global default difficulty in settings; KanjiVG stroke-order audit as a separate sub-phase (no integration until verified) | **Current phase** |
| P6 | Responsive mobile web + installable PWA | Make the existing web game work well on phone screens; add manifest/icons/install experience and carefully scoped offline/cache behavior. Keep one shared TypeScript/Web codebase. | **Approved; implement immediately after I18 merges (separate PR)** |
| P2 | Local-first Custom Vocabulary | Import TXT/CSV/JSON and export portable user-owned lists; keep custom vocabulary separate from JLPT catalog and existing progress. No mandatory account/cloud. | **Planned; separate task** |
| M8 | Game-world visual redesign | Explore a world map, themed regions for N5–N1, level paths/unlocks, visual rewards, and richer celebration. Design and prototype before committing to a large implementation | **Later; deliberately deferred** |

## M6 delivery definition

M6 was a focused presentation and UX pass, not a rewrite or new game system:
1. Player-facing shell translated to concise English, including home, level selection, library, daily challenge, achievements, gameplay overlays, About, empty states, and accessibility labels.
2. Japanese vocabulary text and readings remain Japanese; meanings are English.
3. Explanatory paragraphs, repeated headings, redundant counts, and unnecessary helper text were removed where they did not support a player decision.
4. Existing functionality, arrow mechanics, audio behavior, local save data, daily snapshot rules, achievement decisions, and navigation were preserved.
5. M6 merged in PR #16 at main commit `abd725b1259ceb2ff4c4c430387aeda48b5d4af5`. The PR head CI passed; the post-merge GitHub Actions CI run #164 passed. Cloudflare PR Preview was confirmed; production deployment still requires separate verification in M7.

## M7 release-readiness definition

M7 focuses on evidence, not speculative feature expansion:
- Validate representative gameplay and level loading across N1–N5 and confirm the published playable catalog remains accurate.
- Check repeated play / seed selection behavior and detect obvious repetition or broken level references.
- Complete real-device audio checks on Android Chrome and iOS Safari. Automated browser checks do not count as physical-device verification.
- Verify save migration and continuity with existing M5c data without touching the product owner's real local storage.
- Verify the actual production deployment and the main user journeys on the deployed site; do not substitute a PR Preview URL for the production URL.
- Record unresolved platform limitations honestly; do not mark untested devices as passed.
- Detailed scope and acceptance criteria: `tasks/M7-core-gameplay-release-readiness.md`.

## M8 visual direction (future)

The desired direction is a Japanese-learning adventure world, not a dashboard:
- A world map with distinct N5–N1 regions or islands.
- A visible path through levels and a sense of exploration/unlocking.
- Compact level cards, stars/badges, satisfying completion feedback, and tasteful animation.
- The arrow puzzle remains the central activity inside each level.

M8 is intentionally not specified as a final UI yet. Complete M7 first, then use references / a small prototype and product-owner feedback to define a separate implementation task. Do not let map work delay core functionality.

## Current release facts

- M5b baseline: 105 playable words per JLPT reference level, 525 total; M7 must recompute this from the repository assets.
- M5c: merged in PR #14; game library, daily challenge, post-clear choice, achievements, and v1→v2 save migration.
- M6: merged in PR #16; English-first minimal UI.
- The app uses local browser storage. Personal vocabulary is planned as local-first and portable through import/export (TXT/CSV/JSON); cross-device cloud sync is optional, not required.
- Outstanding release checks: production verification and real-device audio checks. See `docs/STATUS.md`.


## Product ideas and future feature sequence

The durable idea register is `docs/PRODUCT-IDEAS.md`. These items are intentionally separate from active implementation and must each receive their own task scope and PR:

1. **P1 — Vocabulary readability:** enlarge and emphasize English meanings; present Japanese reading/furigana clearly; add Romaji for English-first learners. Keep the play screen compact and responsive.
2. **P2 — Custom Vocabulary:** allow users to import their own word lists (initially CSV/JSON, format to be specified). Keep custom words separate from the canonical JLPT catalog and existing progress v2; only call a word playable when required assets and validation exist.
3. **P3 — Meaning images research:** compare image APIs for relevance, licensing, attribution, quotas, pricing, caching/hotlinking rules, reliability, and architecture. Research only until a provider and terms are approved; do not assume URLs are permanent or freely cacheable.
4. **M8 — Adventure-world direction:** prototype N5–N1 regions, map paths, unlocks, rewards, and celebrations after I18 and focused usability work.
5. **Future farming mode:** preserve the idea of planting/growing vegetables by completing authentic character strokes in correct order, with pronunciation feedback. This is a separate game mode and is gated on a verified stroke-data-to-board mapping and ordered interaction prototype; never infer real stroke order from generated arrows or glyph masks.

**Recommended sequence:** I18 → vocabulary readability → Custom Vocabulary → image-provider research/decision → M8 prototype → farming-mode technical prototype (research may happen earlier, but no production implementation before the stroke-order gate). No item above is silently included in I18.


## Mobile, PWA, and personal-data direction

- **Immediate sequence:** finish/review I18 first; then implement P6 as a dedicated responsive mobile web + installable PWA task. The product owner has approved this as the next implementation; it must remain a separate PR from I18.
- **PWA meaning:** a Progressive Web App is still a web application built with HTML/CSS/JavaScript/TypeScript. A web manifest, suitable icons, HTTPS, and (where appropriate) a service worker let supported browsers offer home-screen installation, app-like launch behavior, and selected caching/offline capabilities. It is not a programming language and does not automatically make every feature offline-capable.
- **Personal vocabulary:** local-first by default. Users should be able to import files from their phone/computer and export portable backups (TXT/CSV/JSON), then transfer them themselves by Files, email, or another service. Do not require registration or cloud storage.
- **Cloud:** optional future capability only when justified by automatic multi-device sync, social features, or another concrete benefit. Any upload of personal vocabulary requires a separate explicit product decision and transparent user control.
- **Distribution decision:** PWA is the chosen initial mobile product, not merely a prototype or temporary demo. Do not build separate Android/iOS apps now. Capacitor is an optional future packaging bridge only if a concrete PWA limitation appears; native store distribution is conditional, not a roadmap commitment.
- **Social features:** leaderboards, friend activity, and messaging remain future separate product work; evaluate privacy, moderation, and server-side integrity independently.
- PWA implementation scope and acceptance criteria: `tasks/PWA-mobile-web.md`. Local-first personal-data principles and future custom vocabulary scope: `tasks/mobile-pwa-local-first.md`.
