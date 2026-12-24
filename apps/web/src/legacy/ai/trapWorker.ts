/** Runs the Trap Door engine off the main thread. One request, one answer. */
import { trapBestMove } from './trapSearch.ts';
import type { TrapRequest } from './trapSearch.ts';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<TrapRequest>) => void) | null;
  postMessage: (m: { uci: string } | { error: string }) => void;
};

scope.onmessage = (e) => {
  try {
    scope.postMessage({ uci: trapBestMove(e.data) });
  } catch (err) {
    scope.postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
