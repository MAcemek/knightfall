import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Puzzle } from '@knightfall/core';
import { Board } from '../../shared/Board/index.ts';
import { sfx } from '../../shared/fx/index.ts';
import { isTrainableTheme } from '../../shared/themes.ts';
import { Button, GameLayout, Icons, Panel } from '../../shared/ui.tsx';
import { fenAfterMove } from '../blundercheck/blunderLogic.ts';
import { useHotkeys } from '../puzzles/useHotkeys.ts';
import { THEME_GUIDES } from '../train/themeGuides.ts';
import { nextPattern, options, PATTERN_DAY, PATTERNS, resultLine, type PatternSet } from './patternLogic.ts';
import { loadPattern, patternRating, readPatternStats, recordPatternResult } from './patternStore.ts';

/** One round of "Spot the pattern": name the pattern of 10 positions. */

const STEP_MS = 700;

interface Round {
  id: string;
  puzzle: Puzzle;
  options: string[];
}

const sq = (uci: string): [string, string] => [uci.slice(0, 2), uci.slice(2, 4)];
const linkClass = 'inline-flex min-h-11 items-center text-sm font-semibold text-ember-400 hover:text-ember-300';

/** "How it works" and "Practise", for the patterns that have a guide or a theme trainer. */
export function PatternLinks({ id }: { id: string }) {
  if (!isTrainableTheme(id)) return null;
  return (
    <span className="flex flex-wrap gap-x-4">
      {THEME_GUIDES[id] && (
        <Link to={`/train/themes/guide/${id}`} className={linkClass}>
          How it works
        </Link>
      )}
      <Link to={`/train/theme/${id}`} className={linkClass}>
        Practise
      </Link>
    </span>
  );
}

