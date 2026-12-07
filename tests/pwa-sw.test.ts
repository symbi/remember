import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

/**
 * Behavioural tests for public/sw.js: the real worker script is loaded
 * into a VM with a mocked CacheStorage / fetch / clients surface, and
 * its install / activate / fetch handlers are driven directly. This
 * exercises the actual routing and cleanup logic (not source strings).
 *
 * Regression coverage for two review findings:
 * - activate used to delete EVERY cache not belonging to the current
 *   version, including caches of other apps on the same origin. It may
 *   only delete outdated caches inside the remember-shell- /
 *   remember-runtime- namespaces.
 * - cache-first used to apply to the whole /assets/ prefix. Only
 *   fingerprinted Vite output (name-<8-char hash>.ext, e.g.
 *   index-D3wpgzso.css from a real build) may be cache-first; other
 *   /assets/ files fall through to the network uncached.
 */

const ORIGIN = "https://remember.test";
const SW_SOURCE = readFileSync("public/sw.js", "utf8");

interface FakeResponse {
  ok: boolean;
  status: number;
  body: string;
  clone: () => FakeResponse;
}

function fakeResponse(body: string, status = 200): FakeResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    body,
    clone() {
      return fakeResponse(body, status);
    },
  };
}

type FetchImpl = (url: string) => Promise<FakeResponse>;

class FakeCache {
  readonly store = new Map<string, FakeResponse>();

  constructor(private readonly fetchImpl: FetchImpl) {}

  async addAll(urls: string[]): Promise<void> {
    for (const url of urls) {
      const res = await this.fetchImpl(new URL(url, ORIGIN).href);
      this.store.set(new URL(url, ORIGIN).href, res);
    }
  }

  async put(request: unknown, response: FakeResponse): Promise<void> {
    this.store.set(requestUrl(request), response);
  }

  async match(request: unknown): Promise<FakeResponse | undefined> {
    return this.store.get(requestUrl(request));
  }
}

function requestUrl(request: unknown): string {
  if (typeof request === "string") return new URL(request, ORIGIN).href;
  return (request as { url: string }).url;
}

class FakeCacheStorage {
  readonly caches = new Map<string, FakeCache>();

  constructor(private readonly fetchImpl: FetchImpl) {}

  async open(name: string): Promise<FakeCache> {
    let cache = this.caches.get(name);
    if (cache === undefined) {
      cache = new FakeCache(this.fetchImpl);
      this.caches.set(name, cache);
    }
    return cache;
  }

  async keys(): Promise<string[]> {
    return [...this.caches.keys()];
  }

  async delete(name: string): Promise<boolean> {
    return this.caches.delete(name);
  }

  async match(request: unknown): Promise<FakeResponse | undefined> {
    for (const cache of this.caches.values()) {
      const hit = await cache.match(request);
      if (hit !== undefined) return hit;
    }
    return undefined;
  }
}

interface WorkerHarness {
  caches: FakeCacheStorage;
  fetchMock: ReturnType<typeof vi.fn>;
  claimCalls: () => number;
  fireInstall: () => Promise<void>;
  fireActivate: () => Promise<void>;
  fireFetch: (request: {
    url: string;
    method?: string;
    mode?: string;
  }) => Promise<FakeResponse | undefined>;
}

function loadWorker(fetchImpl: FetchImpl): WorkerHarness {
  const fetchMock = vi.fn((request: unknown) => fetchImpl(requestUrl(request)));
  const caches = new FakeCacheStorage((url) => fetchImpl(url));
  const listeners = new Map<string, (event: never) => void>();
  let claims = 0;

  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: (event: never) => void) => {
      listeners.set(type, fn);
    },
    skipWaiting: () => Promise.resolve(),
    clients: {
      claim: () => {
        claims += 1;
        return Promise.resolve();
      },
    },
  };

  runInNewContext(SW_SOURCE, {
    self,
    caches,
    fetch: fetchMock,
    URL,
    console,
  });

  async function fireLifecycle(type: "install" | "activate"): Promise<void> {
    const fn = listeners.get(type);
    if (fn === undefined) throw new Error(`no ${type} listener registered`);
    let waited: Promise<unknown> = Promise.resolve();
    const event = {
      waitUntil: (p: Promise<unknown>) => {
        waited = p;
      },
    };
    fn(event as never);
    await waited;
  }

  return {
    caches,
    fetchMock,
    claimCalls: () => claims,
    fireInstall: () => fireLifecycle("install"),
    fireActivate: () => fireLifecycle("activate"),
    async fireFetch(request) {
      const fn = listeners.get("fetch");
      if (fn === undefined) throw new Error("no fetch listener registered");
      let response: Promise<FakeResponse | undefined> | undefined;
      const waits: Promise<unknown>[] = [];
      const event = {
        request: {
          method: "GET",
          mode: "cors",
          ...request,
        },
        respondWith: (p: Promise<FakeResponse | undefined>) => {
          response = p;
        },
        waitUntil: (p: Promise<unknown>) => {
          waits.push(Promise.resolve(p));
        },
      };
      fn(event as never);
      if (response === undefined) return undefined;
      const resolved = await response;
      // Let waitUntil work (e.g. storing the response) settle before
      // the next dispatch observes the caches.
      await Promise.all(waits);
      return resolved;
    },
  };
}

