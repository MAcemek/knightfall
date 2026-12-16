import { useCallback, useEffect, useRef, useState } from 'react';
import { parsePgnGame } from '@knightfall/core';
import { getKV, KEYS, setKV } from '../../shared/db.ts';
import { saveGames } from '../../shared/analysis/index.ts';
import { gameFromPgn } from '../../shared/importers/index.ts';
import { sfx } from '../../shared/fx/sound.ts';
import type { ClockSpec } from '../clocks/clockLogic.ts';
import type { VariantKey } from '../rules/index.ts';
import {
  applyOtbMove, drawOtb, flaggedOtb, otbPgn, otbTimeToFlag, pauseOtb, resignOtb, resumeOtb, sanitizeOtbGame, startOtb, takeBackOtb, timeOutOtb,
  toSavedOtb, uciFromBoard,
  type OtbGame, type OtbNames, type Side,
} from './otbLogic.ts';
import { defaultPrefs, sanitizeOtbPrefs, type OtbPrefs } from './otbSetup.ts';

export interface NewOtbOptions {
  variant: VariantKey;
  clock: ClockSpec | null;
  flip: boolean;
  turnPieces?: boolean;
  names: OtbNames;
}

const SAVE_EVERY_MS = 5000;
const TICK_MS = 200;

/**
 * Everything one over-the-board game needs: the saved game, the clocks and the actions. The state lives in
 * `gameRef` (always current) and is mirrored into React state for drawing; callbacks read the ref so they never
 * act on a stale game.
 */
