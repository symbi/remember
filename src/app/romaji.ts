/**
 * Kana reading -> romaji (modified Hepburn), the pronunciation
 * bridge for English-first players who cannot read kana yet
 * (PRODUCT-IDEAS P1; meaning hierarchy and kana reading already
 * shipped, romaji was the missing piece).
 *
 * Conventions, chosen for beginners over strict Hepburn:
 * - Long vowels are spelled out: おう -> "ou", えい -> "ei",
 *   ー doubles the previous vowel (こーひー -> "koohii").
 *   No macrons to learn.
 * - ん is always "n" (しんぶん -> "shinbun"), with an
 *   apostrophe before a vowel or y (かんい -> "kan'i") so the
 *   syllable boundary stays visible.
 * - っ doubles the next consonant; っち -> "tchi".
 * - を -> "o", づ -> "zu", ぢ -> "ji" (modern pronunciation).
 * - は stays "ha" even in こんにちは; the reading data carries
 *   no particle information, and guessing would corrupt words
 *   where は is genuinely "ha". Known minor edge, accepted.
 *
 * Pure string function, no data files: readings come from the
 * playable index at runtime, so all 6,411 words get romaji
 * without regenerating any catalog data.
 */

const SINGLE: Record<string, string> = {
  あ: "a",
  い: "i",
  う: "u",
  え: "e",
  お: "o",
  か: "ka",
  き: "ki",
  く: "ku",
  け: "ke",
  こ: "ko",
  さ: "sa",
  し: "shi",
  す: "su",
  せ: "se",
  そ: "so",
  た: "ta",
  ち: "chi",
  つ: "tsu",
  て: "te",
  と: "to",
  な: "na",
  に: "ni",
  ぬ: "nu",
  ね: "ne",
  の: "no",
  は: "ha",
  ひ: "hi",
  ふ: "fu",
  へ: "he",
  ほ: "ho",
  ま: "ma",
  み: "mi",
  む: "mu",
  め: "me",
  も: "mo",
  や: "ya",
  ゆ: "yu",
  よ: "yo",
  ら: "ra",
  り: "ri",
  る: "ru",
  れ: "re",
  ろ: "ro",
  わ: "wa",
  を: "o",
  ん: "n",
  が: "ga",
  ぎ: "gi",
  ぐ: "gu",
  げ: "ge",
  ご: "go",
  ざ: "za",
  じ: "ji",
  ず: "zu",
  ぜ: "ze",
  ぞ: "zo",
  だ: "da",
  ぢ: "ji",
  づ: "zu",
  で: "de",
  ど: "do",
  ば: "ba",
  び: "bi",
  ぶ: "bu",
  べ: "be",
  ぼ: "bo",
  ぱ: "pa",
  ぴ: "pi",
  ぷ: "pu",
  ぺ: "pe",
  ぽ: "po",
  ぁ: "a",
  ぃ: "i",
  ぅ: "u",
  ぇ: "e",
  ぉ: "o",
  ゎ: "wa",
  ゐ: "i",
  ゑ: "e",
};

/** Consonant stem for ゃ/ゅ/ょ and small-vowel combinations. */
const STEM: Record<string, string> = {
  き: "ky",
  し: "sh",
  ち: "ch",
  に: "ny",
  ひ: "hy",
  み: "my",
  り: "ry",
  ぎ: "gy",
  じ: "j",
  ぢ: "j",
  び: "by",
  ぴ: "py",
};

const SMALL_Y: Record<string, string> = { ゃ: "a", ゅ: "u", ょ: "o" };
const SMALL_VOWEL: Record<string, string> = {
  ぁ: "a",
  ぃ: "i",
  ぅ: "u",
  ぇ: "e",
  ぉ: "o",
};

/** Foreign-sound combinations that do not follow the stem rule. */
const COMBO: Record<string, string> = {
  うぃ: "wi",
  うぇ: "we",
  うぉ: "wo",
  ふぁ: "fa",
  ふぃ: "fi",
  ふぇ: "fe",
  ふぉ: "fo",
  てぃ: "ti",
  でぃ: "di",
  とぅ: "tu",
  どぅ: "du",
  つぁ: "tsa",
  つぃ: "tsi",
  つぇ: "tse",
  つぉ: "tso",
  しぇ: "she",
  ちぇ: "che",
  じぇ: "je",
  ぢぇ: "je",
};

function toHiragana(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    // Katakana ァ-ヶ sit exactly 0x60 above hiragana ぁ-ゖ.
    out +=
      code >= 0x30a1 && code <= 0x30f6 ? String.fromCodePoint(code - 0x60) : ch;
  }
  return out;
}

/** Romaji for one kana unit starting at index i; returns [romaji, nextIndex]. */
function unitAt(kana: string, i: number): [string, number] {
  const ch = kana[i] as string;
  const next = kana[i + 1];
  if (next !== undefined) {
    const combo = COMBO[ch + next];
    if (combo !== undefined) return [combo, i + 2];
    const stem = STEM[ch];
    const y = SMALL_Y[next];
    if (stem !== undefined && y !== undefined) return [stem + y, i + 2];
    const vowel = SMALL_VOWEL[next];
    if (vowel !== undefined && SINGLE[ch] !== undefined) {
      // e.g. くぃ -> "kwi": keep the consonant, swap the vowel.
      const base = SINGLE[ch] as string;
      return [base.slice(0, -1) + vowel, i + 2];
    }
  }
  return [SINGLE[ch] ?? "", i + 1];
}

export function romajiOf(reading: string): string {
  const kana = toHiragana(reading.trim());
  let out = "";
  let i = 0;
  while (i < kana.length) {
    const ch = kana[i] as string;
    if (ch === "っ") {
      // Double the next unit's first consonant (っち -> tchi).
      if (i + 1 < kana.length) {
        const [nextRomaji] = unitAt(kana, i + 1);
        if (nextRomaji.startsWith("ch")) out += "t";
        else if (
          nextRomaji !== "" &&
          !"aiueon".includes(nextRomaji[0] as string)
        )
          out += nextRomaji[0];
      }
      i += 1;
      continue;
    }
    if (ch === "ー") {
      const last = out[out.length - 1];
      if (last !== undefined && "aiueo".includes(last)) out += last;
      i += 1;
      continue;
    }
    if (ch === "ん") {
      const [nextRomaji] = i + 1 < kana.length ? unitAt(kana, i + 1) : [""];
      const first = nextRomaji[0];
      out += first !== undefined && "aiueoy".includes(first) ? "n'" : "n";
      i += 1;
      continue;
    }
    const [romaji, nextIndex] = unitAt(kana, i);
    out += romaji;
    i = nextIndex;
  }
  return out;
}
