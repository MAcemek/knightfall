import { useCallback, useEffect, useRef, useState } from 'react';
import { bucketFor, BUCKET_SIZE, type Glicko, type Puzzle } from '@knightfall/core';
import { db, defaults, getKV, KEYS, setKV, type Attempt, type StreakState } from '../../shared/db.ts';
import { findPuzzle, loadBucket, prefetchAround, puzzleNear } from '../../shared/puzzleSource.ts';
import type { RunnerResult } from '../../shared/PuzzlePlayer/index.ts';
import { nextStreak, parseDifficulty, pendingAction, ratedOutcome, ratedSwitchLocked, stillFits, targetRating, type Difficulty, type PendingRated, type StreakStep } from './logic.ts';

/** How the current puzzle counts. */
export type SessionMode = 'rated' | 'casual' | 'replay';

export type ResultKind = 'gain' | 'loss' | 'hinted' | 'casual-solved' | 'casual-failed' | 'replay-solved' | 'replay-failed';

export interface PuzzleResult {
  kind: ResultKind;
  solved: boolean;
  delta: number;
  ratingAfter?: number;
}

export interface StreakEvent extends StreakStep {
  key: number;
}

const RECENT_LIMIT = 200;

/**
 * Apply one rated result (rating, streak, Attempt row) atomically. If a pending marker exists for
 * `puzzleId` it is cleared in the same transaction, so a result is never applied twice.
 */
async function applyRated(r: { puzzleId: string; puzzleRating: number; solved: boolean; hintsUsed: number; timeMs: number; themes?: string[] }) {
  return db.transaction('rw', db.kv, db.attempts, async () => {
    const player = await getKV<Glicko>(KEYS.puzzleRating, defaults.puzzleRating);
    const streak = await getKV<StreakState>(KEYS.puzzleStreak, defaults.puzzleStreak);
    const rated = ratedOutcome(player, r.puzzleRating, r.solved, r.hintsUsed);
    const step = nextStreak(streak, r.solved, rated.clean);
    if (rated.applied) await setKV(KEYS.puzzleRating, rated.next);
    if (step.streak !== streak) await setKV(KEYS.puzzleStreak, step.streak);
    const pending = await getKV<PendingRated | null>(KEYS.ratedPending, null);
    if (pending?.puzzleId === r.puzzleId) await setKV<PendingRated | null>(KEYS.ratedPending, null);
    const attempt: Attempt = {
      puzzleId: r.puzzleId,
      mode: 'rated',
      solved: r.solved,
      puzzleRating: r.puzzleRating,
      ratingBefore: Math.round(player.rating),
      ratingAfter: Math.round(rated.next.rating),
      delta: rated.delta,
      hintsUsed: r.hintsUsed,
      timeMs: r.timeMs,
      at: Date.now(),
      themes: r.themes,
    };
    await db.attempts.add(attempt);
    return { rated, step };
  });
}

/**
 * Settle a rated puzzle that was started and then left (navigation, reload, closed tab) as a miss. An untouched one
 * stays pending and is shown again. Returns the rating change applied, or null if there was nothing to settle.
 */
export async function settleAbandoned(): Promise<number | null> {
  const pending = await getKV<PendingRated | null>(KEYS.ratedPending, null);
  if (!pending || pendingAction(pending) !== 'miss') return null;
  const { rated } = await applyRated({ ...pending, solved: false, hintsUsed: 0, timeMs: Date.now() - pending.at });
  return rated.delta;
}

/**
 * The untouched puzzle that was left last time, if it was picked at this difficulty and is still in the puzzle set
 * (its marker is dropped if not).
 */
async function waitingPuzzle(difficulty: Difficulty): Promise<Puzzle | null> {
  const pending = await getKV<PendingRated | null>(KEYS.ratedPending, null);
  if (!pending || pendingAction(pending) !== 'resume') return null;
  const p = stillFits(pending.difficulty, difficulty) ? await findPuzzle(pending.puzzleId, pending.puzzleRating) : null;
  if (!p) await setKV<PendingRated | null>(KEYS.ratedPending, null);
  return p;
}

/** The player found a move or took a hint: from now on leaving this puzzle is a miss. */
async function markTouched(puzzleId: string): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const pending = await getKV<PendingRated | null>(KEYS.ratedPending, null);
    if (pending?.puzzleId === puzzleId && !pending.touched) await setKV<PendingRated>(KEYS.ratedPending, { ...pending, touched: true });
  });
}

/** An unrated puzzle leaves only an Attempt row: no rating, no streak, no pending marker. */
async function recordCasual(r: RunnerResult): Promise<void> {
  await db.attempts.add({
    puzzleId: r.puzzle.id,
    mode: 'casual',
    solved: r.solved,
    puzzleRating: r.puzzle.rating,
    hintsUsed: r.hintsUsed,
    timeMs: r.timeMs,
    at: Date.now(),
    themes: r.puzzle.themes,
  });
}

/**
 * Puzzle session: picks puzzles near the player's Glicko rating (shifted by the difficulty), applies the
 * rating/streak rules on the first outcome of a rated one, writes Attempt rows, and prefetches the next puzzle.
 */
