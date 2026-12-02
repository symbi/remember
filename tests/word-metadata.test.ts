import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCENES, allMetadata, metadataFor } from "../src/app/word-metadata";

/**
 * Word metadata overlay (M4b): referential integrity against the
 * OpenJLPT source list, controlled vocabularies, and honest emptiness —
 * no fabricated priorities or scenes.
 */

const words = JSON.parse(readFileSync("data/words/n5.json", "utf8")) as {
  id: string;
}[];
// M5a: the overlay covers the full N1-N5 catalog; every key must resolve
// to a catalog word (the catalog test pins the exact counts).
const catalogIds = new Set(
  (["n1", "n2", "n3", "n4", "n5"] as const)
    .flatMap(
      (lv) =>
        JSON.parse(readFileSync(`data/words/${lv}.json`, "utf8")) as {
          id: string;
        }[],
    )
    .map((w) => w.id),
);
const candidates = JSON.parse(
  readFileSync("data/words/candidates.json", "utf8"),
) as string[];

describe("word metadata", () => {
  it("covers exactly the full catalog (M5a)", () => {
    expect(allMetadata().size).toBe(catalogIds.size);
    for (const id of allMetadata().keys()) {
      expect(catalogIds.has(id), id).toBe(true);
    }
    for (const word of words) expect(allMetadata().has(word.id)).toBe(true);
  });

  it("every word carries its source list level, nothing more by default", () => {
    for (const word of words) {
      const meta = metadataFor(word.id);
      expect(meta.jlptLevel, word.id).toBe("N5");
      if (!candidates.includes(word.id)) {
        expect(meta.priority, word.id).toBeNull();
        expect(meta.scenes, word.id).toEqual([]);
      }
    }
  });

  it("candidate priorities follow the curated candidate order", () => {
    candidates.forEach((id, i) => {
      expect(metadataFor(id).priority, id).toBe(i + 1);
    });
    // Priorities are a study order, unique and gapless over candidates.
    const priorities = candidates
      .map((id) => metadataFor(id).priority)
      .sort((a, b) => (a ?? 0) - (b ?? 0));
    expect(priorities).toEqual(candidates.map((_, i) => i + 1));
  });

  it("scenes only ever come from the controlled vocabulary", () => {
    for (const [id, meta] of allMetadata()) {
      for (const scene of meta.scenes) {
        expect(SCENES, `${id}: ${scene}`).toContain(scene);
      }
    }
    expect(metadataFor("n5-0159").scenes).toEqual(["学校"]);
    expect(metadataFor("n5-0412").scenes).toEqual(["交通"]);
  });

  it("unknown words get the empty record", () => {
    expect(metadataFor("n9-9999")).toEqual({
      jlptLevel: null,
      priority: null,
      scenes: [],
    });
  });
});