const online = (body = "from-network"): FetchImpl => {
  return (url) => Promise.resolve(fakeResponse(`${body}:${url}`));
};
const offline: FetchImpl = () => Promise.reject(new Error("offline"));

describe("service worker activate cleanup", () => {
  it("deletes only outdated remember-* caches and keeps everything else", async () => {
    const worker = loadWorker(online());

    // Pre-existing caches from older versions and from other apps /
    // features sharing this origin.
    await worker.caches.open("remember-shell-v1");
    await worker.caches.open("remember-runtime-v1");
    await worker.caches.open("remember-shell-v2");
    await worker.caches.open("remember-runtime-v2");
    await worker.caches.open("other-app-cache");
    await worker.caches.open("remember-unrelated-feature");

    // Install creates the current shell cache.
    await worker.fireInstall();
    const before = await worker.caches.keys();
    const currentShell = before.find(
      (k) => k.startsWith("remember-shell-") && !/v[12]$/.test(k),
    );
    expect(currentShell).toBeDefined();
    // Pre-create the current runtime cache as well (SW_VERSION v4):
    // activate must keep BOTH current caches, not just the shell.
    const currentRuntime = "remember-runtime-v4";
    await worker.caches.open(currentRuntime);
    expect(await worker.caches.keys()).toContain(currentRuntime);

    await worker.fireActivate();

    const after = await worker.caches.keys();
    // Outdated remember shell/runtime caches are gone.
    expect(after).not.toContain("remember-shell-v1");
    expect(after).not.toContain("remember-runtime-v1");
    expect(after).not.toContain("remember-shell-v2");
    expect(after).not.toContain("remember-runtime-v2");
    // Current version caches survive — shell AND runtime.
    expect(after).toContain(currentShell);
    expect(after).toContain(currentRuntime);
    // Foreign caches survive — including other remember-* names that
    // are outside the shell/runtime namespaces.
    expect(after).toContain("other-app-cache");
    expect(after).toContain("remember-unrelated-feature");
    // Activation still claims clients.
    expect(worker.claimCalls()).toBe(1);
  });
});

describe("service worker fetch routing", () => {
  it("serves a fingerprinted /assets/ file cache-first", async () => {
    const worker = loadWorker(online());
    const url = `${ORIGIN}/assets/index-A1b2C3d4.js`;

    // First load: network, and the response is stored.
    const first = await worker.fireFetch({ url });
    expect(first?.body).toBe(`from-network:${url}`);

    // Second load: served from cache without another network fetch.
    const cached = await worker.fireFetch({ url });
    expect(cached?.body).toBe(`from-network:${url}`);
    // The second dispatch did not need a new network fetch for a miss:
    // fetch was called exactly once (the first load).
    expect(worker.fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not cache-first a non-fingerprinted /assets/ JS file", async () => {
    const worker = loadWorker(online());
    const url = `${ORIGIN}/assets/example.js`;

    const res = await worker.fireFetch({ url });
    // The worker does not intercept at all: plain network behaviour.
    expect(res).toBeUndefined();
    expect(worker.fetchMock).not.toHaveBeenCalled();
    expect(await worker.caches.keys()).toEqual([]);
  });

  it("does not cache-first a non-fingerprinted /assets/ CSS file", async () => {
    const worker = loadWorker(online());
    const url = `${ORIGIN}/assets/style.css`;

    const res = await worker.fireFetch({ url });
    expect(res).toBeUndefined();
    expect(worker.fetchMock).not.toHaveBeenCalled();
    expect(await worker.caches.keys()).toEqual([]);
  });

  it("keeps /word-data/ shards network-first with a cached offline fallback", async () => {
    let impl = online();
    const worker = loadWorker((url) => impl(url));
    const url = `${ORIGIN}/word-data/shard-0000.json`;

    const first = await worker.fireFetch({ url });
    expect(first?.body).toBe(`from-network:${url}`);

    impl = offline;
    const second = await worker.fireFetch({ url });
    expect(second?.body).toBe(`from-network:${url}`);
  });

  it("does not cache arbitrary same-origin paths", async () => {
    const worker = loadWorker(online());
    const res = await worker.fireFetch({ url: `${ORIGIN}/favicon.ico` });
    expect(res).toBeUndefined();
    expect(await worker.caches.keys()).toEqual([]);
  });

  it("ignores cross-origin and non-GET requests", async () => {
    const worker = loadWorker(online());
    expect(
      await worker.fireFetch({ url: "https://other.example/assets/x.js" }),
    ).toBeUndefined();
    expect(
      await worker.fireFetch({
        url: `${ORIGIN}/assets/index-A1b2C3d4.js`,
        method: "POST",
      }),
    ).toBeUndefined();
  });
});
