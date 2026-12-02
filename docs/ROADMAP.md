# remember — Product Roadmap

> Last updated: 2026-12-02. This is the product-level roadmap; implementation details and acceptance criteria live in `tasks/`. The core arrow-puzzle rules remain governed by `docs/DESIGN.md`.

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
| M6 | English UI + minimal UX | Translate all player-facing UI to English; remove unnecessary explanatory copy and redundant information; simplify hierarchy and flows; preserve all existing features and data | **Next** |
| M7 | Core gameplay and release readiness | Audit real gameplay across all five levels; verify level/seed variety, audio behavior, save continuity, responsive behavior, production deployment, and Android Chrome / iOS Safari device checks | **After M6** |
| M8 | Game-world visual redesign | Explore a world map, themed regions for N5–N1, level paths/unlocks, visual rewards, and richer celebration. Design and prototype before committing to a large implementation | **Later; deliberately deferred** |

## M6 delivery definition

M6 is not a rewrite and not a new game system. It is a focused presentation and UX pass:
1. Every player-facing interface string is English, including home, level selection, library, daily challenge, achievements, gameplay overlays, settings/about, empty states, confirmations, errors, and accessibility labels.
2. Japanese vocabulary text and readings remain Japanese; meanings are English. Do not translate Japanese learning content into English or replace it with romanization.
3. Remove long explanations, repeated headings, redundant counts, and unnecessary helper text. Keep only information needed to choose, start, play, understand the result, or recover from an error.
4. Use short, consistent labels and a clear primary action on each screen.
5. Preserve all current functionality, arrow mechanics, audio behavior, local save data, daily snapshot rules, achievement decisions, and navigation.
6. Do not introduce a world map, new progression mechanics, accounts, cloud sync, leaderboards, social features, or new learning algorithms in M6.

## M7 release-readiness definition

M7 focuses on evidence, not speculative feature expansion:
- Validate representative gameplay and level loading across N1–N5 and confirm the published playable catalog remains accurate.
- Check repeated play / seed selection behavior and detect obvious repetition or broken level references.
- Complete real-device audio checks on Android Chrome and iOS Safari.
- Verify save migration and continuity with existing M5c data.
- Verify production deployment and the main user journeys on the deployed site.
- Record unresolved platform limitations honestly; do not mark untested devices as passed.

## M8 visual direction (future)

The desired direction is a Japanese-learning adventure world, not a dashboard:
- A world map with distinct N5–N1 regions or islands.
- A visible path through levels and a sense of exploration/unlocking.
- Compact level cards, stars/badges, satisfying completion feedback, and tasteful animation.
- The arrow puzzle remains the central activity inside each level.

M8 is intentionally not specified as a final UI yet. First complete M6 and M7, then use references / a small prototype and product-owner feedback to define a separate implementation task. Do not let map work delay core functionality.

## Current release facts

- M5b: 105 playable words per JLPT reference level, 525 total.
- M5c: merged in PR #14; game library, daily challenge, post-clear choice, achievements, and v1→v2 save migration.
- The app uses local browser storage; cross-device/cloud sync is not currently part of the plan.
- Remaining release checks include production verification and real-device audio checks. See `docs/STATUS.md`.
