import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Board } from '../../shared/Board/index.ts';
import { Button, GameLayout, Panel } from '../../shared/ui.tsx';
import { MoveList } from '../../features/play/MoveList.tsx';
import { formatClock, LOW_CLOCK_MS } from '../../features/play/playLogic.ts';
import { describeClock } from '../clocks/clockLogic.ts';
import type { ClockSpec } from '../clocks/clockLogic.ts';
import { resultText, reviewable } from '../game/gameLogic.ts';
import { fallenPieces, trapDoorState, voidSquares, warnTints } from '../game/trapDoorLogic.ts';
import { checkSquare, displayFen, dropDests, promotionRoles, squareName, uiDests, VARIANTS } from '../rules/index.ts';
import type { PocketRole } from '../rules/index.ts';
import { Pocket, dropTints } from '../ui/Pocket.tsx';
import { TRAP_PROMOTION_RANKS, TrapCountdown, TrapFall } from '../ui/TrapDoor.tsx';
import { dropUci, orientationFor, otbLive, otbPositions, sideName, turnOf, upsideDownFor, type OtbGame, type Side } from './otbLogic.ts';
import type { OtbGameApi } from './useOtbGame.ts';

type PromoPiece = 'q' | 'r' | 'b' | 'n' | 'k';

const NO_DESTS: ReadonlyMap<string, readonly string[]> = new Map();

/** Seconds with one decimal, for the delay still left. */
const secondsLeft = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1)} s`;

function Pips({ given, name }: { given: number; name: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1" role="img" aria-label={`${name} has given ${given} of 3 checks`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={`h-2 w-2 rounded-full border ${i < given ? 'border-ember-400 bg-ember-400' : 'border-ink-500'}`} aria-hidden />
      ))}
    </span>
  );
}

function PlayerBar({ side, name, clock, timed, toMove, running, low, turned, note, pips, pocket }: {
  side: Side;
  name: string;
  clock: number;
  timed: boolean;
  toMove: boolean;
  running: boolean;
  low: boolean;
  /** Upside down, so the player across the table can read it. */
  turned: boolean;
  /** A small line under the name: the delay still left, or the stage and the moves left in it. */
  note: string | null;
  /** Checks given so far (three-check only). */
  pips: number | null;
  /** The pocket (crazyhouse), with `pocketFirst` saying whether it sits before the bar in the group. */
  pocket: { node: ReactNode; first: boolean } | null;
}) {
  const bar = (
    <div className={`flex items-center justify-between gap-3 rounded-xl px-3 py-1.5 ${toMove ? 'bg-ink-800' : 'bg-ink-850'}`}>
      <div className="min-w-0 text-sm font-bold">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink-500 ${side === 'w' ? 'bg-ink-100' : 'bg-ink-950'}`} aria-hidden />
          <span className="truncate">{name}</span>
          {pips !== null && <Pips given={pips} name={name} />}
          {!timed && toMove && (
            <span className="shrink-0 text-xs font-semibold text-ember-400">
              <span aria-hidden>● </span>to move
            </span>
          )}
        </div>
        {note && <div className="mt-0.5 truncate pl-[1.125rem] text-xs font-semibold tabular-nums text-ink-400">{note}</div>}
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
  return (
    <div className={`space-y-1.5 ${turned ? 'rotate-180' : ''}`}>
      {pocket?.first && pocket.node}
      {bar}
      {pocket && !pocket.first && pocket.node}
    </div>
  );
}

const lastSquares = (g: OtbGame): [string, string] | null => {
  const m = g.moves[g.moves.length - 1];
  if (!m) return null;
  if (m.uci.includes('@')) {
    const to = m.uci.slice(2, 4);
    return [to, to];
  }
  return [m.uci.slice(0, 2), m.uci.slice(2, 4)];
};

const clockText = (c: ClockSpec | null) => (c ? describeClock(c) : 'No clock');

type ReviewState = 'idle' | 'saving' | 'failed';

