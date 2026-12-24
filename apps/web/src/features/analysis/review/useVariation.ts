import { useEffect, useMemo, useRef, useState } from 'react';
import { terminalEval, type AnalysedMove, type OpeningTable, type PositionEval } from '@knightfall/core';
import { loadOpenings } from '../../../shared/analysis/index.ts';
import { ENGINES, getEnginePool, REVIEW_MULTIPV, type EngineId } from '../../../shared/engine/index.ts';
import { labelVariation, positionsToEvaluate, variationFens, type VariationStep } from './variationLogic.ts';

export interface VariationState {
  /** One per variation move; null while it is being checked. */
  labels: readonly (AnalysedMove | null)[];
  /** Finished evaluation of a position, or the partial one of the position now being searched. */
  evalAt: (fen: string) => PositionEval | undefined;
  /** Nothing is waiting for the engine, so the live search may use it. */
  ready: boolean;
  /** The engine failed on a position the move at the cursor needs. */
  failed: boolean;
}

const NO_LABELS: readonly null[] = [];

/** Above the live search (10) and the game analysis. */
const PRIORITY = 1000;

/**
 * Evaluates the positions of the explored variation at the review's own depth and labels its moves. Finished
 * evaluations are cached by FEN for this review, so stepping back or replaying is instant.
 */
export function useVariation({ exploration, evals, engine, gameMoves }: {
  /** Null when not exploring (or before the report exists): every search of the variation is then dropped. */
  exploration: { startFen: string; basePly: number; moves: VariationStep[]; cursor: number } | null;
  evals: readonly (PositionEval | undefined)[];
  engine: EngineId;
  gameMoves: readonly AnalysedMove[];
}): VariationState {
  const store = useRef({ engine, known: new Map<string, PositionEval>(), failed: new Set<string>() });
  if (store.current.engine !== engine) store.current = { engine, known: new Map(), failed: new Set() };
  const { known, failed } = store.current;

  const [version, setVersion] = useState(0);
  const [partial, setPartial] = useState<PositionEval | null>(null);
  const [openings, setOpenings] = useState<OpeningTable | null | undefined>(undefined);

  const startFen = exploration?.startFen;
  const basePly = exploration?.basePly ?? 0;
  const moves = exploration?.moves;
  const cursor = exploration?.cursor ?? 0;
  const fens = useMemo(() => (startFen && moves ? variationFens(startFen, moves) : []), [startFen, moves]);

  // The game's own evaluation of the start position needs no new search.
  const stored = startFen ? evals[basePly] : undefined;
  if (stored && stored.fen === startFen && !known.has(stored.fen)) known.set(stored.fen, stored);
  if (!exploration) failed.clear();

  const wanted = positionsToEvaluate(fens, cursor, known);
  const needed = wanted.filter((fen) => !failed.has(fen));
  const neededKey = needed.join('|');
  const current = useRef<string | undefined>(undefined);
  current.current = fens[cursor];

  const jobs = useRef(new Map<string, AbortController>());
  // Leaving the page or changing the engine drops every search (declared first: it runs before the one below).
  useEffect(() => {
    const running = jobs.current;
    return () => {
      for (const ctl of running.values()) ctl.abort();
      running.clear();
    };
  }, [engine]);

  useEffect(() => {
    const running = jobs.current;
    for (const [fen, ctl] of running) {
      if (needed.includes(fen)) continue;
      ctl.abort();
      running.delete(fen);
    }
    needed.forEach((fen, i) => {
      if (running.has(fen)) return;
      const ctl = new AbortController();
      running.set(fen, ctl);
      const cache = store.current;
      const finish = (e: PositionEval | null) => {
        if (running.get(fen) !== ctl) return; // dropped: nobody is waiting for it
        running.delete(fen);
        if (e) cache.known.set(fen, e);
        else cache.failed.add(fen);
        setVersion((v) => v + 1);
      };
      try {
        getEnginePool(engine)
          .evaluate({
            fen,
            depth: ENGINES[engine].depth,
            multiPv: REVIEW_MULTIPV,
            fresh: true,
            priority: PRIORITY - i,
            signal: ctl.signal,
            onUpdate: (e) => {
              if (!ctl.signal.aborted && current.current === fen) setPartial(e);
            },
          })
          .then(finish, () => finish(null));
      } catch {
        finish(null);
      }
    });
    // `needed` is covered by its key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [neededKey, engine]);

  const exploring = exploration !== null;
  useEffect(() => {
    if (exploring) void loadOpenings().then(setOpenings);
  }, [exploring]);

  // Only finished evaluations (never the partial or live ones) label a move, so a label does not change once given.
  const labels = useMemo(
    () => (startFen && moves && openings !== undefined ? labelVariation({ startFen, basePly, moves, known, openings, gameMoves }) : (moves?.map(() => null) ?? NO_LABELS)),
    // `version` stands for the contents of `known`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [startFen, basePly, moves, openings, gameMoves, known, version],
  );

  return {
    labels,
    evalAt: (fen) => known.get(fen) ?? terminalEval(fen) ?? (partial?.fen === fen ? partial : undefined),
    ready: needed.length === 0,
    failed: needed.length < wanted.length,
  };
}
