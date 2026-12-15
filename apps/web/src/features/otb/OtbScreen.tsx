import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Board } from '../../shared/Board/index.ts';
import { Button, GameLayout, Panel } from '../../shared/ui.tsx';
import { formatClock, LOW_CLOCK_MS, moveRows } from '../play/playLogic.ts';
import { clockNow, orientationFor, otbFen, otbResultText, sideName, turnOf, type OtbGame, type Side } from './otbLogic.ts';
import type { OtbGameApi } from './useOtbGame.ts';

function PlayerBar({ side, clock, timed, toMove, running, low, turned }: {
  side: Side;
  clock: number;
  timed: boolean;
  toMove: boolean;
  running: boolean;
  low: boolean;
  /** Upside down, so the player across the table can read it. */
  turned: boolean;
}) {
  const name = sideName(side);
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl px-3 py-1.5 ${toMove ? 'bg-ink-800' : 'bg-ink-850'} ${turned ? 'rotate-180' : ''}`}
    >
      <div className="flex min-w-0 items-center gap-2 text-sm font-bold">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink-500 ${side === 'w' ? 'bg-ink-100' : 'bg-ink-950'}`} aria-hidden />
        <span className="truncate">{name}</span>
        {!timed && toMove && (
          <span className="shrink-0 text-xs font-semibold text-ember-400">
            <span aria-hidden>● </span>to move
          </span>
        )}
      </div>
      {timed && (
        <div
          className={`shrink-0 font-mono text-xl font-black tabular-nums ${low ? 'text-bad-400' : running ? 'text-ink-100' : 'text-ink-400'}`}
          role="timer"
          aria-label={`${name} clock`}
        >
          {formatClock(clock)}
        </div>
      )}
    </div>
  );
}

function MoveList({ game }: { game: OtbGame }) {
  const rows = useMemo(() => moveRows(game.moves), [game.moves]);
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [rows.length, game.moves.length]);
  if (!rows.length) return <p className="text-sm text-ink-500">No moves yet.</p>;
  return (
    <ol className="max-h-56 overflow-y-auto font-mono text-sm tabular-nums" aria-label="Moves">
      {rows.map((r) => (
        <li key={r.n} className="grid grid-cols-[2.5rem_1fr_1fr] gap-1 py-0.5">
          <span className="text-ink-500">{r.n}.</span>
          <span>{r.w}</span>
          <span>{r.b ?? ''}</span>
        </li>
      ))}
      <li ref={end} aria-hidden className="h-0" />
    </ol>
  );
}

const lastSquares = (g: OtbGame): [string, string] | null => {
  const m = g.moves[g.moves.length - 1];
  return m ? [m.uci.slice(0, 2), m.uci.slice(2, 4)] : null;
};

type ReviewState = 'idle' | 'saving' | 'failed';