export function PatternDrill({ set, focus, onAgain, onExit }: { set: PatternSet; focus: string | null; onAgain: () => void; onExit: () => void }) {
  /** The question to show. A new object asks for a load. */
  const [want, setWant] = useState<{ n: number; previous: string | null }>({ n: 1, previous: null });
  const [round, setRound] = useState<(Round & { n: number }) | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [step, setStep] = useState<number | null>(null);
  const [missed, setMissed] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const used = useRef(new Set<string>());
  const ahead = useRef<Promise<Round> | null>(null);
  /** The question answered last: a second click or key press saves nothing. */
  const answered = useRef(0);
  const focusRef = useRef(focus);
  focusRef.current = focus;

  useEffect(() => {
    let alive = true;
    const prepare = async (previous: string | null): Promise<Round> => {
      const id = nextPattern(await readPatternStats(), set, focusRef.current, previous, Math.random);
      const puzzle = await loadPattern(id, set, await patternRating(), used.current, Math.random);
      used.current.add(puzzle.id);
      return { id, puzzle, options: options(id, puzzle, set, Math.random) };
    };
    const current = ahead.current ?? prepare(want.previous);
    ahead.current = null;
    current.then(
      (r) => {
        if (!alive) return;
        setRound({ ...r, n: want.n });
        setPicked(null);
        setStep(null);
        if (want.n < PATTERN_DAY) {
          ahead.current = prepare(r.id);
          ahead.current.catch(() => {}); // an error here is shown when that question is asked for
        }
      },
      () => {
        if (alive) setFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [want, set]);

  /** Small phones: the Next row must not stay behind the bottom bar. Scrolls only when it is hidden. */
  const actions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picked) actions.current?.scrollIntoView({ block: 'nearest' });
  }, [picked]);

  const loading = !round || round.n !== want.n;
  const puzzle = round?.puzzle;
  const setup = puzzle?.opponentFirst ? puzzle.moves[0] : null;
  const solution = puzzle ? puzzle.moves.slice(setup ? 1 : 0) : [];
  const playing = step !== null && step < solution.length;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setStep((s) => (s === null ? s : s + 1)), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, step]);

  const choose = (id: string) => {
    if (!round || loading || picked || done || answered.current === round.n) return;
    answered.current = round.n;
    const right = id === round.id;
    setPicked(id);
    if (right) sfx.correct();
    else {
      sfx.wrong();
      setMissed((m) => [...m, round.id]);
    }
    recordPatternResult(round.id, right).catch(() => setSaveFailed(true));
  };

  const next = () => {
    if (!round || !picked || loading) return;
    if (round.n >= PATTERN_DAY) setDone(true);
    else setWant({ n: round.n + 1, previous: round.id });
  };

  const retry = () => {
    setFailed(false);
    setWant((w) => ({ ...w }));
  };

  useHotkeys(
    {
      ...Object.fromEntries(
        [0, 1, 2, 3].map((i) => [String(i + 1), () => (round && !picked && !loading ? choose(round.options[i]) : false)]),
      ),
      enter: () => (picked && !loading ? next() : false),
    },
    !done && !failed,
  );

  if (done) {
    const list = [...new Set(missed)];
    return (
      <Panel className="space-y-3">
        <h2 className="text-lg font-extrabold" role="status">
          {PATTERN_DAY - missed.length} of {PATTERN_DAY} named
        </h2>
        {list.length > 0 && (
          <>
            <p className="text-sm text-ink-300">Look again at these:</p>
            <ul className="space-y-2">
              {list.map((id) => (
                <li key={id} className="rounded-xl bg-ink-800/70 px-3 py-2">
                  <p className="font-semibold">{PATTERNS[id].label}</p>
                  <p className="text-sm text-ink-400">{PATTERNS[id].what}</p>
                  <PatternLinks id={id} />
                </li>
              ))}
            </ul>
          </>
        )}
        {saveFailed && <p className="text-sm text-bad-400">Could not save your answers.</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={onAgain}>
            Another {PATTERN_DAY}
          </Button>
          <Button variant="ghost" onClick={onExit}>
            Done
          </Button>
        </div>
      </Panel>
    );
  }

  if (failed) {
    return (
      <Panel className="space-y-3">
        <p role="alert">The puzzle could not be loaded. Check your connection and try again.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={retry}>
            Retry
          </Button>
          <Button variant="ghost" onClick={onExit}>
            Back
          </Button>
        </div>
      </Panel>
    );
  }

  if (!round || !puzzle) {
    return (
      <p className="text-sm text-ink-400" role="status">
        Loading.
      </p>
    );
  }

  let fen = setup ? (fenAfterMove(puzzle.fen, setup) ?? puzzle.fen) : puzzle.fen;
  const white = fen.split(' ')[1] === 'w';
  let lastMove = setup ? sq(setup) : null;
  for (const move of solution.slice(0, step ?? 0)) {
    fen = fenAfterMove(fen, move) ?? fen;
    lastMove = sq(move);
  }
  const [from, to] = sq(solution[0] ?? '');
  const right = picked === round.id;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-base font-extrabold">Spot the pattern</h2>
        <span className="ml-auto font-mono text-sm font-bold text-ink-300">
          {round.n} of {PATTERN_DAY}
        </span>
        <button type="button" onClick={onExit} className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-ink-400 hover:text-ink-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400">
          End
        </button>
      </div>
      <GameLayout
        boardCap="max(12rem,calc(100dvh - 22rem))"
        board={
          <Board
            fen={fen}
            orientation={white ? 'white' : 'black'}
            lastMove={lastMove}
            arrows={picked && !step && to ? [{ from, to, color: 'green' }] : []}
            positionKey={round.n}
            annotationKey={`${round.n}-${step ?? ''}`}
          />
        }
        side={
          <div className="space-y-2">
            <p role="status" aria-live="polite" className={`flex min-h-11 items-center font-extrabold leading-snug ${picked ? (right ? 'text-good-400' : 'text-bad-400') : ''}`}>
              {picked ? resultLine(round.id, right) : `${white ? 'White' : 'Black'} to move. Which pattern wins here?`}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {round.options.map((id, i) => {
                const isAnswer = !!picked && id === round.id;
                const isWrong = picked === id && !isAnswer;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={loading}
                    aria-disabled={!!picked}
                    onClick={() => choose(id)}
                    className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-2 px-2 py-1 text-sm font-bold leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 ${
                      isAnswer ? 'border-good-500 bg-good-500 text-ink-950' : isWrong ? 'border-bad-500 bg-bad-500 text-white' : picked ? 'border-ink-700 bg-ink-800 text-ink-400' : 'border-ink-600 bg-ink-800 text-ink-100 hover:bg-ink-700'
                    }`}
                  >
                    {isAnswer && Icons.check('h-4 w-4 shrink-0')}
                    {isWrong && Icons.x('h-4 w-4 shrink-0')}
                    {!picked && <kbd className="hidden font-mono text-[10px] opacity-60 fine:inline">{i + 1}</kbd>}
                    <span>{PATTERNS[id].label}</span>
                    {(isAnswer || isWrong) && <span className="sr-only">{isAnswer ? ', right answer' : ', your pick, wrong'}</span>}
                  </button>
                );
              })}
            </div>
            <div ref={actions} className="flex min-h-11 scroll-mb-20 flex-wrap gap-2">
              {picked && (
                <>
                  <Button className="flex-1" disabled={playing} onClick={() => setStep(0)}>
                    {step === null ? 'Show moves' : playing ? 'Showing' : 'Replay'}
                  </Button>
                  <Button variant="primary" className="flex-1" disabled={loading} onClick={next}>
                    {loading ? 'Loading' : 'Next'} {Icons.next('h-4 w-4')}
                  </Button>
                </>
              )}
            </div>
            {picked && (
              <Panel className="space-y-2">
                <p className="text-sm text-ink-200">{PATTERNS[round.id].what}</p>
                <p className="text-sm text-ink-300">
                  <span className="font-bold">Clue:</span> {PATTERNS[round.id].clue}
                </p>
              </Panel>
            )}
            {saveFailed && <p className="text-sm text-bad-400">Could not save your answers.</p>}
          </div>
        }
      />
    </div>
  );
}
