import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCENES, allMetadata, metadataFor } from "../src/app/word-metadata";

/**
 * Sparse metadata overlay (M4b, sparse since M5a review): the overlay
 * stores ONLY hand-curated values. Every overlay key must resolve to a
 * real catalog word; the 12 curated entries are preserved exactly;
 * words without an entry resolve to their own level + defaults; and no
 * default-only records are ever generated for the other 7,799 words.
 */

const load = <T>(path: string): T =>
  JSON.parse(readFileSync(path, "utf8")) as T;
const catalog = (["n1", "n2", "n3", "n4", "n5"] as const).flatMap((lv) =>
  load<{ id: string; level: string }[]>(`data/words/${lv}.json`),
);
const catalogById = new Map(catalog.map((w) => [w.id, w]));
const candidates = load<string[]>("data/words/candidates.json");

const EXPECTED_SCENES: Record<string, string[]> = {
  "n5-0159": ["学校"],
  "n5-0335": ["学校"],
  "n5-0439": ["日常生活"],
  "n5-0559": ["学校"],
  "n5-0413": ["通讯"],
  "n5-0142": ["工作"],
  "n5-0089": ["学校"],
  "n5-0531": ["健康"],
  "n5-0277": ["时间"],
  "n5-0192": ["时间"],
  "n5-0369": ["饮食"],
  "n5-0412": ["交通"],
};

describe("sparse metadata overlay", () => {
  it("contains exactly the 12 curated entries, values preserved", () => {
    expect(allMetadata().size).toBe(12);
    expect([...allMetadata().keys()].sort()).toEqual([...candidates].sort());
    candidates.forEach((id, i) => {
      const meta = allMetadata().get(id);
      expect(meta?.priority, id).toBe(i + 1);
      expect(meta?.scenes, id).toEqual(EXPECTED_SCENES[id]);
    });
  });

  it("every overlay key resolves to a real catalog word", () => {
    for (const id of allMetadata().keys()) {
      expect(catalogById.has(id), id).toBe(true);
    }
  });

  it("stores no default-only records for uncurated words", () => {
    for (const [id, meta] of allMetadata()) {
      expect(meta.priority !== null || meta.scenes.length > 0, id).toBe(true);
    }
    for (const word of catalog) {
      if (!candidates.includes(word.id)) {
        expect(allMetadata().has(word.id), word.id).toBe(false);
      }
    }
  });

  it("uncurated words resolve to their own level plus defaults", () => {
    const n5Word = catalog.find(
      (w) => w.level === "N5" && !candidates.includes(w.id),
    );
    expect(n5Word).toBeDefined();
    expect(metadataFor(n5Word as { id: string; level: string })).toEqual({
      jlptLevel: "N5",
      priority: null,
      scenes: [],
    });
    const n1Word = catalog.find((w) => w.level === "N1");
    expect(n1Word).toBeDefined();
    expect(metadataFor(n1Word as { id: string; level: string })).toEqual({
      jlptLevel: "N1",
      priority: null,
      scenes: [],
    });
    // id + level call form resolves the same way
    expect(metadataFor("n5-0001", "N5")).toEqual({
      jlptLevel: "N5",
      priority: null,
      scenes: [],
    });
  });

  it("curated words resolve with their level and curated values", () => {
    const word = catalogById.get("n5-0159");
    expect(word).toBeDefined();
    expect(metadataFor(word as { id: string; level: string })).toEqual({
      jlptLevel: "N5",
      priority: 1,
      scenes: ["学校"],
    });
    expect(metadataFor("n5-0412", "N5").scenes).toEqual(["交通"]);
  });

  it("overlay values stay inside the controlled vocabularies", () => {
    const priorities: number[] = [];
    for (const meta of allMetadata().values()) {
      for (const scene of meta.scenes) {
        expect(SCENES as readonly string[]).toContain(scene);
      }
      if (meta.priority !== null) priorities.push(meta.priority);
    }
    expect(new Set(priorities).size).toBe(priorities.length);
  });
});
