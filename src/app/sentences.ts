/**
 * Example sentences for vocabulary words.
 *
 * Kept separate from the canonical OpenJLPT catalog: sentences are an
 * overlay keyed by wordId, never written back into word data. A word
 * may have several examples; most words currently have none, and the
 * UI handles an empty list gracefully. Coverage is NOT claimed for
 * the whole catalog.
 *
 * The starter set below is original text written for this project
 * (source: "original"), one sentence for each of the 10 historical
 * MVP words. Any externally sourced sentence added later must carry
 * its source and license here, after verifying use rights at the
 * original source (see LICENSES.md).
 *
 * `readingKana` is the optional TTS reading override: when present,
 * speech synthesis reads the kana instead of guessing kanji readings.
 * The displayed sentence is never rewritten.
 */

export interface ExampleSentence {
  id: string;
  wordId: string;
  textJa: string;
  readingKana?: string;
  meaningEn?: string;
  /** Authorship / provenance, e.g. "original" for project-written text. */
  source: string;
}

export const EXAMPLE_SENTENCES: readonly ExampleSentence[] = [
  {
    id: "ex-n5-0159-1",
    wordId: "n5-0159",
    textJa: "私は毎日学校へ行きます。",
    readingKana: "わたしはまいにちがっこうへいきます。",
    meaningEn: "I go to school every day.",
    source: "original",
  },
  {
    id: "ex-n5-0335-1",
    wordId: "n5-0335",
    textJa: "先生はとても親切です。",
    readingKana: "せんせいはとてもしんせつです。",
    meaningEn: "The teacher is very kind.",
    source: "original",
  },
  {
    id: "ex-n5-0559-1",
    wordId: "n5-0559",
    textJa: "今晩、日本語を勉強します。",
    readingKana: "こんばん、にほんごをべんきょうします。",
    meaningEn: "Tonight I will study Japanese.",
    source: "original",
  },
  {
    id: "ex-n5-0413-1",
    wordId: "n5-0413",
    textJa: "母に電話をかけました。",
    readingKana: "ははにでんわをかけました。",
    meaningEn: "I called my mother.",
    source: "original",
  },
  {
    id: "ex-n5-0142-1",
    wordId: "n5-0142",
    textJa: "兄は大きな会社で働いています。",
    readingKana: "あにはおおきなかいしゃではたらいています。",
    meaningEn: "My older brother works at a big company.",
    source: "original",
  },
  {
    id: "ex-n5-0089-1",
    wordId: "n5-0089",
    textJa: "彼女は英語が上手です。",
    readingKana: "かのじょはえいごがじょうずです。",
    meaningEn: "She is good at English.",
    source: "original",
  },
  {
    id: "ex-n5-0531-1",
    wordId: "n5-0531",
    textJa: "病院は駅の近くにあります。",
    readingKana: "びょういんはえきのちかくにあります。",
    meaningEn: "The hospital is near the station.",
    source: "original",
  },
  {
    id: "ex-n5-0277-1",
    wordId: "n5-0277",
    textJa: "今日は時間があります。",
    readingKana: "きょうはじかんがあります。",
    meaningEn: "I have time today.",
    source: "original",
  },
  {
    id: "ex-n5-0369-1",
    wordId: "n5-0369",
    textJa: "朝ごはんにパンを食べます。",
    readingKana: "あさごはんにぱんをたべます。",
    meaningEn: "I eat bread for breakfast.",
    source: "original",
  },
  {
    id: "ex-n5-0412-1",
    wordId: "n5-0412",
    textJa: "電車で会社へ行きます。",
    readingKana: "でんしゃでかいしゃへいきます。",
    meaningEn: "I go to the company by train.",
    source: "original",
  },
];

const BY_WORD = new Map<string, ExampleSentence[]>();
for (const sentence of EXAMPLE_SENTENCES) {
  const list = BY_WORD.get(sentence.wordId) ?? [];
  list.push(sentence);
  BY_WORD.set(sentence.wordId, list);
}

/** Example sentences for a word; empty when none exist (the common case). */
export function exampleSentencesFor(wordId: string): ExampleSentence[] {
  return BY_WORD.get(wordId) ?? [];
}

/** What TTS should read: the kana override when supplied, else the text. */
export function sentenceSpeechText(sentence: {
  textJa: string;
  readingKana?: string;
}): string {
  const reading = sentence.readingKana?.trim() ?? "";
  return reading !== "" ? reading : sentence.textJa;
}
