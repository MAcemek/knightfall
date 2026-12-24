import { useCallback, useEffect, useRef, useState } from 'react';
import { parsePgnGame } from '@knightfall/core';
import { getKV, KEYS, setKV } from '../../shared/db.ts';
import { saveGames } from '../../shared/analysis/index.ts';
import { BotEngine } from '../../shared/engine/botEngine.ts';
import { isAbortError } from '../../shared/engine/pool.ts';
import { workerTransport } from '../../shared/engine/uci.ts';
import { sfx } from '../../shared/fx/sound.ts';
import { gameFromPgn } from '../../shared/importers/index.ts';
import { getPlayerName } from '../../shared/profile.ts';
import { engineSetup, engineStart, levelSettings } from '../game/gameLogic.ts';
import {
  aiPgn, applyAiMove, DEFAULT_AI_PREFS, isEngineTurn, moveSoundKind, ownEngineTurn, resignAi, sanitizeAiGame, sanitizeAiPrefs, startAi, takeBackAi,
  type AiGame, type AiPrefs,
} from './aiLogic.ts';
import { TrapEngine } from './trapEngine.ts';

/** The engine waits this long before it moves, so a reply never lands the instant a move is made. */
export const ENGINE_DELAY_MS = 500;

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/**
 * Everything one game against the computer needs: the saved game, the engine and the actions. The state lives in
 * `gameRef` (always current) and is mirrored into React state for drawing. The engine is a Web Worker: the page only
 * posts messages to it.
 */
