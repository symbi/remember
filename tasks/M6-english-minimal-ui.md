# M6 — English UI & Minimal UX

Status: Completed and merged (PR #16, Squash merge, 2026-12-03).
Main merge commit: `abd725b1259ceb2ff4c4c430387aeda48b5d4af5`.
Depends on: M5c merged (PR #14).
Roadmap: `docs/ROADMAP.md`.
Product direction: `docs/PRODUCT-EXPERIENCE.md`.
Core rules: `docs/DESIGN.md`.

Core rules: `docs/DESIGN.md`.

## Goal

Turn the existing product into an **English-first, low-text Japanese vocabulary puzzle game** that colleagues who do not read Chinese can use immediately.

This is a focused UI/content and interaction simplification task. It is not a visual world-map redesign and must not change game mechanics or learning/save semantics.

## Product rules

1. **English UI everywhere.** All player-facing labels, navigation, buttons, dialogs, tooltips, status messages, empty states, error messages, settings/about content, and accessible names must be English.
2. **Keep learning content Japanese.** Japanese vocabulary and kana readings remain unchanged. Meanings shown to players must be English. Do not romanize Japanese as a replacement.
3. **Use fewer words.** Remove explanatory paragraphs, duplicated headings, repeated metadata, verbose helper text, academic labels, and statistics that do not help the next action.
4. **Play-first hierarchy.** Each screen should have one obvious primary action. Use concise labels, clear spacing, and visual progress. Do not replace text with ambiguous icons.
5. **Consistency.** Use a small, consistent vocabulary for actions and destinations (for example: Play, Continue, Add, Remove, Library, Daily, Achievements, Remembered).
6. **Preserve accessibility.** Visible copy can be concise, but buttons and controls still need meaningful English accessible names; do not remove labels needed by screen readers.
7. **No feature regression.** Preserve existing flows and state behavior exactly.

## Screen-by-screen scope

- **Home:** concise English title and clear entry points for Daily, Library, Achievements, and levels. Keep only useful progress and counts. Remove paragraphs explaining how the app works.
- **Daily challenge:** concise challenge title, progress, size selector (5 / 10 / 20), and clear Play / Continue / Restart actions. Avoid explanatory text about snapshots or pool rules.
- **Level selection / level detail:** English level names and concise actions. Preserve N1–N5 identity and the actual playable counts; do not imply catalog words are playable.
- **Game board:** retain Japanese word and reading; show English meaning. Keep only essential game feedback and controls.
- **Clear/result overlay:** concise word, reading, English meaning, and three explicit choices preserving current semantics: continue practice, mark remembered, decide later. Do not silently change which action archives a word.
- **Library:** concise add/remove/start actions; simplify explanatory copy and redundant counters while preserving selection and search functionality.
- **Achievements:** concise collection presentation and restore actions; preserve dates, level grouping, and restore behavior where useful.
- **Settings/about/help/errors/empty states:** translate all player-facing copy to English and shorten it. Keep essential licensing, data-storage, and safety information; do not remove legally or operationally required disclosures merely to reduce text.

## Required implementation workflow

1. Read `AGENTS.md`, `docs/STATUS.md`, `docs/ROADMAP.md`, `docs/PRODUCT-EXPERIENCE.md`, `docs/DESIGN.md`, and `docs/REVIEW-CHECKLIST.md`.
2. Audit all user-visible strings in source, templates, data-driven UI labels, accessibility attributes, and tests. Search for Chinese text and classify it:
   - player-facing UI → translate to concise English;
   - Japanese vocabulary / reading → preserve;
   - internal developer documentation / task files → keep Chinese;
   - third-party attribution / legal text → preserve meaning and required attribution, translate only where appropriate.
3. Implement the smallest coherent change. Avoid broad refactors and dependency additions.
4. Add/update tests that assert key screens and interaction states render in English and that important existing flows remain intact.
5. Run typecheck, lint, full tests, and production build.
6. Use browser automation / screenshots at desktop and mobile widths to inspect every main screen and key states (home, daily, level, game, win overlay, library, achievements, empty/error states).
7. Update task status and PR description with evidence. Do not claim iOS Safari or real-device audio was tested unless it actually was.

## Acceptance criteria

- [ ] No Chinese remains in player-facing UI, including dialogs, errors, empty states, accessibility labels, and hidden menus. Japanese vocabulary/readings remain Japanese.
- [ ] All vocabulary meanings presented to players are English; identify any missing or unreliable English meanings instead of inventing translations.
- [ ] Home, Daily, Library, Achievements, level selection, game, and win overlay use concise English copy.
- [ ] Explanatory paragraphs and redundant metadata are removed where they do not support a player decision.
- [ ] Every screen has a clear primary action and controls remain understandable without long instructions.
- [ ] Screen-reader labels remain meaningful English; icon-only controls are not left ambiguous.
- [ ] Daily challenge 5/10/20, local date snapshot, explicit reroll, and completion tracking behave exactly as before.
- [ ] Library membership, playable-only restrictions, selection/search, and add/remove/start flows behave exactly as before.
- [ ] Clear choices preserve existing behavior: only explicit “remembered” action archives; “later” does not.
- [ ] Achievement restore and v2 save persistence/migration remain unchanged.
- [ ] Arrow puzzle rules, level assets, audio assets/licensing, and local-only storage model are unchanged.
- [ ] Tests, typecheck, lint, and production build pass.
- [ ] Desktop and mobile browser screenshots/evidence are included in the PR.
- [ ] PR clearly lists any untranslated or missing-meaning exceptions and any device checks not performed.

## Explicitly out of scope

- World map, islands, adventure routes, unlock trees, new level progression, stars/rewards systems, or major visual redesign.
- New game mechanics or changes to arrow puzzle rules / solver / level generation.
- New accounts, server backend, cloud sync, leaderboards, social features.
- Spaced repetition, AI tutoring, or new learning algorithms.
- Replacing licensed audio or changing audio source/voice.
- Changing save schema or migration behavior unless a regression is discovered; report it instead of silently redesigning it.

## PR requirements

- One branch and one PR for M6.
- PR title should start with `M6:`.
- Include a concise before/after summary and screenshots for desktop and mobile.
- Include audit evidence for remaining Chinese strings (must be classified as non-player-facing or Japanese learning content).
- Include test/typecheck/lint/build results.
- Do not merge the PR; wait for product-owner review.
