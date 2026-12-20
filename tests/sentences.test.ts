import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  exampleSentencesFor,
  parseSentenceDataset,
  STARTER_SENTENCES,
} from "../src/app/sentences";
import { PLAYABLE_IDS } from "../src/app/data";

/**
 * Curated "My Sentence" examples: starter-set integrity, dataset
 * parsing, and the guarantee that the old user-created sentence
 * notebook is gone.
 */

const KANA_RE = /^[ぁ-ゖー、。「」『』・…！？\s]+$/u;

describe("starter sentences", () => {
  it("cover the 10 MVP words with ja/kana/en and unique ids", () => {
    expect(STARTER_SENTENCES).toHaveLength(10);
    const ids = new Set(STARTER_SENTENCES.map((s) => s.id));
    expect(ids.size).toBe(10);
    for (const s of STARTER_SENTENCES) {
      expect(PLAYABLE_IDS.has(s.wordId)).toBe(true);
      expect(s.ja.trim()).not.toBe("");
      expect(KANA_RE.test(s.kana)).toBe(true);
      expect(s.en.trim()).not.toBe("");
    }
  });

  it("exampleSentencesFor returns starter, empty for uncurated levels", async () => {
    expect(await exampleSentencesFor("n5-0159")).toHaveLength(1);
    expect(await exampleSentencesFor("n3-unknown")).toEqual([]);
    expect(await exampleSentencesFor("n1-does-not-exist")).toEqual([]);
  });
});

describe("parseSentenceDataset", () => {
  it("parses valid entries and drops malformed ones individually", () => {
    const byWord = parseSentenceDataset({
      schemaVersion: 1,
      level: "N1",
      entries: {
        "n1-a": [
          { id: "s1", ja: "文です。", kana: "ぶんです。", en: "A sentence." },
          { id: "", ja: "x", kana: "x", en: "x" },
          { id: "s2", ja: "", kana: "x", en: "x" },
          "junk",
        ],
        "n1-b": "not-a-list",
        "n1-c": [],
      },
    });
    expect([...byWord.keys()]).toEqual(["n1-a"]);
    expect(byWord.get("n1-a")).toEqual([
      {
        id: "s1",
        wordId: "n1-a",
        ja: "文です。",
        kana: "ぶんです。",
        en: "A sentence.",
      },
    ]);
  });

  it("tolerates garbage roots", () => {
    expect(parseSentenceDataset(null).size).toBe(0);
    expect(parseSentenceDataset("x").size).toBe(0);
    expect(parseSentenceDataset({}).size).toBe(0);
    expect(parseSentenceDataset({ entries: null }).size).toBe(0);
  });

  it("caps a word at three sentences", () => {
    const list = Array.from({ length: 5 }, (_, i) => ({
      id: `s${i}`,
      ja: "文です。",
      kana: "ぶんです。",
      en: "A sentence.",
    }));
    const byWord = parseSentenceDataset({ entries: { "n1-a": list } });
    expect(byWord.get("n1-a")).toHaveLength(3);
  });
});

describe("no user-created sentence notebook remains", () => {
  it("main.ts has no My Sentences page, editor, or custom store", () => {
    const main = readFileSync("src/app/main.ts", "utf8");
    expect(main).not.toContain("My Sentences");
    expect(main).not.toContain("custom-sentences");
    expect(main).not.toContain("showMySentences");
    // Plain-text examples: no visible heading, no card title element.
    expect(main).not.toContain("my-sentence-title");
    // No daily size selector anywhere in the UI.
    expect(main).not.toContain("Per day");
    expect(main).not.toContain("DAILY_SIZES");
  });
});
