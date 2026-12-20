/**
 * Curated contextual example sentences ("My Sentence").
 *
 * Learning philosophy (D-025): a word is remembered through real
 * usage, so each retained vocabulary item carries 1-3 original
 * example sentences with a complete hiragana reading and an English
 * translation. Sentences are an overlay keyed by wordId, stored as
 * static project data separate from the OpenJLPT catalog; there is
 * no runtime LLM call and no user-created sentence notebook.
 *
 * The N1 dataset (data/curation/n1-example-sentences.json, prepared
 * and independently reviewed during development) is lazy-loaded as
 * its own chunk only when an N1 game opens, so it never inflates the
 * initial bundle. The 10 historical MVP words keep a small inline
 * starter set. Words without curated sentences (excluded, manual
 * review, or levels not yet curated) simply show no section — never
 * a placeholder.
 *
 * Playback reads `ja` (the original sentence), never `kana`; the
 * hiragana line is a reading aid only.
 */

export interface ExampleSentence {
  id: string;
  wordId: string;
  /** Japanese sentence as normally written (with kanji). */
  ja: string;
  /** Complete hiragana reading of the whole sentence. */
  kana: string;
  /** Natural English translation. */
  en: string;
}

/** Inline starter set for the 10 historical MVP words (original text). */
export const STARTER_SENTENCES: readonly ExampleSentence[] = [
  {
    id: "ex-n5-0159-1",
    wordId: "n5-0159",
    ja: "私は毎日学校へ行きます。",
    kana: "わたしはまいにちがっこうへいきます。",
    en: "I go to school every day.",
  },
  {
    id: "ex-n5-0335-1",
    wordId: "n5-0335",
    ja: "先生はとても親切です。",
    kana: "せんせいはとてもしんせつです。",
    en: "The teacher is very kind.",
  },
  {
    id: "ex-n5-0559-1",
    wordId: "n5-0559",
    ja: "今晩、日本語を勉強します。",
    kana: "こんばん、にほんごをべんきょうします。",
    en: "Tonight I will study Japanese.",
  },
  {
    id: "ex-n5-0413-1",
    wordId: "n5-0413",
    ja: "母に電話をかけました。",
    kana: "ははにでんわをかけました。",
    en: "I called my mother.",
  },
  {
    id: "ex-n5-0142-1",
    wordId: "n5-0142",
    ja: "兄は大きな会社で働いています。",
    kana: "あにはおおきなかいしゃではたらいています。",
    en: "My older brother works at a big company.",
  },
  {
    id: "ex-n5-0089-1",
    wordId: "n5-0089",
    ja: "彼女は英語が上手です。",
    kana: "かのじょはえいごがじょうずです。",
    en: "She is good at English.",
  },
  {
    id: "ex-n5-0531-1",
    wordId: "n5-0531",
    ja: "病院は駅の近くにあります。",
    kana: "びょういんはえきのちかくにあります。",
    en: "The hospital is near the station.",
  },
  {
    id: "ex-n5-0277-1",
    wordId: "n5-0277",
    ja: "今日は時間があります。",
    kana: "きょうはじかんがあります。",
    en: "I have time today.",
  },
  {
    id: "ex-n5-0369-1",
    wordId: "n5-0369",
    ja: "朝ごはんにパンを食べます。",
    kana: "あさごはんにぱんをたべます。",
    en: "I eat bread for breakfast.",
  },
  {
    id: "ex-n5-0412-1",
    wordId: "n5-0412",
    ja: "電車で会社へ行きます。",
    kana: "でんしゃでかいしゃへいきます。",
    en: "I go to the company by train.",
  },
];

const STARTER_BY_WORD = new Map<string, ExampleSentence[]>();
for (const sentence of STARTER_SENTENCES) {
  const list = STARTER_BY_WORD.get(sentence.wordId) ?? [];
  list.push(sentence);
  STARTER_BY_WORD.set(sentence.wordId, list);
}

/**
 * Parse a curated sentence dataset defensively: malformed entries are
 * dropped individually, never crashing the game or hiding good data.
 */
export function parseSentenceDataset(
  raw: unknown,
): Map<string, ExampleSentence[]> {
  const byWord = new Map<string, ExampleSentence[]>();
  if (typeof raw !== "object" || raw === null) return byWord;
  const entries = (raw as { entries?: unknown }).entries;
  if (typeof entries !== "object" || entries === null) return byWord;
  for (const [wordId, list] of Object.entries(entries)) {
    if (!Array.isArray(list)) continue;
    const sentences: ExampleSentence[] = [];
    for (const item of list) {
      if (typeof item !== "object" || item === null) continue;
      const { id, ja, kana, en } = item as Record<string, unknown>;
      if (
        typeof id === "string" &&
        id !== "" &&
        typeof ja === "string" &&
        ja.trim() !== "" &&
        typeof kana === "string" &&
        kana.trim() !== "" &&
        typeof en === "string" &&
        en.trim() !== ""
      ) {
        sentences.push({ id, wordId, ja, kana, en });
      }
    }
    if (sentences.length > 0) byWord.set(wordId, sentences.slice(0, 3));
  }
  return byWord;
}

let n1Sentences: Map<string, ExampleSentence[]> | null = null;
let n1Loading: Promise<Map<string, ExampleSentence[]>> | null = null;

function loadN1Sentences(): Promise<Map<string, ExampleSentence[]>> {
  if (n1Sentences !== null) return Promise.resolve(n1Sentences);
  n1Loading ??= import("../../data/curation/n1-example-sentences.json")
    .then((mod) => {
      n1Sentences = parseSentenceDataset(mod.default);
      return n1Sentences;
    })
    .catch(() => {
      // A failed chunk load must not break the game; no section shows.
      n1Sentences = new Map();
      return n1Sentences;
    });
  return n1Loading;
}

/**
 * Curated example sentences for a word. Empty when the word has none
 * (excluded / manual review / level not yet curated).
 */
export async function exampleSentencesFor(
  wordId: string,
): Promise<ExampleSentence[]> {
  const starter = STARTER_BY_WORD.get(wordId);
  if (starter !== undefined) return starter;
  if (!wordId.startsWith("n1-")) return [];
  const byWord = await loadN1Sentences();
  return byWord.get(wordId) ?? [];
}