export function useOtbGame() {
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<OtbGame | null>(null);
  const [prefs, setPrefs] = useState<OtbPrefs>(() => defaultPrefs());
  const [game, setGame] = useState<OtbGame | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const gameRef = useRef<OtbGame | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  /** Run a storage task after every earlier one, so a late save can never undo a later clear. */
  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(task);
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  const persist = useCallback(() => {
    void enqueue(async () => {
      const g = gameRef.current;
      if (!g || g.status === 'over') return;
      await setKV(KEYS.otbGame, toSavedOtb(g, Date.now()));
    }).catch(() => undefined);
  }, [enqueue]);

  const clearSaved = useCallback(() => {
    void enqueue(() => setKV(KEYS.otbGame, null)).catch(() => undefined);
  }, [enqueue]);

  const commit = useCallback(
    (next: OtbGame | null) => {
      const prev = gameRef.current;
      gameRef.current = next;
      setGame(next);
      if (next && next.status === 'over') {
        // A finished game no longer resumes.
        if (!prev || prev.status !== 'over') clearSaved();
      } else if (next && (!prev || prev.id !== next.id || prev.moves.length !== next.moves.length)) persist();
    },
    [persist, clearSaved],
  );

  /* ---------- saved game ---------- */

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getKV<unknown>(KEYS.otbGame, null), getKV<unknown>(KEYS.legacyOtbPrefs, null)])
      .then(([raw, rawPrefs]) => {
        if (cancelled) return;
        setSaved(sanitizeOtbGame(raw));
        setPrefs(sanitizeOtbPrefs(rawPrefs));
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------- the running clock and flagging ---------- */

  const status = game?.status ?? null;
  const gameId = game?.id ?? null;
  const timed = !!game?.clock;
  const turnStartedAt = game?.turnStartedAt ?? null;
  const plies = game?.moves.length ?? 0;
  useEffect(() => {
    if (status !== 'playing' || !timed) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      const g = gameRef.current;
      if (!g) return;
      const side = flaggedOtb(g, t);
      if (side) commit(timeOutOtb(g, side, t));
    };
    tick();
    const id = setInterval(tick, TICK_MS);
    // The interval only redraws; this timer fires the moment the running clock reaches zero.
    const g = gameRef.current;
    const left = g ? otbTimeToFlag(g, Date.now()) : null;
    const flagTimer = left !== null && Number.isFinite(left) ? setTimeout(tick, left + 1) : null;
    return () => {
      clearInterval(id);
      if (flagTimer !== null) clearTimeout(flagTimer);
    };
  }, [status, timed, gameId, turnStartedAt, plies, commit]);

  /* ---------- saving while playing ---------- */

  const active = game !== null && game.status !== 'over';
  useEffect(() => {
    if (!active) return;
    const id = setInterval(persist, SAVE_EVERY_MS);
    const onHide = () => {
      if (document.visibilityState === 'hidden') persist();
    };
    window.addEventListener('pagehide', persist);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearInterval(id);
      window.removeEventListener('pagehide', persist);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [active, persist]);

  // Leaving the page pauses a timed game and keeps it.
  useEffect(
    () => () => {
      const g = gameRef.current;
      if (g && g.status === 'playing' && g.clock) gameRef.current = pauseOtb(g, Date.now());
      persist();
    },
    [persist],
  );

  /* ---------- keep the screen awake while a game is running ---------- */

  useEffect(() => {
    if (status !== 'playing') return;
    let lock: WakeLockSentinel | null = null;
    let dead = false;
    const request = () => {
      if (dead || lock || !navigator.wakeLock) return;
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (dead) {
            void l.release().catch(() => undefined);
            return;
          }
          lock = l;
          l.addEventListener('release', () => {
            if (lock === l) lock = null;
          });
        })
        .catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') request();
    };
    request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      dead = true;
      document.removeEventListener('visibilitychange', onVisible);
      const l = lock;
      lock = null;
      if (l) void l.release().catch(() => undefined);
    };
  }, [status, gameId]);

  /* ---------- actions ---------- */

  const start = useCallback(
    (o: NewOtbOptions) => {
      const g = startOtb({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, now: Date.now(), ...o });
      // Starting replaces the saved game, so the setup screen must not offer it again.
      setSaved(null);
      commit(g);
    },
    [commit],
  );

  const continueSaved = useCallback(() => {
    const g = saved;
    if (!g) return;
    setSaved(null);
    commit(resumeOtb(g, Date.now()));
  }, [saved, commit]);

  const discardSaved = useCallback(() => {
    setSaved(null);
    clearSaved();
  }, [clearSaved]);

  /** Play a move in its stored form (a drop is "N@e4"). */
  const move = useCallback(
    (uci: string) => {
      const g = gameRef.current;
      if (!g || g.status !== 'playing') return;
      const r = applyOtbMove(g, uci, Date.now());
      if (r.kind === 'illegal') return;
      if (r.kind === 'moved') {
        if (r.san.startsWith('O-O')) sfx.castle();
        else if (r.san.includes('=')) sfx.promote();
        else if (r.san.includes('+') || r.san.includes('#')) sfx.check();
        else if (r.capture) sfx.capture();
        else sfx.move();
      }
      commit(r.state);
    },
    [commit],
  );

  /** Play a move as the board reports it (from, to, promotion letter). */
  const boardMove = useCallback(
    (boardUci: string) => {
      const g = gameRef.current;
      const uci = g ? uciFromBoard(g, boardUci) : null;
      if (uci) move(uci);
    },
    [move],
  );

  const savePrefs = useCallback((p: OtbPrefs) => {
    setPrefs(p);
    void setKV(KEYS.legacyOtbPrefs, p).catch(() => undefined);
  }, []);

  const takeBack = useCallback(() => {
    const g = gameRef.current;
    if (g) commit(takeBackOtb(g, Date.now()));
  }, [commit]);

  const pause = useCallback(() => {
    const g = gameRef.current;
    if (g) commit(pauseOtb(g, Date.now()));
  }, [commit]);

  const resume = useCallback(() => {
    const g = gameRef.current;
    if (g) commit(resumeOtb(g, Date.now()));
  }, [commit]);

  const resign = useCallback(
    (side: Side) => {
      const g = gameRef.current;
      if (g && g.status !== 'over') commit(resignOtb(g, side, Date.now()));
    },
    [commit],
  );

  const draw = useCallback(() => {
    const g = gameRef.current;
    if (g && g.status !== 'over') commit(drawOtb(g, Date.now()));
  }, [commit]);

  /** Back to the setup screen. A game still going is thrown away. */
  const leave = useCallback(() => {
    if (gameRef.current) clearSaved();
    commit(null);
  }, [commit, clearSaved]);

  /** The PGN of the game as it stands. */
  const pgn = useCallback((): string | null => {
    const g = gameRef.current;
    return g ? otbPgn(g, new Date(g.startedAt)) : null;
  }, []);

  /** Store the game so it can be reviewed. Resolves with the key of the stored game. */
  const review = useCallback(async (): Promise<string> => {
    const text = pgn();
    if (!text) throw new Error('There is no game to review.');
    const parsed = parsePgnGame(text);
    if (!parsed.ok) throw new Error(parsed.error);
    const stored = gameFromPgn(parsed.game, Date.now());
    await saveGames([stored]);
    return stored.key;
  }, [pgn]);

  return { loaded, saved, prefs, savePrefs, game, now, start, continueSaved, discardSaved, move, boardMove, takeBack, pause, resume, resign, draw, leave, pgn, review };
}

export type OtbGameApi = ReturnType<typeof useOtbGame>;
