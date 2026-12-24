/**
 * The page's side of the Trap Door engine, with the same shape as BotEngine: bestMove, stop, terminate. A search
 * cannot hear a message while it runs, so stopping ends the worker and the next search starts a fresh one.
 */
import { AbortError } from '../../shared/engine/pool.ts';
import type { TrapRequest } from './trapSearch.ts';

export interface TrapWorkerLike {
  onmessage: ((e: MessageEvent<{ uci?: string; error?: string }>) => void) | null;
  onerror: ((e: unknown) => void) | null;
  postMessage(req: TrapRequest): void;
  terminate(): void;
}

const spawn = (): TrapWorkerLike => new Worker(new URL('./trapWorker.ts', import.meta.url), { type: 'module' }) as unknown as TrapWorkerLike;

export class TrapEngine {
  private worker: TrapWorkerLike | null = null;
  private reject: ((e: Error) => void) | null = null;

  constructor(private readonly make: () => TrapWorkerLike = spawn) {}

  bestMove(req: TrapRequest): Promise<string> {
    this.stop();
    return new Promise<string>((resolve, reject) => {
      const worker = (this.worker ??= this.make());
      this.reject = reject;
      worker.onmessage = (e) => {
        this.reject = null;
        if (e.data.uci) resolve(e.data.uci);
        else reject(new Error(e.data.error ?? 'The engine had no move to play.'));
      };
      worker.onerror = () => {
        this.reject = null;
        this.terminate();
        reject(new Error('The engine stopped.'));
      };
      worker.postMessage(req);
    });
  }

  /** Cancel a running search: its promise rejects with AbortError. */
  stop(): void {
    const reject = this.reject;
    if (!reject) return;
    this.reject = null;
    this.terminate();
    reject(new AbortError());
  }

  terminate(): void {
    this.stop();
    this.worker?.terminate();
    this.worker = null;
  }
}
