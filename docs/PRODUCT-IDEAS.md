# Product Ideas & Future Feature Backlog

> Last updated: 2026-12-03. This is the durable product-owner idea register for remember. Ideas here are intentionally separated from active implementation tasks. Each item needs its own scope, acceptance criteria, source/license review where applicable, and independent PR. Do not silently pull future ideas into the active I18 task.

## Product vision

remember should grow from an English-first Japanese vocabulary puzzle into a welcoming Japanese-learning adventure. The puzzle remains the core activity, but players should immediately understand what a word means, how to read it, and why they are playing it. Future modes may connect learning with exploration, collecting, and creation.

## Prioritized backlog

### P1 — Make vocabulary meaning and reading immediately legible

**Problem / feedback:** The current English meaning is too small compared with the puzzle and arrow area, so players may not notice it. Japanese vocabulary also needs a clearer reading aid for English-speaking learners.

**Desired direction:**
- Give the English meaning a much stronger visual hierarchy and substantially more readable size.
- Show the Japanese word clearly.
- Where applicable, show furigana above kanji; preserve kana readings for words without kanji.
- Add Romaji below the Japanese word/reading as a pronunciation bridge for English-first beginners.
- Keep the gameplay screen compact and game-like; do not turn it into a vocabulary dashboard.
- Keep all player-facing interface labels in English.

**Separate task required:** Define exact typography, placement, responsive behavior, furigana source/format, Romaji convention, accessibility, and whether the meaning appears during play, setup, or both. Avoid duplicating the same information in multiple places.

### P2 — Custom Vocabulary import/export (local-first)

**Product decision:** Players can bring in Japanese words they personally want to learn. Personal vocabulary is local-first and user-controlled; cloud storage, accounts, and automatic sync are not prerequisites.

**Initial MVP direction (to be specified in its own task):**
- Import user-owned word lists from TXT, CSV, or JSON files selected through the device's normal file picker; consider manual single-word entry as a lightweight companion.
- Export lists in a documented portable format (at minimum JSON; CSV/TXT where the data can be represented without loss), so users can back up, email, transfer, and import them on another device.
- Validate required fields and report row-level errors clearly; preview changes before committing an import.
- Support list naming, editing/deletion, re-import/update behavior, and explicit duplicate handling.
- Keep custom vocabulary separate from the canonical JLPT catalog and its source/licensing records.
- Reuse the existing puzzle pipeline only when a word has the required reading, meaning, mask/level, and audio capabilities. Missing assets must be explicit; never fabricate audio or claim a word is fully playable when it is not.
- Store personal lists and related local progress on-device by default. Do not require an account, cloud database, or network connection for core personal-list use.
- Preserve data portability: users must be able to export their vocabulary without relying on our service.
- Do not change progress v2 or existing user saves without a separately reviewed migration plan.

**Cloud boundary:** Cloud backup/sync may be considered later only for a demonstrated benefit (for example, automatic multi-device sync or social features that genuinely require server-side data). It must be optional, clearly explained, and separately approved. Do not upload personal vocabulary merely to store it.

**Open design questions for the task:** canonical TXT/CSV/JSON schemas, optional Romaji/furigana, audio source or user-supplied audio, word-level validation, list editing/deletion/export, storage limits, and how custom words appear in the game library.

### P3 — Dynamic vocabulary meaning images (research first)

**Product idea:** Explore whether a suitable image can be fetched dynamically for a word's English meaning without storing image binaries in the database.

**Research deliverable before implementation:**
- Compare candidate image APIs/providers and their Japanese/English query quality.
- Verify commercial/use rights, attribution obligations, hotlinking rules, caching rules, and whether thumbnails or derived assets may be retained.
- Compare free-tier quotas, rate limits, pricing, API-key restrictions, CORS/browser access, and backend-proxy requirements.
- Evaluate reliability, latency, inappropriate/misleading image risk, and fallback behavior.
- Prefer storing only a stable provider asset ID / URL and attribution metadata if the provider's terms permit it; do not assume a URL can be cached indefinitely or that a remote URL is permanent.
- Decide whether image lookup is on-demand, pre-fetched, or user-triggered. No provider or architecture is approved yet.

**Gate:** Produce a short comparison and recommendation with source links and a licensing/terms checklist. Do not implement or persist image URLs until the provider terms and product behavior are approved.

