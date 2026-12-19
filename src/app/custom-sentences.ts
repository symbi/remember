/**
 * My Sentences: sentences the user wrote themselves, saved locally.
 *
 * Stored under `remember.custom-sentences.v1`, separate from the
 * built-in JLPT catalog and from the game progress store:
 * {
 *   v: 1,
 *   rate: "slow" | "normal" | "fast",
 *   sentences: [{ id, textJa, readingKana?, meaningEn?,
 *                 createdAt, updatedAt }]
 * }
 *
 * Local-first only: sentences live in this browser's localStorage and
 * do not follow the user to another device or browser. Only text and
 * small metadata are stored — never audio data.
 *
 * Malformed stored data degrades entry by entry; one bad record must
 * not destroy the rest. An unparseable payload is preserved under a
 * corrupt-backup key before anything may replace it (same pattern as
 * the game store).
 */

import type { SpeechRate } from "../audio/speech";
import type { StorageLike } from "./settings";

export const CUSTOM_SENTENCES_KEY = "remember.custom-sentences.v1";
export const CUSTOM_SENTENCES_CORRUPT_KEY =
  "remember.custom-sentences.v1.corrupt";

/** Guard rails so a paste accident cannot bloat localStorage. */
export const MAX_SENTENCE_CHARS = 500;
export const MAX_CUSTOM_SENTENCES = 1000;

export interface CustomSentence {
  id: string;
  textJa: string;
  readingKana?: string;
  meaningEn?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CustomSentencesData {
  v: 1;
  rate: SpeechRate;
  sentences: CustomSentence[];
}

export function emptyCustomSentences(): CustomSentencesData {
  return { v: 1, rate: "normal", sentences: [] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRate(value: unknown): SpeechRate {
  return value === "slow" || value === "fast" ? value : "normal";
}

function optionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, MAX_SENTENCE_CHARS);
  return trimmed === "" ? undefined : trimmed;
}

function parseSentence(value: unknown): CustomSentence | null {
  if (!isRecord(value)) return null;
  const { id, textJa, readingKana, meaningEn, createdAt, updatedAt } = value;
  if (typeof id !== "string" || id === "") return null;
  if (typeof textJa !== "string" || textJa.trim() === "") return null;
  if (typeof createdAt !== "number" || !Number.isFinite(createdAt)) {
    return null;
  }
  const sentence: CustomSentence = {
    id,
    textJa: textJa.trim().slice(0, MAX_SENTENCE_CHARS),
    createdAt,
    updatedAt:
      typeof updatedAt === "number" && Number.isFinite(updatedAt)
        ? updatedAt
        : createdAt,
  };
  const reading = optionalText(readingKana);
  if (reading !== undefined) sentence.readingKana = reading;
  const meaning = optionalText(meaningEn);
  if (meaning !== undefined) sentence.meaningEn = meaning;
  return sentence;
}

/** Parse stored JSON; unusable entries are dropped, the rest survive. */
export function parseCustomSentences(
  raw: string | null,
): CustomSentencesData | null {
  if (raw === null) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.v !== 1) return null;
    const result = emptyCustomSentences();
    result.rate = parseRate(data.rate);
    if (Array.isArray(data.sentences)) {
      const seen = new Set<string>();
      for (const entry of data.sentences) {
        const parsed = parseSentence(entry);
        if (parsed === null || seen.has(parsed.id)) continue;
        seen.add(parsed.id);
        result.sentences.push(parsed);
        if (result.sentences.length >= MAX_CUSTOM_SENTENCES) break;
      }
    }
    return result;
  } catch {
    return null;
  }
}

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Load My Sentences. An existing but unparseable payload is backed up
 * under the corrupt key before an empty store may replace it; if the
 * backup write fails, the payload is left untouched and an in-memory
 * empty store is returned.
 */
export function loadCustomSentences(
  storage: StorageLike | null = defaultStorage(),
): CustomSentencesData {
  if (storage === null) return emptyCustomSentences();
  let raw: string | null = null;
  try {
    raw = storage.getItem(CUSTOM_SENTENCES_KEY);
  } catch {
    return emptyCustomSentences();
  }
  const parsed = parseCustomSentences(raw);
  if (parsed !== null) return parsed;
  if (raw !== null) {
    let backedUp = false;
    try {
      storage.setItem(CUSTOM_SENTENCES_CORRUPT_KEY, raw);
      backedUp = true;
    } catch {
      backedUp = false;
    }
    const fresh = emptyCustomSentences();
    if (backedUp) saveCustomSentences(fresh, storage);
    return fresh;
  }
  return emptyCustomSentences();
}

/** Persist; returns false (never throws) when storage is unavailable. */
export function saveCustomSentences(
  data: CustomSentencesData,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(CUSTOM_SENTENCES_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

let idCounter = 0;

export function newSentenceId(now: number): string {
  const cryptoObj = (globalThis as { crypto?: Crypto }).crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  idCounter += 1;
  return `s-${now.toString(36)}-${idCounter}`;
}

export interface SentenceInput {
  textJa: string;
  readingKana?: string;
  meaningEn?: string;
}

function normalizeInput(input: SentenceInput): SentenceInput | null {
  const textJa = input.textJa.trim().slice(0, MAX_SENTENCE_CHARS);
  if (textJa === "") return null;
  const normalized: SentenceInput = { textJa };
  const reading = optionalText(input.readingKana);
  if (reading !== undefined) normalized.readingKana = reading;
  const meaning = optionalText(input.meaningEn);
  if (meaning !== undefined) normalized.meaningEn = meaning;
  return normalized;
}

/** Add a sentence (newest first). Returns it, or null for empty input. */
export function addCustomSentence(
  data: CustomSentencesData,
  input: SentenceInput,
  now: number,
  id: string = newSentenceId(now),
): CustomSentence | null {
  const normalized = normalizeInput(input);
  if (normalized === null) return null;
  if (data.sentences.length >= MAX_CUSTOM_SENTENCES) return null;
  const sentence: CustomSentence = {
    id,
    ...normalized,
    createdAt: now,
    updatedAt: now,
  };
  data.sentences.unshift(sentence);
  return sentence;
}

/** Edit a sentence in place; false when missing or input is empty. */
export function updateCustomSentence(
  data: CustomSentencesData,
  id: string,
  input: SentenceInput,
  now: number,
): boolean {
  const normalized = normalizeInput(input);
  if (normalized === null) return false;
  const sentence = data.sentences.find((s) => s.id === id);
  if (sentence === undefined) return false;
  sentence.textJa = normalized.textJa;
  if (normalized.readingKana === undefined) {
    delete sentence.readingKana;
  } else {
    sentence.readingKana = normalized.readingKana;
  }
  if (normalized.meaningEn === undefined) {
    delete sentence.meaningEn;
  } else {
    sentence.meaningEn = normalized.meaningEn;
  }
  sentence.updatedAt = now;
  return true;
}

export function deleteCustomSentence(
  data: CustomSentencesData,
  id: string,
): boolean {
  const before = data.sentences.length;
  data.sentences = data.sentences.filter((s) => s.id !== id);
  return data.sentences.length !== before;
}
