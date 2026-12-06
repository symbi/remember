/**
 * Fetch the KanjiVG raw SVGs for every character in the full word
 * catalog, pinning each file's byte size in
 * data/components/raw-pins.json (the integrity check that
 * build-components.ts enforces).
 *
 * Source: KanjiVG/kanjivg at the pinned release tag r20250816
 * (tag commit bd13ffbcc9d85cb86ae98bbbf001d9069220b901),
 * CC BY-SA 3.0, Copyright Ulrich Apel — see LICENSES.md.
 * Files already present with a matching pin are skipped, so the
 * script is resumable and cheap to re-run after a catalog update.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";

const TAG = "r20250816";
const RAW_DIR = "data/components/raw";
const PINS_PATH = "data/components/raw-pins.json";
const LEVELS = ["n1", "n2", "n3", "n4", "n5"];

async function main(): Promise<void> {
  const chars = new Set<string>();
  for (const level of LEVELS) {
    const words = JSON.parse(
      readFileSync(`data/words/${level}.json`, "utf8"),
    ) as Array<{ text: string }>;
    for (const w of words) for (const ch of w.text) chars.add(ch);
  }
  const pins: Record<string, number> = existsSync(PINS_PATH)
    ? (JSON.parse(readFileSync(PINS_PATH, "utf8")) as Record<string, number>)
    : {};
  mkdirSync(RAW_DIR, { recursive: true });

  const todo: string[] = [];
  for (const ch of chars) {
    const code = (ch.codePointAt(0) ?? 0).toString(16).padStart(5, "0");
    const path = `${RAW_DIR}/${code}.svg`;
    if (
      existsSync(path) &&
      pins[code] === statSync(path).size
    ) {
      continue;
    }
    todo.push(code);
  }
  console.log(`chars ${chars.size}, already pinned ${chars.size - todo.length}, to fetch ${todo.length}`);

  let done = 0;
  const failures: string[] = [];
  const queue = [...todo];
  async function worker(): Promise<void> {
    for (;;) {
      const code = queue.pop();
      if (code === undefined) return;
      const url = `https://raw.githubusercontent.com/KanjiVG/kanjivg/${TAG}/kanji/${code}.svg`;
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        writeFileSync(`${RAW_DIR}/${code}.svg`, buf);
        pins[code] = buf.length;
        done += 1;
        if (done % 100 === 0) console.log(`fetched ${done}/${todo.length}`);
      } catch (err) {
        failures.push(`${code}: ${String(err)}`);
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, () => worker()));

  const sorted: Record<string, number> = {};
  for (const code of Object.keys(pins).sort()) {
    sorted[code] = pins[code] as number;
  }
  writeFileSync(PINS_PATH, `${JSON.stringify(sorted, null, 1)}\n`);
  console.log(`pins total ${Object.keys(sorted).length}, fetched ${done}, failures ${failures.length}`);
  for (const f of failures.slice(0, 20)) console.log(`  FAIL ${f}`);
  if (failures.length > 0) process.exitCode = 1;
}

await main();
