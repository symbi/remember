import type { Level } from "../core/types";
import { replay } from "../core/solver";
import { validateLevel } from "../core/validate";
import { pickFallbackVariantIndex, targetArrowsFor } from "./difficulty";
import {
  generateVerifiedLevel,
  type GeneratedLevel,
  type GenerationRequest,
} from "./difficulty-gen";

/**
 * Preview generation service (Issue #18).
 *
 * Layers:
 * - a transport produces a verified level for a request (Web Worker,
 *   or inline on the main thread);
 * - FallbackTransport retries transport-level failures (timeout,
 *   worker error, worker unavailable) on the inline path, while a
 *   clean "generation failed the gates" null is final — the same code
 *   would fail identically inline;
 * - PreviewController adds the result cache, the latest-only gate
 *   (stale results are cached but never surfaced), and the verified
 *   pre-generated-variant fallback with an explicit fallback flag.
 */

export interface GenTransport {
  /**
   * Resolve with a verified level, or null when generation failed its
   * gates. Throw on transport-level failure (timeout, dead worker).
   */
  generate(req: GenerationRequest): Promise<GeneratedLevel | null>;
}

/** Main-thread transport: runs the shared pipeline directly. */
export class InlineTransport implements GenTransport {
  async generate(req: GenerationRequest): Promise<GeneratedLevel | null> {
    return generateVerifiedLevel(req);
  }
}

/** Try the primary transport; on a thrown failure use the secondary. */
export class FallbackTransport implements GenTransport {
  constructor(
    private readonly primary: GenTransport,
    private readonly secondary: GenTransport,
  ) {}

  async generate(req: GenerationRequest): Promise<GeneratedLevel | null> {
    try {
      return await this.primary.generate(req);
    } catch {
      try {
        return await this.secondary.generate(req);
      } catch {
        return null;
      }
    }
  }
}

interface WorkerLike {
  postMessage(message: unknown): void;
  addEventListener(
    type: "message" | "error",
    listener: (event: { data?: unknown }) => void,
  ): void;
  terminate(): void;
}

/**
 * Web Worker transport. One worker is reused across requests; a
 * timeout terminates it (a stuck worker must not poison later
 * requests) and the next request lazily creates a fresh one.
 */
export class WorkerTransport implements GenTransport {
  private worker: WorkerLike | null = null;
  private seq = 0;
  private readonly pending = new Map<
    number,
    { resolve: (v: GeneratedLevel | null) => void; reject: (e: Error) => void }
  >();

  constructor(
    private readonly createWorker: () => WorkerLike,
    private readonly timeoutMs = 5_000,
  ) {}

  private ensureWorker(): WorkerLike {
    if (this.worker !== null) return this.worker;
    const worker = this.createWorker();
    worker.addEventListener("message", (event) => {
      const data = event.data as
        { id?: number; result?: GeneratedLevel | null } | undefined;
      if (data === undefined || typeof data.id !== "number") return;
      const entry = this.pending.get(data.id);
      if (entry === undefined) return;
      this.pending.delete(data.id);
      entry.resolve(data.result ?? null);
    });
    worker.addEventListener("error", () => {
      this.killWorker(new Error("generation worker error"));
    });
    this.worker = worker;
    return worker;
  }

  private killWorker(error: Error): void {
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
    try {
      this.worker?.terminate();
    } catch {
      // already gone
    }
    this.worker = null;
  }

  generate(req: GenerationRequest): Promise<GeneratedLevel | null> {
    return new Promise((resolve, reject) => {
      let worker: WorkerLike;
      try {
        worker = this.ensureWorker();
      } catch {
        reject(new Error("generation worker unavailable"));
        return;
      }
      const id = ++this.seq;
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          this.killWorker(new Error("generation worker timeout"));
          reject(new Error("generation timed out"));
        }
      }, this.timeoutMs);
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      try {
        worker.postMessage({ id, req });
      } catch {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(new Error("generation worker post failed"));
      }
    });
  }
}

export interface PreviewRequest extends GenerationRequest {
  /** The word's pre-generated variants (fallback source). */
  variants: Level[];
}

export type PreviewOutcome =
  | { status: "generated"; result: GeneratedLevel; fromCache: boolean }
  | {
      status: "fallback";
      level: Level;
      arrows: number;
      targetArrows: number;
    }
  | { status: "unavailable"; targetArrows: number }
  | { status: "stale" };

const CACHE_LIMIT = 60;

export class PreviewController {
  private readonly cache = new Map<string, GeneratedLevel>();
  private latestSeq = 0;

  constructor(private readonly transport: GenTransport) {}

  private cacheKey(req: GenerationRequest): string {
    return `${req.wordId}|${req.difficulty}|${req.attempt}`;
  }

  private cachePut(key: string, value: GeneratedLevel): void {
    this.cache.set(key, value);
    while (this.cache.size > CACHE_LIMIT) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }

  async request(req: PreviewRequest): Promise<PreviewOutcome> {
    const seq = ++this.latestSeq;
    const key = this.cacheKey(req);
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return seq === this.latestSeq
        ? { status: "generated", result: cached, fromCache: true }
        : { status: "stale" };
    }
    let result: GeneratedLevel | null = null;
    try {
      result = await this.transport.generate(req);
    } catch {
      result = null;
    }
    if (result !== null) this.cachePut(key, result);
    if (seq !== this.latestSeq) return { status: "stale" };
    if (result !== null) {
      return { status: "generated", result, fromCache: false };
    }
    const target = targetArrowsFor(req.difficulty, req.anchors);
    const index = pickFallbackVariantIndex(
      req.variants.map((v) => v.arrows.length),
      target,
    );
    const level = req.variants[index];
    if (
      level === undefined ||
      validateLevel(level, req.mask).length > 0 ||
      !replay(level, level.solution)
    ) {
      return { status: "unavailable", targetArrows: target };
    }
    return {
      status: "fallback",
      level,
      arrows: level.arrows.length,
      targetArrows: target,
    };
  }
}

/** Trailing-edge debouncer: collapses a burst into one call. */
export function createDebouncer(ms: number): (fn: () => void) => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (fn: () => void) => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn();
    }, ms);
  };
}