/** One game: board, two player bars (with clocks when timed), the actions and, at the end, the result. */
export function OtbScreen({ api }: { api: OtbGameApi }) {
  const game = api.game as OtbGame;
  const navigate = useNavigate();
  const [manualFlip, setManualFlip] = useState(false);
  const [review, setReview] = useState<ReviewState>('idle');
  const [copied, setCopied] = useState(false);
  /** The pocket piece picked up, and the move number it was picked up at (a move made since cancels it). */
  const [picked, setPicked] = useState<{ role: PocketRole; ply: number } | null>(null);

  const over = game.status === 'over';
  const paused = game.status === 'paused';
  const playing = game.status === 'playing';
  const spec = game.clock;
  const timed = !!spec;
  const turn = turnOf(game);
  const orientation = orientationFor(game, manualFlip);
  const bottom: Side = orientation === 'white' ? 'w' : 'b';
  const top: Side = bottom === 'w' ? 'b' : 'w';
  const noMoves = game.moves.length === 0;
  const positions = otbPositions(game);
  const pos = positions[positions.length - 1];
  const trap = trapDoorState(pos);
  const fallen = useMemo(() => {
    const last = game.moves[game.moves.length - 1];
    return last ? fallenPieces(positions[positions.length - 2], last.uci) : null;
  }, [game.moves, positions]);
  const live = otbLive(game, api.now);
  const check = checkSquare(pos);
  const legalDests = useMemo(() => (playing ? uiDests(pos) : NO_DESTS), [playing, pos]);
  const role = playing && picked && picked.ply === game.moves.length && (pos.pockets?.[turn][picked.role] ?? 0) > 0 ? picked.role : null;
  const targets = useMemo(() => (role ? dropDests(pos, role) : []), [pos, role]);
  const tints = useMemo(() => dropTints(targets), [targets]);
  const turnedTop = !game.flip;
  const hasNote = spec?.kind === 'delay' || spec?.kind === 'bronstein' || spec?.kind === 'stage';
  const cap = 19 + (hasNote ? 2.5 : 0) + (pos.pockets ? 6.5 : 0) + (trap ? 2.5 : 0);

  const noteFor = (s: Side): string | null => {
    if (!spec) return null;
    const running = playing && game.turnStartedAt !== null && turn === s;
    if (spec.kind === 'delay' || spec.kind === 'bronstein') {
      return `delay ${running ? secondsLeft(live.delayLeft) : secondsLeft(spec.delay)}`;
    }
    if (spec.kind === 'stage') {
      const left = game.clockState.movesLeft[s];
      const n = game.clockState.stage[s] + 1;
      return left === null ? `Stage ${n}` : `Stage ${n} · ${left} ${left === 1 ? 'move' : 'moves'} left`;
    }
    return null;
  };

  const barFor = (s: Side, turned: boolean, pocketFirst: boolean) => {
    const clock = live[s];
    const pocket = pos.pockets?.[s];
    return (
      <PlayerBar
        side={s}
        name={sideName(game, s)}
        clock={clock}
        timed={timed}
        toMove={!over && turn === s}
        running={playing && game.turnStartedAt !== null && turn === s}
        low={timed && !over && clock < LOW_CLOCK_MS}
        turned={turned}
        note={noteFor(s)}
        pips={pos.checksLeft ? 3 - pos.checksLeft[s] : null}
        pocket={
          pocket
            ? {
                first: pocketFirst,
                node: (
                  <Pocket
                    color={s}
                    pocket={pocket}
                    selected={turn === s ? role : null}
                    onSelect={(r) => setPicked(r ? { role: r, ply: game.moves.length } : null)}
                    interactive={playing && turn === s}
                  />
                ),
              }
            : null
        }
      />
    );
  };

  const onSquareClick = (sq: string): boolean => {
    if (!role) return false;
    const drop = targets.includes(sq);
    setPicked(null);
    if (drop) api.move(dropUci(role, sq));
    return drop;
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

  const mover = sideName(game, turn);
  const canReview = reviewable(game.variant);
  const resultLine = game.result ? resultText(game.result) : 'The game is over';

  let actions: ReactNode;
  if (over) {
    actions = (
      <div role="status" className="animate-rise rounded-2xl border border-ink-700/60 bg-ink-850 p-3 shadow-xl shadow-black/20">
        <h2 className="text-lg font-extrabold leading-tight">{resultLine}</h2>
        {review === 'saving' && <p className="mt-1 text-sm text-ink-400">Saving</p>}
        {review === 'failed' && <p className="mt-1 text-sm text-bad-400">The game could not be saved. Try again.</p>}
        {canReview && game.moves.length < 2 && <p className="mt-1 text-sm text-ink-400">This game was too short to review.</p>}
        <div className={`mt-2 grid gap-2 ${canReview ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {canReview && (
            <Button variant="primary" disabled={game.moves.length < 2 || review === 'saving'} onClick={doReview}>
              Review it
            </Button>
          )}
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

  const turnText = over ? resultLine : paused ? 'Paused' : `${mover} to move`;
  const variantName = VARIANTS.find((v) => v.key === game.variant)?.name ?? 'Standard';

  return (
    <div className="mx-auto max-w-6xl">
      <GameLayout
        boardCap={`max(16rem,calc(100dvh - ${cap}rem))`}
        top={
          <div className="mb-1.5">
            {trap && <TrapCountdown state={trap} className="mb-1.5 lg:hidden" />}
            {barFor(top, turnedTop, turnedTop)}
          </div>
        }
        board={
          <Board
            fen={displayFen(pos)}
            orientation={orientation}
            interactive={playing}
            lastMove={lastSquares(game)}
            upsideDown={upsideDownFor(game, bottom)}
            legalDests={legalDests}
            checkSquare={check === null ? null : squareName(check)}
            promotionPieces={promotionRoles(game.variant) as PromoPiece[]}
            tints={role ? tints : warnTints(trap)}
            voidSquares={voidSquares(trap)}
            promotionRanks={trap?.dropped ? TRAP_PROMOTION_RANKS : undefined}
            onSquareClick={onSquareClick}
            onMove={api.boardMove}
            annotationKey={game.id}
            positionKey={game.id}
          >
            {trap && <TrapFall key={game.moves.length} pieces={trap.dropped ? fallen : null} orientation={orientation} upsideDown={upsideDownFor(game, bottom)} />}
          </Board>
        }
        dock={
          <div className="mt-1.5 space-y-1.5">
            {barFor(bottom, false, true)}
            {actions}
          </div>
        }
        side={
          <Panel className="space-y-3">
            {trap && <TrapCountdown state={trap} className="hidden lg:block" />}
            <div>
              <h1 className="text-lg font-extrabold leading-tight">Over the board</h1>
              <p className="text-sm text-ink-400">
                {variantName}, {clockText(game.clock)}
                {game.flip ? ', the board turns' : game.turnPieces ? ', the pieces turn' : ', the board stays put'}
              </p>
            </div>
            <p role="status" aria-live="polite" className="text-sm font-semibold text-ink-200">
              {turnText}
            </p>
            <MoveList moves={game.moves} />
            {game.status !== 'over' && <p className="text-xs text-ink-400">Leave the page and the game is kept. Come back to continue it.</p>}
          </Panel>
        }
      />
    </div>
  );
}
