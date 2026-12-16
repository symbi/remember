import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { romajiOf } from "../src/app/romaji";

describe("romajiOf", () => {
  it("converts basic readings", () => {
    expect(romajiOf("がっこう")).toBe("gakkou");
    expect(romajiOf("せんせい")).toBe("sensei");
    expect(romajiOf("でんしゃ")).toBe("densha");
    expect(romajiOf("としょかん")).toBe("toshokan");
    expect(romajiOf("りゅうがく")).toBe("ryuugaku");
    expect(romajiOf("ちょっと")).toBe("chotto");
    expect(romajiOf("いっしょ")).toBe("issho");
    expect(romajiOf("まっちゃ")).toBe("matcha");
    expect(romajiOf("ずっと")).toBe("zutto");
    expect(romajiOf("しんぶん")).toBe("shinbun");
    expect(romajiOf("かんい")).toBe("kan'i");
    expect(romajiOf("でんわ")).toBe("denwa");
    expect(romajiOf("を")).toBe("o");
    expect(romajiOf("づけ")).toBe("zuke");
  });

  it("converts katakana and long-vowel marks", () => {
    expect(romajiOf("コーヒー")).toBe("koohii");
    expect(romajiOf("テレビ")).toBe("terebi");
    expect(romajiOf("パーティー")).toBe("paatii");
    expect(romajiOf("チェック")).toBe("chekku");
  });

  it("every playable word's reading converts to plain romaji", () => {
    const index = JSON.parse(
      readFileSync("data/words/playable-index.json", "utf8"),
    ) as { words: [string, string, string, string, string, unknown][] };
    expect(index.words.length).toBeGreaterThan(6000);
    for (const [, , , reading] of index.words) {
      const romaji = romajiOf(reading);
      expect(romaji, reading).toMatch(/^[a-z']+$/);
    }
  });
});