export function useAiGame() {
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<AiGame | null>(null);
  const [prefs, setPrefs] = useState<AiPrefs>(DEFAULT_AI_PREFS);
  const [game, setGame] = useState<AiGame | null>(null);
  /** True when the engine failed or sent a move that is not legal. */
  const [engineFailed, setEngineFailed] = useState(false);
  /** Bumped by Retry: a fresh engine and a fresh search. */
  const [attempt, setAttempt] = useState(0);

  const gameRef = useRef<AiGame | null>(null);
  const engineRef = useRef<BotEngine | null>(null);
  /** Knightfall's own engine (Trap Door). It starts its worker only when first asked for a move. */
  const trapRef = useRef<TrapEngine | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  /** Run a storage task after every earlier one, so a late save can never undo a later clear. */
  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(task);
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  const commit = useCallback(
    (next: AiGame | null) => {
      gameRef.current = next;
      setGame(next);
      setEngineFailed(false);
      // A game still going is kept; a finished (or left) one no longer resumes.
      void enqueue(() => setKV(KEYS.legacyAiGame, next && next.status === 'playing' ? next : null)).catch(() => undefined);
    },
    [enqueue],
  );

  /* ---------- saved game and prefs ---------- */

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getKV<unknown>(KEYS.legacyAiGame, null), getKV<unknown>(KEYS.legacyAiPrefs, null)])
      .then(([rawGame, rawPrefs]) => {
        if (cancelled) return;
        setSaved(sanitizeAiGame(rawGame));
        setPrefs(sanitizeAiPrefs(rawPrefs));
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------- the engine: one per game ---------- */

  const gameId = game?.id ?? null;
  const variant = game?.variant ?? null;
  const level = game?.level ?? null;
  const playing = game?.status === 'playing';
  useEffect(() => {
    if (!gameId || !variant || !level || !playing) return;
    const setup = engineSetup(variant);
    if (!setup) {
      setEngineFailed(true);
      return;
    }
    let engine: BotEngine;
    try {
      engine = new BotEngine(workerTransport(setup.url), [['Skill Level', String(levelSettings(level).skill)], ...setup.options]);
    } catch {
      setEngineFailed(true);
      return;
    }
    engineRef.current = engine;
    engine.ready().catch(() => {
      if (engineRef.current === engine) setEngineFailed(true);
    });
    const trap = variant === 'trapDoor' ? new TrapEngine() : null;
    trapRef.current = trap;
    return () => {
      if (engineRef.current === engine) engineRef.current = null;
      engine.terminate();
      trap?.terminate();
      if (trapRef.current === trap) trapRef.current = null;
    };
  }, [gameId, variant, level, playing, attempt]);

  /* ---------- the engine's turn ---------- */

  const movesLength = game?.moves.length ?? 0;
  const engineTurn = !!game && isEngineTurn(game);
  useEffect(() => {
    if (!engineTurn || engineFailed) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const g = gameRef.current;
      const engine = engineRef.current;
      if (cancelled || !g || !engine || !isEngineTurn(g)) return;
      const { moveTimeMs, depth } = levelSettings(g.level);
      const start = engineStart(g.variant, g.startFen);
      const ucis = g.moves.map((m) => m.uci);
      const trap = trapRef.current;
      const search =
        trap && ownEngineTurn(g)
          ? trap.bestMove({ startFen: start, ucis, level: g.level, moveTimeMs })
          : engine.bestMove(start, ucis, { moveTimeMs, depth });
      search
        .then((uci) => {
          if (cancelled) return;
          const cur = gameRef.current;
          if (!cur || cur.id !== g.id || cur.moves.length !== g.moves.length) return;
          const next = applyAiMove(cur, uci);
          if (!next) {
            setEngineFailed(true);
            return;
          }
          sfx[moveSoundKind(next.moves[next.moves.length - 1].san)]();
          commit(next);
        })
        .catch((e: unknown) => {
          if (isAbortError(e) || cancelled) return;
          setEngineFailed(true);
        });
    }, ENGINE_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      engineRef.current?.stop();
      trapRef.current?.stop();
    };
  }, [gameId, movesLength, engineTurn, engineFailed, attempt, commit]);

  /* ---------- actions ---------- */

  const start = useCallback(
    (p: AiPrefs) => {
      const g = startAi({ id: newId(), now: Date.now(), variant: p.variant, level: p.level, color: p.color, random: Math.random });
      setPrefs(p);
      void setKV(KEYS.legacyAiPrefs, p).catch(() => undefined);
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
    commit(g);
  }, [saved, commit]);

  const discardSaved = useCallback(() => {
    setSaved(null);
    void enqueue(() => setKV(KEYS.legacyAiGame, null)).catch(() => undefined);
  }, [enqueue]);

  /** The person's move, as UCI. Ignored when it is not their turn. */
  const move = useCallback(
    (uci: string) => {
      const g = gameRef.current;
      if (!g || g.status !== 'playing' || isEngineTurn(g)) return;
      const next = applyAiMove(g, uci);
      if (!next) return;
      sfx[moveSoundKind(next.moves[next.moves.length - 1].san)]();
      commit(next);
    },
    [commit],
  );

  const takeBack = useCallback(() => {
    const g = gameRef.current;
    const next = g ? takeBackAi(g) : null;
    if (next) commit(next);
  }, [commit]);

  const resign = useCallback(() => {
    const g = gameRef.current;
    if (g && g.status === 'playing') commit(resignAi(g));
  }, [commit]);

  /** Same variant, level and colour choice, a new game (a new random side or Chess960 position when those are random). */
  const newGame = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    const p: AiPrefs = { variant: g.variant, level: g.level, color: prefs.color };
    commit(startAi({ id: newId(), now: Date.now(), ...p, random: Math.random }));
  }, [commit, prefs.color]);

  /** Back to the setup screen. A game still going is thrown away. */
  const leave = useCallback(() => commit(null), [commit]);

  const retry = useCallback(() => {
    setEngineFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  /** The PGN of the game as it stands. */
  const pgn = useCallback(async (): Promise<string | null> => {
    const g = gameRef.current;
    if (!g) return null;
    const name = await getPlayerName().catch(() => 'You');
    return aiPgn(g, name);
  }, []);

  /** Store the game so it can be reviewed. Resolves with the key of the stored game. */
  const review = useCallback(async (): Promise<string> => {
    const text = await pgn();
    if (!text) throw new Error('There is no game to review.');
    const parsed = parsePgnGame(text);
    if (!parsed.ok) throw new Error(parsed.error);
    const stored = gameFromPgn(parsed.game, Date.now());
    await saveGames([stored]);
    return stored.key;
  }, [pgn]);

  return { loaded, saved, prefs, game, engineFailed, start, continueSaved, discardSaved, move, takeBack, resign, newGame, leave, retry, pgn, review };
}

export type AiGameApi = ReturnType<typeof useAiGame>;
