import { afterEach, describe, expect, it, vi } from "vitest";
import { loadLevels, loadMask } from "../src/app/data";
import playableIndexJson from "../data/words/playable-index.json";

/**
 * Cache behaviour of the on-demand loaders in src/app/data.ts.
 *
 * Regression coverage for the rejected-promise cache poisoning bug:
 * a failed fetch used to stay in the cache forever, so every later
 * load of the same word failed immediately even after the network
 * recovered. A rejected promise must evict itself (only if it is
 * still the cached one) so the next call retries the fetch. The rule
 * applies at both cache layers: the per-word caches and the shared
 * word-data shard cache underneath them.
 *
 * All fetches are mocked; no real network is used. Each test uses
 * its own real playable word id, spaced far apart in the index so
 * every test exercises a different shard (the caches are
 * module-level, so ids must not share a shard across tests).
 */

interface FetchResponseStub {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}

function okJson(payload: unknown): FetchResponseStub {
  return { ok: true, status: 200, json: () => Promise.resolve(payload) };
}

function httpError(status: number): FetchResponseStub {
  return { ok: false, status, json: () => Promise.resolve(null) };
}

function installFetch(
  impl: (url: string) => Promise<FetchResponseStub>,
): ReturnType<typeof vi.fn> {
  const mock = vi.fn(impl);
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const indexWords = (
  playableIndexJson as unknown as { words: Array<[string, ...unknown[]]> }
).words;
const TEST_IDS = [0, 1, 2, 3, 4, 5, 6, 7].map(
  (i) => indexWords[Math.floor((i * indexWords.length) / 8)]?.[0] as string,
);

const LEVELS_PAYLOAD = [["x", 1, "40,36,9", "0,0:1,0", "0"]];
const LEVELS_DECODED = [
  {
    wordId: "x",
    seed: 1,
    grid: { cols: 40, rows: 36, cell: 9 },
    arrows: [{ id: 0, cells: [[0, 0]], dir: [1, 0] }],
    solution: [0],
  },
];
const MASK_PAYLOAD = { mask: ["10", "01"] };
const MASK_PARSED = [
  [true, false],
  [false, true],
];
/** A shard payload carrying an entry for every test id. */
const SHARD_PAYLOAD = {
  words: Object.fromEntries(
    TEST_IDS.map((id) => [
      id,
      { levels: LEVELS_PAYLOAD, mask: MASK_PAYLOAD, components: null },
    ]),
  ),
};

describe("loadLevels cache", () => {
  it("evicts a rejected promise so the next call retries and succeeds", async () => {
    const id = TEST_IDS[0] as string;
    const fetchMock = installFetch(() =>
      Promise.resolve(
        fetchMock.mock.calls.length === 1
          ? httpError(500)
          : okJson(SHARD_PAYLOAD),
      ),
    );

    await expect(loadLevels(id)).rejects.toThrow("word-data fetch 500");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // The failure must not be cached: this call fetches again.
    await expect(loadLevels(id)).resolves.toEqual(LEVELS_DECODED);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // The success IS cached: no further fetch.
    await expect(loadLevels(id)).resolves.toEqual(LEVELS_DECODED);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("evicts when fetch itself rejects (network failure)", async () => {
    const id = TEST_IDS[1] as string;
    let calls = 0;
    const fetchMock = installFetch(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(okJson(SHARD_PAYLOAD));
    });

    await expect(loadLevels(id)).rejects.toThrow("offline");
    await expect(loadLevels(id)).resolves.toEqual(LEVELS_DECODED);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight fetch between concurrent calls", async () => {
    const id = TEST_IDS[2] as string;
    const fetchMock = installFetch(() =>
      Promise.resolve(okJson(SHARD_PAYLOAD)),
    );

    const [a, b] = await Promise.all([loadLevels(id), loadLevels(id)]);
    expect(a).toEqual(LEVELS_DECODED);
    expect(b).toEqual(LEVELS_DECODED);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not evict a newer cached promise after an earlier failure", async () => {
    const id = TEST_IDS[3] as string;
    let resolveSecond: ((res: FetchResponseStub) => void) | undefined;
    let calls = 0;
    const fetchMock = installFetch(() => {
      calls += 1;
      if (calls === 1) return Promise.resolve(httpError(503));
      return new Promise<FetchResponseStub>((resolve) => {
        resolveSecond = resolve;
      });
    });

    await expect(loadLevels(id)).rejects.toThrow("word-data fetch 503");

    // Second call installs a new, still-pending promise in the cache.
    const pending = loadLevels(id);
    expect(loadLevels(id)).toBe(pending);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    resolveSecond?.(okJson(SHARD_PAYLOAD));
    await expect(pending).resolves.toEqual(LEVELS_DECODED);

    // The replacement survived: further calls hit the cache, not fetch.
    await expect(loadLevels(id)).resolves.toEqual(LEVELS_DECODED);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("loadMask cache", () => {
  it("evicts a rejected promise so the next call retries and succeeds", async () => {
    const id = TEST_IDS[4] as string;
    const fetchMock = installFetch(() =>
      Promise.resolve(
        fetchMock.mock.calls.length === 1
          ? httpError(500)
          : okJson(SHARD_PAYLOAD),
      ),
    );

    await expect(loadMask(id)).rejects.toThrow("word-data fetch 500");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await expect(loadMask(id)).resolves.toEqual(MASK_PARSED);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await expect(loadMask(id)).resolves.toEqual(MASK_PARSED);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("evicts when fetch itself rejects (network failure)", async () => {
    const id = TEST_IDS[5] as string;
    let calls = 0;
    const fetchMock = installFetch(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(okJson(SHARD_PAYLOAD));
    });

    await expect(loadMask(id)).rejects.toThrow("offline");
    await expect(loadMask(id)).resolves.toEqual(MASK_PARSED);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight fetch between concurrent calls", async () => {
    const id = TEST_IDS[6] as string;
    const fetchMock = installFetch(() =>
      Promise.resolve(okJson(SHARD_PAYLOAD)),
    );

    const [a, b] = await Promise.all([loadMask(id), loadMask(id)]);
    expect(a).toEqual(MASK_PARSED);
    expect(b).toEqual(MASK_PARSED);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not evict a newer cached promise after an earlier failure", async () => {
    const id = TEST_IDS[7] as string;
    let resolveSecond: ((res: FetchResponseStub) => void) | undefined;
    let calls = 0;
    const fetchMock = installFetch(() => {
      calls += 1;
      if (calls === 1) return Promise.resolve(httpError(503));
      return new Promise<FetchResponseStub>((resolve) => {
        resolveSecond = resolve;
      });
    });

    await expect(loadMask(id)).rejects.toThrow("word-data fetch 503");

    const pending = loadMask(id);
    expect(loadMask(id)).toBe(pending);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    resolveSecond?.(okJson(SHARD_PAYLOAD));
    await expect(pending).resolves.toEqual(MASK_PARSED);

    await expect(loadMask(id)).resolves.toEqual(MASK_PARSED);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