/** One game: board, two player bars (with clocks when timed), the actions and, at the end, the result. */
export function OtbScreen({ api }: { api: OtbGameApi }) {
  const game = api.game as OtbGame;
  const navigate = useNavigate();
  const [manualFlip, setManualFlip] = useState(false);
  const [review, setReview] = useState<ReviewState>('idle');
  const [copied, setCopied] = useState(false);

  const over = game.status === 'over';
  const paused = game.status === 'paused';
  const playing = game.status === 'playing';
  const timed = !!game.clock;
  const turn = turnOf(game);
  const orientation = orientationFor(game, manualFlip);
  const bottom: Side = orientation === 'white' ? 'w' : 'b';
  const top: Side = bottom === 'w' ? 'b' : 'w';
  const noMoves = game.moves.length === 0;

  const barFor = (s: Side, turned: boolean) => {
    const clock = clockNow(game, s, api.now);
    return (
      <PlayerBar
        side={s}
        clock={clock}
        timed={timed}
        toMove={!over && turn === s}
        running={playing && game.turnStartedAt !== null && turn === s}
        low={timed && !over && clock < LOW_CLOCK_MS}
        turned={turned}
      />
    );
  };

  const doReview = () => {
    setReview('saving');
    api
      .review()
      .then((key) => navigate(`/analysis/${key}`))
      .catch(() => setReview('failed'));
  };

  const copyPgn = () => {
    const text = api.pgn();
    if (!text) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => undefined);
  };

  const mover = sideName(turn);

  let actions: ReactNode;
  if (over) {
    actions = (
      <div role="status" className="animate-rise rounded-2xl border border-ink-700/60 bg-ink-850 p-3 shadow-xl shadow-black/20">
        <h2 className="text-lg font-extrabold leading-tight">{otbResultText(game)}</h2>
        {review === 'saving' && <p className="mt-1 text-sm text-ink-400">Saving</p>}
        {review === 'failed' && <p className="mt-1 text-sm text-bad-400">The game could not be saved. Try again.</p>}
        {game.moves.length < 2 && <p className="mt-1 text-sm text-ink-400">This game was too short to review.</p>}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="primary" disabled={game.moves.length < 2 || review === 'saving'} onClick={doReview}>
            Review it
          </Button>
          <Button variant="secondary" onClick={api.leave}>
            New game
          </Button>
        </div>
        <Button size="sm" variant="ghost" className="mt-2 w-full" onClick={copyPgn}>
          {copied ? 'Copied' : 'Copy PGN'}
        </Button>
      </div>
    );
  } else if (paused) {
    actions = (
      <div role="status" className="animate-rise rounded-2xl border border-ink-700/60 bg-ink-850 p-4 text-center shadow-xl shadow-black/20">
        <h2 className="text-lg font-extrabold leading-tight">Paused</h2>
        <p className="mt-0.5 text-sm text-ink-400">The clocks are stopped.</p>
        <Button variant="primary" className="mt-3 w-full" onClick={api.resume}>
          Resume
        </Button>
      </div>
    );
  } else {
    actions = (
      <div className="grid grid-cols-4 gap-1.5">
        <Button size="sm" variant="ghost" className="whitespace-nowrap px-1 text-xs lg:text-sm" disabled={noMoves} onClick={api.takeBack}>
          Take back
        </Button>
        {timed ? (
          <Button size="sm" variant="ghost" className="whitespace-nowrap px-1 text-xs lg:text-sm" onClick={api.pause}>
            Pause
          </Button>
        ) : (
          <Button size="sm" variant="ghost" className="whitespace-nowrap px-1 text-xs lg:text-sm" onClick={() => setManualFlip((f) => !f)} aria-label="Flip the board">
            Flip
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="whitespace-nowrap px-1 text-xs lg:text-sm"
          onClick={() => {
            if (window.confirm('Agree a draw?')) api.draw();
          }}
        >
          Draw
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="whitespace-nowrap px-1 text-xs lg:text-sm"
          onClick={() => {
            if (window.confirm(`${mover} resigns?`)) api.resign(turn);
          }}
        >
          Resign
        </Button>
      </div>
    );
  }

  const turnText = over ? otbResultText(game) : paused ? 'Paused' : `${mover} to move`;

  return (
    <div className="mx-auto max-w-6xl">
      <GameLayout
        boardCap="max(16rem,calc(100dvh - 19rem))"
        top={<div className="mb-1.5">{barFor(top, !game.flip)}</div>}
        board={
          <Board
            fen={otbFen(game)}
            orientation={orientation}
            interactive={playing}
            lastMove={lastSquares(game)}
            upsideDown={game.flip ? undefined : top}
            onMove={api.move}
            annotationKey={game.id}
            positionKey={game.id}
          />
        }
        dock={
          <div className="mt-1.5 space-y-1.5">
            {barFor(bottom, false)}
            {actions}
          </div>
        }
        side={
          <Panel className="space-y-3">
            <div>
              <h1 className="text-lg font-extrabold leading-tight">Over the board</h1>
              <p className="text-sm text-ink-400">
                {game.clock ? `${Math.round(game.clock.base / 60000)} + ${Math.round(game.clock.inc / 1000)}` : 'No clock'}
                {game.flip ? ', the board turns' : ', the board stays put'}
              </p>
            </div>
            <p role="status" aria-live="polite" className="text-sm font-semibold text-ink-200">
              {turnText}
            </p>
            <MoveList game={game} />
            <p className="text-xs text-ink-500">Leave the page and the game is kept. Come back to continue it.</p>
          </Panel>
        }
      />
    </div>
  );
}
