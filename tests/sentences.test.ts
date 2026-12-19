import { describe, expect, it } from "vitest";
import {
  EXAMPLE_SENTENCES,
  exampleSentencesFor,
  sentenceSpeechText,
} from "../src/app/sentences";
import {
  addCustomSentence,
  CUSTOM_SENTENCES_CORRUPT_KEY,
  CUSTOM_SENTENCES_KEY,
  deleteCustomSentence,
  emptyCustomSentences,
  loadCustomSentences,
  parseCustomSentences,
  saveCustomSentences,
  updateCustomSentence,
} from "../src/app/custom-sentences";
import { PLAYABLE_IDS } from "../src/app/data";
import type { StorageLike } from "../src/app/settings";

/** Example-sentence data integrity + My Sentences local storage. */

class FakeStorage implements StorageLike {
  private map = new Map<string, string>();
  failWrites = false;
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error("quota");
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe("example sentences", () => {
  it("starter set: unique ids, real playable words, honest source", () => {
    const ids = new Set<string>();
    for (const sentence of EXAMPLE_SENTENCES) {
      expect(ids.has(sentence.id)).toBe(false);
      ids.add(sentence.id);
      expect(PLAYABLE_IDS.has(sentence.wordId), sentence.wordId).toBe(true);
      expect(sentence.textJa.trim()).not.toBe("");
      expect(sentence.source).toBe("original");
    }
    // A small starter set only — never claim catalog-wide coverage.
    expect(EXAMPLE_SENTENCES.length).toBeLessThan(100);
  });

  it("words without examples return an empty list", () => {
    expect(exampleSentencesFor("n1-does-not-exist")).toEqual([]);
    expect(exampleSentencesFor("n5-0159")).toHaveLength(1);
  });

  it("kana reading override wins for TTS; original text is kept", () => {
    expect(
      sentenceSpeechText({
        textJa: "学校へ行きます。",
        readingKana: "がっこうへいきます。",
      }),
    ).toBe("がっこうへいきます。");
    expect(sentenceSpeechText({ textJa: "学校へ行きます。" })).toBe(
      "学校へ行きます。",
    );
    expect(sentenceSpeechText({ textJa: "学校。", readingKana: "  " })).toBe(
      "学校。",
    );
  });
});

describe("My Sentences storage", () => {
  it("add / edit / delete round-trips through localStorage", () => {
    const storage = new FakeStorage();
    const data = emptyCustomSentences();
    const added = addCustomSentence(
      data,
      { textJa: "明日は雨です。", meaningEn: "It will rain tomorrow." },
      1000,
      "id-1",
    );
    expect(added?.id).toBe("id-1");
    addCustomSentence(data, { textJa: "二つ目。" }, 2000, "id-2");
    // Newest first.
    expect(data.sentences.map((s) => s.id)).toEqual(["id-2", "id-1"]);
    expect(saveCustomSentences(data, storage)).toBe(true);

    const loaded = loadCustomSentences(storage);
    expect(loaded.sentences).toHaveLength(2);
    expect(loaded.sentences[1]?.meaningEn).toBe("It will rain tomorrow.");

    expect(
      updateCustomSentence(
        loaded,
        "id-1",
        { textJa: "明日は晴れです。", readingKana: "あしたははれです。" },
        3000,
      ),
    ).toBe(true);
    const edited = loaded.sentences.find((s) => s.id === "id-1");
    expect(edited?.textJa).toBe("明日は晴れです。");
    expect(edited?.readingKana).toBe("あしたははれです。");
    // Clearing the meaning removes it; createdAt is preserved.
    expect(edited?.meaningEn).toBeUndefined();
    expect(edited?.createdAt).toBe(1000);
    expect(edited?.updatedAt).toBe(3000);

    expect(deleteCustomSentence(loaded, "id-2")).toBe(true);
    expect(deleteCustomSentence(loaded, "id-2")).toBe(false);
    expect(loaded.sentences).toHaveLength(1);
  });

  it("empty input is rejected without touching existing sentences", () => {
    const data = emptyCustomSentences();
    expect(addCustomSentence(data, { textJa: "   " }, 1)).toBeNull();
    expect(data.sentences).toHaveLength(0);
    addCustomSentence(data, { textJa: "文。" }, 2, "id-1");
    expect(updateCustomSentence(data, "id-1", { textJa: "" }, 3)).toBe(false);
    expect(data.sentences[0]?.textJa).toBe("文。");
    expect(updateCustomSentence(data, "missing", { textJa: "文。" }, 3)).toBe(
      false,
    );
  });

  it("reading speed persists with the sentences", () => {
    const storage = new FakeStorage();
    const data = emptyCustomSentences();
    data.rate = "slow";
    saveCustomSentences(data, storage);
    expect(loadCustomSentences(storage).rate).toBe("slow");
    // Unknown rates degrade to normal.
    storage.setItem(
      CUSTOM_SENTENCES_KEY,
      JSON.stringify({ v: 1, rate: "ludicrous", sentences: [] }),
    );
    expect(loadCustomSentences(storage).rate).toBe("normal");
  });

  it("malformed entries are dropped one by one, good ones survive", () => {
    const raw = JSON.stringify({
      v: 1,
      rate: "fast",
      sentences: [
        { id: "ok", textJa: "大丈夫。", createdAt: 5 },
        { id: "", textJa: "no id", createdAt: 5 },
        { id: "no-text", textJa: "  ", createdAt: 5 },
        { id: "no-date", textJa: "文。" },
        "garbage",
        null,
        { id: "ok", textJa: "duplicate id", createdAt: 6 },
        { id: "ok-2", textJa: "二つ目。", createdAt: 7, updatedAt: "bad" },
      ],
    });
    const parsed = parseCustomSentences(raw);
    expect(parsed?.sentences.map((s) => s.id)).toEqual(["ok", "ok-2"]);
    expect(parsed?.sentences[1]?.updatedAt).toBe(7);
    expect(parsed?.rate).toBe("fast");
  });

  it("unparseable payload is backed up before being replaced", () => {
    const storage = new FakeStorage();
    storage.setItem(CUSTOM_SENTENCES_KEY, "{not json");
    const loaded = loadCustomSentences(storage);
    expect(loaded.sentences).toEqual([]);
    expect(storage.getItem(CUSTOM_SENTENCES_CORRUPT_KEY)).toBe("{not json");
    // The live key now holds a valid empty store.
    expect(
      parseCustomSentences(storage.getItem(CUSTOM_SENTENCES_KEY)),
    ).not.toBeNull();
  });

  it("when the backup write fails the corrupt payload is left untouched", () => {
    const storage = new FakeStorage();
    storage.setItem(CUSTOM_SENTENCES_KEY, "{not json");
    storage.failWrites = true;
    const loaded = loadCustomSentences(storage);
    expect(loaded.sentences).toEqual([]);
    expect(storage.getItem(CUSTOM_SENTENCES_KEY)).toBe("{not json");
    expect(saveCustomSentences(loaded, storage)).toBe(false);
  });

  it("no storage at all: empty store, save reports false, no throw", () => {
    expect(loadCustomSentences(null).sentences).toEqual([]);
    expect(saveCustomSentences(emptyCustomSentences(), null)).toBe(false);
    expect(parseCustomSentences(null)).toBeNull();
    expect(parseCustomSentences("[]")).toBeNull();
    expect(parseCustomSentences('{"v":2,"sentences":[]}')).toBeNull();
  });
});