export function useRatedSession() {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [mode, setMode] = useState<SessionMode>('rated');
  const [result, setResult] = useState<PuzzleResult | null>(null);
  const [streakEvent, setStreakEvent] = useState<StreakEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /** Rating change from a previously abandoned puzzle that was just settled as a miss. */
  const [abandonedDelta, setAbandonedDelta] = useState<number | null>(null);

  const [rated, setRatedState] = useState(true);
  const [difficulty, setDifficultyState] = useState<Difficulty>('normal');
  /** A move was found or a hint taken on the current puzzle. */
  const [touched, setTouched] = useState(false);

  const modeRef = useRef<SessionMode>('rated');
  const ratedRef = useRef(true);
  const difficultyRef = useRef<Difficulty>('normal');
  const touchedRef = useRef(false);
  /** The current puzzle has had its first outcome. */
  const doneRef = useRef(false);
  const currentId = useRef<string | null>(null);
  const recent = useRef<Set<string>>(new Set());
  const seen = useRef<Map<string, Puzzle>>(new Map());
  const nextRef = useRef<{ difficulty: Difficulty; puzzle: Promise<Puzzle> } | null>(null);
  const writeChain = useRef<Promise<unknown>>(Promise.resolve());
  const loadSeq = useRef(0);
  const loadingRef = useRef(true);
  const eventKey = useRef(0);
  /** A rated puzzle was shown during this mount and has no outcome yet. */
  const unfinished = useRef(false);
  const settledDelta = useRef<number | null>(null);

  const show = useCallback((p: Puzzle, m: SessionMode) => {
    seen.current.set(p.id, p);
    recent.current.add(p.id);
    modeRef.current = m;
    setMode(m);
    setResult(null);
    currentId.current = p.id;
    touchedRef.current = false;
    doneRef.current = false;
    setTouched(false);
    // Left untouched, a rated puzzle waits for the next visit; left after a move or a hint, it is a miss.
    unfinished.current = m === 'rated';
    if (m === 'rated') {
      const mark: PendingRated = { puzzleId: p.id, puzzleRating: p.rating, themes: p.themes, at: Date.now(), difficulty: difficultyRef.current };
      writeChain.current = writeChain.current.then(() => setKV(KEYS.ratedPending, mark)).catch(() => {});
    }
    // Always a fresh object so the runner resets even if the same puzzle comes back.
    setPuzzle({ ...p });
  }, []);

  const fetchNext = useCallback(async (): Promise<Puzzle> => {
    const rating = (await getKV<Glicko>(KEYS.puzzleRating, defaults.puzzleRating)).rating;
    const target = targetRating(rating, difficultyRef.current);
    prefetchAround(target);
    return puzzleNear(target, recent.current);
  }, []);

  const next = useCallback(async () => {
    const seq = ++loadSeq.current;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      // Let the previous result land first so the next pick uses the updated rating.
      await writeChain.current;
      // Left for a replay after starting it: a miss.
      const missed = await settleAbandoned();
      if (missed !== null) setAbandonedDelta(missed);
      const isRated = ratedRef.current;
      let p = isRated ? await waitingPuzzle(difficultyRef.current) : null;
      if (!p) {
        const prefetched = nextRef.current;
        nextRef.current = null;
        p = prefetched && stillFits(prefetched.difficulty, difficultyRef.current) ? await prefetched.puzzle.catch(() => null) : null;
        if (!p || recent.current.has(p.id)) p = await fetchNext();
      }
      if (seq !== loadSeq.current) return;
      // The switch may have been turned while this loaded.
      show(p, ratedRef.current ? 'rated' : 'casual');
    } catch (e) {
      if (seq === loadSeq.current) setError((e as Error).message || 'Could not load a puzzle.');
    } finally {
      if (seq === loadSeq.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [fetchNext, show]);

  // First load: remember recently attempted ids so we don't repeat them.
  useEffect(() => {
    let alive = true;
    void (async () => {
      // Read the choices first: an unrated player must never get a pending marker.
      try {
        ratedRef.current = await getKV<boolean>(KEYS.puzzleRated, true);
        difficultyRef.current = parseDifficulty(await getKV<unknown>(KEYS.puzzleDifficulty, 'normal'));
      } catch {
        /* keep rated, Normal */
      }
      setRatedState(ratedRef.current);
      setDifficultyState(difficultyRef.current);
      try {
        const rows = await db.attempts.orderBy('at').reverse().limit(RECENT_LIMIT).toArray();
        for (const r of rows) recent.current.add(r.puzzleId);
      } catch {
        /* first run or private mode: start fresh */
      }
      // A puzzle started and left last time (reload / closed tab) counts as a miss.
      const settle = writeChain.current.then(settleAbandoned);
      writeChain.current = settle.catch(() => {});
      const delta = await settle.catch(() => null);
      // Kept in a ref so the notice survives React StrictMode's dev unmount/remount.
      if (delta !== null) settledDelta.current = delta;
      if (!alive) return;
      if (settledDelta.current !== null) setAbandonedDelta(settledDelta.current);
      settledDelta.current = null;
      void next();
    })();
    return () => {
      alive = false;
      // Navigating away inside the app mid-puzzle: settle it right away if it was started. (Only for a puzzle shown during
      // this mount, so React StrictMode's dev remount doesn't silently settle a leftover from a reload.)
      if (unfinished.current) writeChain.current = writeChain.current.then(settleAbandoned).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Call when the player finds a move or takes a hint. */
  const touch = useCallback((puzzleId: string) => {
    if (currentId.current !== puzzleId) return;
    touchedRef.current = true;
    setTouched(true);
    if (modeRef.current !== 'rated' || !unfinished.current) return;
    writeChain.current = writeChain.current.then(() => markTouched(puzzleId)).catch(() => {});
  }, []);

  const onComplete = useCallback(
    (r: RunnerResult) => {
      if (modeRef.current === 'replay') {
        setResult({ kind: r.solved ? 'replay-solved' : 'replay-failed', solved: r.solved, delta: 0 });
        return;
      }
      doneRef.current = true;
      setAbandonedDelta(null);
      unfinished.current = false;
      const prefetch = (rating: number) => {
        const d = difficultyRef.current;
        nextRef.current = { difficulty: d, puzzle: puzzleNear(targetRating(rating, d), recent.current) };
        nextRef.current.puzzle.catch(() => {});
      };
      if (modeRef.current === 'casual') {
        setResult({ kind: r.solved ? 'casual-solved' : 'casual-failed', solved: r.solved, delta: 0 });
        writeChain.current = writeChain.current
          .then(async () => {
            await recordCasual(r);
            prefetch((await getKV<Glicko>(KEYS.puzzleRating, defaults.puzzleRating)).rating);
          })
          .catch((e) => {
            console.error('Failed to record attempt', e);
            setError('Could not save your result.');
          });
        return;
      }
      const job = writeChain.current.then(async () => {
        const { rated, step } = await applyRated({
          puzzleId: r.puzzle.id,
          puzzleRating: r.puzzle.rating,
          solved: r.solved,
          hintsUsed: r.hintsUsed,
          timeMs: r.timeMs,
          themes: r.puzzle.themes,
        });
        setResult({
          kind: !r.solved ? 'loss' : rated.applied ? 'gain' : 'hinted',
          solved: r.solved,
          delta: rated.delta,
          ratingAfter: Math.round(rated.next.rating),
        });
        setStreakEvent({ ...step, key: ++eventKey.current });
        // Warm up the next puzzle at the new rating.
        prefetch(rated.next.rating);
      });
      writeChain.current = job.catch((e) => {
        console.error('Failed to record attempt', e);
        setError('Could not save your result.');
      });
    },
    [],
  );

  const save = useCallback((key: string, value: unknown) => {
    writeChain.current = writeChain.current.then(() => setKV(key, value)).catch(() => {});
  }, []);

  /** The Rated switch. Ignored while a started rated puzzle has no result. */
  const setRated = useCallback(
    (on: boolean) => {
      if (ratedSwitchLocked(modeRef.current, touchedRef.current, doneRef.current)) return;
      ratedRef.current = on;
      setRatedState(on);
      save(KEYS.puzzleRated, on);
      if (!on) {
        // An untouched rated puzzle stays on the board, now unrated. A finished one keeps its label.
        if (modeRef.current === 'rated' && unfinished.current) {
          unfinished.current = false;
          modeRef.current = 'casual';
          setMode('casual');
          save(KEYS.ratedPending, null);
        }
      } else if (modeRef.current !== 'rated') {
        void next();
      }
    },
    [next, save],
  );

  /** Loads a new puzzle at once if this one is untouched, otherwise counts from the next one. */
  const setDifficulty = useCallback(
    (d: Difficulty) => {
      if (d === difficultyRef.current) return;
      difficultyRef.current = d;
      setDifficultyState(d);
      save(KEYS.puzzleDifficulty, d);
      nextRef.current = null;
      if (loadingRef.current || (modeRef.current !== 'replay' && !touchedRef.current && !doneRef.current)) void next();
    },
    [next, save],
  );

  /** Replay a puzzle from history (unrated). */
  const replay = useCallback(
    async (puzzleId: string, puzzleRating: number) => {
      const seq = ++loadSeq.current;
      setError(null);
      let p = seen.current.get(puzzleId) ?? null;
      if (!p) {
        setLoading(true);
        const b = bucketFor(puzzleRating);
        for (const bucket of [b, b - BUCKET_SIZE, b + BUCKET_SIZE]) {
          try {
            p = (await loadBucket(bucket)).find((x) => x.id === puzzleId) ?? null;
          } catch {
            p = null;
          }
          if (p) break;
        }
        if (seq !== loadSeq.current) return;
        setLoading(false);
      }
      if (!p) {
        setError('That puzzle is no longer in the local puzzle set.');
        return;
      }
      show(p, 'replay');
    },
    [show],
  );

  const locked = ratedSwitchLocked(mode, touched, result !== null);

  return { puzzle, mode, result, streakEvent, error, loading, abandonedDelta, rated, difficulty, locked, setRated, setDifficulty, next, replay, touch, onComplete };
}
