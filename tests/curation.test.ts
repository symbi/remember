import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  allPlayableWords,
  EXCLUDED_WORD_IDS,
  playableWordById,
  playableWordsForLevel,
  PLAYABLE_COUNTS,
} from "../src/app/data";
import { ensureDailyChallenge } from "../src/app/daily";
import { addToPool, emptyStore } from "../src/app/game-store";

/**
 * N1 curation audit + curated sentences (D-025): every N1 playable
 * word has exactly one audit decision, exclusions are explicit and
 * effective, ids are stable, historical records stay resolvable, and
 * every retained word has reviewed example sentences.
 */

interface AuditEntry {
  wordId: string;
  text: string;
  reading: string;
  meaningEn: string;
  decision: "KEEP" | "KEEP_WITH_CONTEXT" | "EXCLUDE" | "MANUAL_REVIEW";
  reason: string;
  confidence: string;
  readingStatus: string;
  usageStatus: string;
  reviewStatus: string;
}

interface SentenceEntry {
  id: string;
  ja: string;
  kana: string;
  en: string;
  targetUsageForm: string;
  reviewStatus: string;
}

const audit = JSON.parse(
  readFileSync("data/curation/n1-word-audit.json", "utf8"),
) as AuditEntry[];
const sentenceData = JSON.parse(
  readFileSync("data/curation/n1-example-sentences.json", "utf8"),
) as {
  schemaVersion: number;
  level: string;
  entries: Record<string, SentenceEntry[]>;
};
const excludedFile = JSON.parse(
  readFileSync("data/curation/excluded-word-ids.json", "utf8"),
) as { excluded: Array<{ wordId: string; reason: string }> };
const index = JSON.parse(
  readFileSync("data/words/playable-index.json", "utf8"),
) as { words: Array<[string, string, string, string, string, string | null]> };

const n1Playable = index.words.filter((w) => w[1] === "N1");
const KANA_RE = /^[ぁ-ゖー、。「」『』・…！？\s]+$/u;

describe("N1 word audit", () => {
  it("covers every N1 playable word exactly once, ids stable", () => {
    expect(audit).toHaveLength(n1Playable.length);
    const auditIds = audit.map((a) => a.wordId);
    expect(new Set(auditIds).size).toBe(audit.length);
    expect(new Set(auditIds)).toEqual(new Set(n1Playable.map((w) => w[0])));
    for (const entry of audit) {
      const src = n1Playable.find((w) => w[0] === entry.wordId);
      expect(entry.text).toBe(src?.[2]);
      expect(entry.reason.trim()).not.toBe("");
      expect(entry.reviewStatus).toBe("reviewed");
    }
  });

  it("exclusion list matches EXCLUDE decisions exactly", () => {
    const auditExcluded = audit
      .filter((a) => a.decision === "EXCLUDE")
      .map((a) => a.wordId)
      .sort();
    const fileExcluded = excludedFile.excluded.map((e) => e.wordId).sort();
    expect(fileExcluded).toEqual(auditExcluded);
    expect([...EXCLUDED_WORD_IDS].sort()).toEqual(auditExcluded);
    for (const e of excludedFile.excluded) {
      expect(e.reason.trim()).not.toBe("");
    }
  });

  it("excluded words never enter active selection but stay resolvable", () => {
    const activeIds = new Set(allPlayableWords().map((w) => w.id));
    const n1Active = playableWordsForLevel("N1");
    for (const id of EXCLUDED_WORD_IDS) {
      expect(activeIds.has(id)).toBe(false);
      expect(n1Active.some((w) => w.id === id)).toBe(false);
      // Historical progress/achievements/saved games keep working.
      expect(playableWordById(id)).toBeDefined();
    }
    expect(PLAYABLE_COUNTS["N1"]).toBe(
      n1Playable.length - EXCLUDED_WORD_IDS.size,
    );
    expect(n1Active).toHaveLength(PLAYABLE_COUNTS["N1"] as number);
  });

  it("a new daily challenge never draws an excluded word from an old pool", () => {
    const excluded = [...EXCLUDED_WORD_IDS];
    expect(excluded.length).toBeGreaterThan(0);
    const store = emptyStore();
    addToPool(store, [...excluded.slice(0, 5), "n5-0159", "n5-0335"], 1);
    const daily = ensureDailyChallenge(store, "2026-12-20", 10, () => 0.5);
    for (const id of daily.wordIds) {
      expect(EXCLUDED_WORD_IDS.has(id)).toBe(false);
    }
    expect(daily.wordIds.sort()).toEqual(["n5-0159", "n5-0335"]);
    // The pool record itself is preserved, not silently deleted.
    expect(Object.keys(store.gamePool)).toHaveLength(7);
  });
});

describe("N1 curated sentences", () => {
  const retained = audit.filter(
    (a) => a.decision === "KEEP" || a.decision === "KEEP_WITH_CONTEXT",
  );
  const notRetained = audit.filter(
    (a) => a.decision === "EXCLUDE" || a.decision === "MANUAL_REVIEW",
  );

  it("every retained word has 1-3 approved sentences; others have none", () => {
    for (const entry of retained) {
      const list = sentenceData.entries[entry.wordId];
      expect(list, entry.text).toBeDefined();
      expect(list?.length).toBeGreaterThanOrEqual(1);
      expect(list?.length).toBeLessThanOrEqual(3);
    }
    for (const entry of notRetained) {
      expect(sentenceData.entries[entry.wordId]).toBeUndefined();
    }
    expect(Object.keys(sentenceData.entries)).toHaveLength(retained.length);
  });

  it("sentences are well-formed, reviewed, and really use the target word", () => {
    const ids = new Set<string>();
    for (const entry of retained) {
      for (const s of sentenceData.entries[entry.wordId] ?? []) {
        expect(ids.has(s.id)).toBe(false);
        ids.add(s.id);
        expect(s.ja.trim()).not.toBe("");
        expect(s.en.trim()).not.toBe("");
        expect(KANA_RE.test(s.kana), `${entry.text}: ${s.kana}`).toBe(true);
        expect(s.ja.includes(s.targetUsageForm)).toBe(true);
        expect(s.reviewStatus).toBe("reviewed");
      }
    }
  });
});
