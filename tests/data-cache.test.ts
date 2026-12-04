import { afterEach, describe, expect, it, vi } from "vitest";
import { loadLevels, loadMask } from "../src/app/data";

/**
 * Cache behaviour of the on-demand loaders in src/app/data.ts.
 *
 * Regression coverage for the rejected-promise cache poisoning bug:
 * a failed fetch used to stay in the per-word cache forever, so every
 * later load of the same word failed immediately even after the
 * network recovered. A rejected promise must evict itself (only if it
 * is still the cached one) so the next call retries the fetch.
 *
 * All fetches are mocked; no real network is used. Each test uses its
 * own word id because the caches are module-level.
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

const LEVELS_PAYLOAD = [{ wordId: "x", seed: 1, arrows: [], solution: [] }];
const MASK_PAYLOAD = { mask: ["10", "01"] };
const MASK_PARSED = [
  [true, false],
  [false, true],
];

describe("loadLevels cache", () => {
  it("evicts a rejected promise so the next call retries and succeeds", async () => {
    const id = "cache-levels-retry";
    const fetchMock = installFetch(() =>
      Promise.resolve(
        fetchMock.mock.calls.length === 1
          ? httpError(500)
          : okJson(LEVELS_PAYLOAD),
      ),
    );

    await expect(loadLevels(id)).rejects.toThrow("levels fetch 500");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // The failure must not be cached: this call fetches again.
    await expect(loadLevels(id)).resolves.toEqual(LEVELS_PAYLOAD);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // The success IS cached: no further fetch.
    await expect(loadLevels(id)).resolves.toEqual(LEVELS_PAYLOAD);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("evicts when fetch itself rejects (network failure)", async () => {
    const id = "cache-levels-network";
    let calls = 0;
    const fetchMock = installFetch(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(okJson(LEVELS_PAYLOAD));
    });

    await expect(loadLevels(id)).rejects.toThrow("offline");
    await expect(loadLevels(id)).resolves.toEqual(LEVELS_PAYLOAD);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight fetch between concurrent calls", async () => {
    const id = "cache-levels-concurrent";
    const fetchMock = installFetch(() =>
      Promise.resolve(okJson(LEVELS_PAYLOAD)),
    );

    const [a, b] = await Promise.all([loadLevels(id), loadLevels(id)]);
    expect(a).toEqual(LEVELS_PAYLOAD);
    expect(b).toEqual(LEVELS_PAYLOAD);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not evict a newer cached promise after an earlier failure", async () => {
    const id = "cache-levels-replaced";
    let resolveSecond: ((res: FetchResponseStub) => void) | undefined;
    let calls = 0;
    const fetchMock = installFetch(() => {
      calls += 1;
      if (calls === 1) return Promise.resolve(httpError(503));
      return new Promise<FetchResponseStub>((resolve) => {
        resolveSecond = resolve;
      });
    });

    await expect(loadLevels(id)).rejects.toThrow("levels fetch 503");

    // Second call installs a new, still-pending promise in the cache.
    const pending = loadLevels(id);
    expect(loadLevels(id)).toBe(pending);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    resolveSecond?.(okJson(LEVELS_PAYLOAD));
    await expect(pending).resolves.toEqual(LEVELS_PAYLOAD);

    // The replacement survived: further calls hit the cache, not fetch.
    await expect(loadLevels(id)).resolves.toEqual(LEVELS_PAYLOAD);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("loadMask cache", () => {
  it("evicts a rejected promise so the next call retries and succeeds", async () => {
    const id = "cache-mask-retry";
    const fetchMock = installFetch(() =>
      Promise.resolve(
        fetchMock.mock.calls.length === 1
          ? httpError(500)
          : okJson(MASK_PAYLOAD),
      ),
    );

    await expect(loadMask(id)).rejects.toThrow("mask fetch 500");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await expect(loadMask(id)).resolves.toEqual(MASK_PARSED);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await expect(loadMask(id)).resolves.toEqual(MASK_PARSED);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("evicts when fetch itself rejects (network failure)", async () => {
    const id = "cache-mask-network";
    let calls = 0;
    const fetchMock = installFetch(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(okJson(MASK_PAYLOAD));
    });

    await expect(loadMask(id)).rejects.toThrow("offline");
    await expect(loadMask(id)).resolves.toEqual(MASK_PARSED);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight fetch between concurrent calls", async () => {
    const id = "cache-mask-concurrent";
    const fetchMock = installFetch(() => Promise.resolve(okJson(MASK_PAYLOAD)));

    const [a, b] = await Promise.all([loadMask(id), loadMask(id)]);
    expect(a).toEqual(MASK_PARSED);
    expect(b).toEqual(MASK_PARSED);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not evict a newer cached promise after an earlier failure", async () => {
    const id = "cache-mask-replaced";
    let resolveSecond: ((res: FetchResponseStub) => void) | undefined;
    let calls = 0;
    const fetchMock = installFetch(() => {
      calls += 1;
      if (calls === 1) return Promise.resolve(httpError(503));
      return new Promise<FetchResponseStub>((resolve) => {
        resolveSecond = resolve;
      });
    });

    await expect(loadMask(id)).rejects.toThrow("mask fetch 503");

    const pending = loadMask(id);
    expect(loadMask(id)).toBe(pending);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    resolveSecond?.(okJson(MASK_PAYLOAD));
    await expect(pending).resolves.toEqual(MASK_PARSED);

    await expect(loadMask(id)).resolves.toEqual(MASK_PARSED);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
