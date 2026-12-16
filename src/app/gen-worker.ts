import {
  generateVerifiedLevel,
  type GenerationRequest,
} from "./difficulty-gen";

/**
 * Generation worker (Issue #18): runs the exact same verified
 * pipeline as the main thread (generate -> validate -> replay), off
 * the UI thread, and posts the result back by request id.
 */

interface WorkerScope {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
}

const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (event: MessageEvent) => {
  const data = event.data as { id?: number; req?: GenerationRequest };
  if (typeof data?.id !== "number" || data.req === undefined) return;
  let result = null;
  try {
    result = generateVerifiedLevel(data.req);
  } catch {
    result = null;
  }
  scope.postMessage({ id: data.id, result });
};