### P4 — Adventure-world visual direction

**Product idea:** Make the overall experience feel more like an adventure game and less like a plain utility page.

**Desired exploration:**
- World map with distinct N5–N1 regions.
- Paths, exploration, unlocks, level milestones, rewards, and satisfying celebrations.
- Keep the arrow puzzle as the central activity inside each level.
- Prototype the visual direction and review it before a broad redesign.

This belongs to M8 and should follow completion of I18 and the smaller usability improvements. Avoid a large redesign before the core loop is stable.

### P5 — Future farming / vegetable-growing mode based on authentic stroke order

**User idea to preserve:** A separate farming game mode in which players plant or grow vegetables by drawing/clearing the strokes of a Japanese character in the correct real stroke order. Each successful planting/stroke action can play the word's pronunciation, connecting writing, reading, and sound.

**Important constraints:**
- This is a future game-mode concept, not part of I18 and not approved for immediate implementation.
- It depends on authentic, verifiable stroke-order data and a validated mapping to the game's board representation.
- KanjiVG audit currently confirms source availability for the current playable character set, but does **not** establish that SVG strokes can be faithfully mapped to the 40×36 grid or that current puzzle mechanics enforce authentic stroke order.
- Do not infer stroke order from glyph masks, random paths, or ordinary generated arrows.
- Before implementation, build a separate technical prototype: SVG parsing, path direction/order, geometric mapping, collision/continuity checks, character-level pass/fail coverage, licensing/attribution, and performance.
- The game mode must enforce the intended stroke sequence; simply displaying all stroke arrows simultaneously is not sufficient.
- Explore vegetable growth/planting feedback and pronunciation playback as a separate interaction design.

**Gate:** Only proceed to a playable farming prototype after the stroke-data mapping and ordered-interaction proof both pass. Until then, describe this as an idea, not a delivered capability.

### P6 — Mobile web / PWA access

**Product decision:** Make the existing web game comfortable to use on phones, then make it installable as a Progressive Web App (PWA). PWA is a web-app delivery approach, not a new programming language or a separate native rewrite.

**Desired direction:**
- Responsive mobile layouts for Android Chrome and iOS Safari.
- Install/add-to-home-screen experience with app name, icons, launch behavior, and appropriate standalone presentation.
- Define offline/cache behavior deliberately; do not promise full offline play until assets, storage, and update behavior are tested.
- Preserve the same TypeScript/Web game core across desktop and mobile.
- Test phone file import for personal vocabulary on both Android and iOS.
- Native packaging with Capacitor may be evaluated later if browser/PWA capabilities are insufficient; do not start a Flutter/native rewrite by default.
- App-store/TestFlight distribution is not a prerequisite for early mobile use. Revisit iOS TestFlight only if its paid Apple Developer membership and review process are justified.

## Suggested delivery order

1. Finish I18 Adjustable Arrow Difficulty and submit its independent PR for review.
2. Deliver P1 vocabulary readability (meaning hierarchy, furigana/reading, Romaji) as a focused UX task.
2. **P6 — Responsive mobile web + installable PWA** as the next implementation after I18 is merged/reviewed, so colleagues can use the game from phone browsers and add it to the home screen without app-store installation.
3. Deliver P1 vocabulary readability (meaning hierarchy, furigana/reading, Romaji) as a focused UX task.
4. Define and implement P2 Custom Vocabulary import/export as its own local-first feature; test phone file pickers as part of it.
5. Complete P3 image-provider research and decide whether any provider is suitable.
6. Prototype M8 adventure-world direction.
7. Treat P5 farming as a research/prototype track gated by authentic stroke-order validation; it may proceed in parallel as research only, not as production implementation.

## Cross-cutting guardrails

- One feature/task = one branch = one PR; no unrelated scope mixing.
- Do not merge PRs or deploy Production without explicit product-owner authorization.
- Preserve arrow-puzzle rules, existing saves, progress v2, and the local-first architecture unless a separate approved task explicitly changes them. Personal vocabulary remains local-first and exportable; cloud backup/sync is optional and requires a separate product decision.
- Third-party assets/data require source, version, rights, attribution, and license review before integration.
- Clearly distinguish verified facts, research assumptions, prototypes, and shipped behavior.
