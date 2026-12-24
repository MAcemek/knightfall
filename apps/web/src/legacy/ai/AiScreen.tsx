import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Board } from '../../shared/Board/index.ts';
import { MoveList } from '../../features/play/MoveList.tsx';
import { getPlayerName } from '../../shared/profile.ts';
import { Button, GameLayout, Icons, Panel } from '../../shared/ui.tsx';
import { PGN_VARIANT, resultText, reviewable } from '../game/gameLogic.ts';
import { fallenPieces, trapDoorState, voidSquares, warnTints } from '../game/trapDoorLogic.ts';
import { checkSquare, displayFen, dropDests, opposite, promotionRoles, squareName, uiDests } from '../rules/index.ts';
import type { Color, PocketRole } from '../rules/index.ts';
import { Pocket, dropTints } from '../ui/Pocket.tsx';
import { TRAP_PROMOTION_RANKS, TrapCountdown, TrapFall } from '../ui/TrapDoor.tsx';
import { aiPositions, engineName, ownEngineTurn, takeBackAi, type AiGame } from './aiLogic.ts';
import type { AiGameApi } from './useAiGame.ts';

const NO_DESTS: ReadonlyMap<string, readonly string[]> = new Map();


function usePlayerName(): string {
  const [name, setName] = useState('You');
  useEffect(() => {
    let cancelled = false;
    void getPlayerName()
      .then((n) => {
        if (!cancelled && n.trim()) setName(n.trim());
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return name;
}

function PlayerBar({ side, name, toMove, checks }: { side: Color; name: string; toMove: boolean; checks: number | null }) {
  return (
    <div className={`flex items-center justify-between gap-3 rounded-xl px-3 py-1.5 ${toMove ? 'bg-ink-800' : 'bg-ink-850'}`}>
      <div className="flex min-w-0 items-center gap-2 text-sm font-bold">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink-500 ${side === 'w' ? 'bg-ink-100' : 'bg-ink-950'}`} aria-hidden />
        <span className="truncate">{name}</span>
      </div>
      {checks !== null && (
        <span className="shrink-0 text-xs font-semibold text-ink-300">
          {checks} {checks === 1 ? 'check' : 'checks'} to give
        </span>
      )}
    </div>
  );
}

const lastSquares = (g: AiGame): [string, string] | null => {
  const m = g.moves[g.moves.length - 1];
  if (!m) return null;
  const to = m.uci.slice(2, 4);
  return [m.uci.includes('@') ? to : m.uci.slice(0, 2), to];
};

type ReviewState = 'idle' | 'saving' | 'failed';

/** One game against the computer: board, two player bars, the actions and, at the end, the result. */
export function AiScreen({ api }: { api: AiGameApi }) {
  const game = api.game as AiGame;
  const navigate = useNavigate();
  const playerName = usePlayerName();
  const [flipped, setFlipped] = useState(false);
  const [review, setReview] = useState<ReviewState>('idle');
  const [copied, setCopied] = useState(false);
  /** The pocket piece picked up, and the move count it was picked up at (any move drops it). */
  const [pick, setPick] = useState<{ role: PocketRole; at: number } | null>(null);

  const over = game.status === 'over';
  const positions = useMemo(() => aiPositions(game), [game]);
  const pos = positions?.[positions.length - 1] ?? null;
  const trap = pos ? trapDoorState(pos) : null;
  const fallen = useMemo(() => {
    const last = game.moves[game.moves.length - 1];
    return last && positions ? fallenPieces(positions[positions.length - 2], last.uci) : null;
  }, [game, positions]);
  const yourTurn = !over && !!pos && pos.turn === game.you;
  const engine = game.you === 'w' ? 'b' : 'w';
  const orientation = (game.you === 'w') !== flipped ? 'white' : 'black';
  const bottom: Color = orientation === 'white' ? 'w' : 'b';
  const top: Color = opposite(bottom);
  const drop = pick && pick.at === game.moves.length && yourTurn ? pick.role : null;

  const legalDests = useMemo(() => (pos && yourTurn ? uiDests(pos) : NO_DESTS), [pos, yourTurn]);
  const check = pos ? checkSquare(pos) : null;
  const promotion = useMemo(() => promotionRoles(game.variant).filter((r): r is 'q' | 'r' | 'b' | 'n' | 'k' => r !== 'p'), [game.variant]);
  const tints = useMemo(() => (pos && drop ? dropTints(dropDests(pos, drop)) : undefined), [pos, drop]);
  const canTakeBack = useMemo(() => !over && takeBackAi(game) !== null, [game, over]);
  const pockets = pos?.pockets ?? null;

  if (!pos) {
    return (
      <Panel className="mx-auto max-w-3xl">
        <p className="text-ink-300">This game could not be shown.</p>
        <Button className="mt-3" onClick={api.leave}>
          Back
        </Button>
      </Panel>
    );
  }

  const nameOf = (s: Color) => (s === game.you ? playerName : engineName(game.level, game.variant));
  const checksOf = (s: Color) => (pos.checksLeft ? pos.checksLeft[s] : null);

  const onSquareClick = (sq: string): boolean => {
    if (!drop || !pos) return false;
    if (!dropDests(pos, drop).includes(sq)) return false;
    api.move(`${drop.toUpperCase()}@${sq}`);
    setPick(null);
    return true;
  };

  const doReview = () => {
    setReview('saving');
    api
      .review()
      .then((key) => navigate(`/analysis/${key}`))
      .catch(() => setReview('failed'));
  };

  const copyPgn = () => {
    void api.pgn().then((text) => {
      if (!text) return;
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        })
        .catch(() => undefined);
    });
  };

  const pocketRow = (side: Color) =>
    pockets ? (
      <div className="my-1.5">
        <Pocket
          color={side}
          pocket={pockets[side]}
          selected={side === game.you ? drop : null}
          onSelect={(role) => setPick(role ? { role, at: game.moves.length } : null)}
          interactive={side === game.you && yourTurn}
        />
      </div>
    ) : null;

  const statusText = over ? resultText(game.result!) : yourTurn ? 'Your move' : ownEngineTurn(game) ? 'The computer is thinking...' : 'Stockfish is thinking...';

  let status: ReactNode;
  if (api.engineFailed && !over) {
    status = (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bad-500/50 bg-bad-500/10 px-3 py-2 text-sm">
        <span className="font-semibold text-bad-400">The computer could not move.</span>
        <Button size="sm" variant="secondary" onClick={api.retry}>
          Retry
        </Button>
      </div>
    );
  } else if (!over) {
    status = (
      <p role="status" aria-live="polite" className="px-1 text-sm font-semibold text-ink-200">
        {statusText}
      </p>
    );
  }

  let actions: ReactNode;
  if (over) {
    const canReview = reviewable(game.variant);
    actions = (
      <div role="status" className="animate-rise rounded-2xl border border-ink-700/60 bg-ink-850 p-3 shadow-xl shadow-black/20">
        <h2 className="text-lg font-extrabold leading-tight">{statusText}</h2>
        {review === 'saving' && <p className="mt-1 text-sm text-ink-400">Saving</p>}
        {review === 'failed' && <p className="mt-1 text-sm text-bad-400">The game could not be saved. Try again.</p>}
        {canReview && game.moves.length < 2 && <p className="mt-1 text-sm text-ink-400">This game was too short to review.</p>}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="primary" onClick={api.newGame}>
            New game
          </Button>
          <Button variant="secondary" onClick={api.leave}>
            Change settings
          </Button>
        </div>
        <div className={`mt-2 grid gap-2 ${canReview ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {canReview && (
            <Button size="sm" variant="ghost" disabled={game.moves.length < 2 || review === 'saving'} onClick={doReview}>
              Review it
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={copyPgn}>
            {copied ? 'Copied' : 'Copy PGN'}
          </Button>
        </div>
      </div>
    );
  } else {
    actions = (
      <div className="grid grid-cols-3 gap-2">
        <Button size="sm" variant="ghost" disabled={!canTakeBack} onClick={api.takeBack}>
          Take back
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setFlipped((f) => !f)} aria-label="Flip the board">
          {Icons.flip('h-4 w-4')}
          Flip
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            if (window.confirm('Resign this game?')) api.resign();
          }}
        >
          Resign
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <GameLayout
        boardCap={pockets ? 'max(13rem,calc(100dvh - 25rem))' : trap ? 'max(15rem,calc(100dvh - 22rem))' : 'max(16rem,calc(100dvh - 19rem))'}
        top={
          <div className="mb-1.5">
            {trap && <TrapCountdown state={trap} className="mb-1.5 lg:hidden" />}
            <PlayerBar side={top} name={nameOf(top)} toMove={!over && (top === engine ? !yourTurn : yourTurn)} checks={checksOf(top)} />
            {pocketRow(top)}
          </div>
        }
        board={
          <Board
            fen={displayFen(pos)}
            orientation={orientation}
            interactive={yourTurn}
            movableColor={game.you}
            lastMove={lastSquares(game)}
            legalDests={legalDests}
            checkSquare={check === null ? null : squareName(check)}
            promotionPieces={promotion}
            tints={tints ?? warnTints(trap)}
            voidSquares={voidSquares(trap)}
            promotionRanks={trap?.dropped ? TRAP_PROMOTION_RANKS : undefined}
            onMove={api.move}
            onSquareClick={onSquareClick}
            annotationKey={game.id}
            positionKey={game.id}
          >
            {trap && <TrapFall key={game.moves.length} pieces={trap.dropped ? fallen : null} orientation={orientation} />}
          </Board>
        }
        dock={
          <div className="mt-1.5 space-y-1.5">
            {pocketRow(bottom)}
            <PlayerBar side={bottom} name={nameOf(bottom)} toMove={!over && (bottom === engine ? !yourTurn : yourTurn)} checks={checksOf(bottom)} />
            {status}
            {actions}
          </div>
        }
        side={
          <Panel className="space-y-3">
            {trap && <TrapCountdown state={trap} className="hidden lg:block" />}
            <div>
              <h1 className="text-lg font-extrabold leading-tight">Computer</h1>
              <p className="text-sm text-ink-400">
                {PGN_VARIANT[game.variant]}, {engineName(game.level, game.variant)}, you play {game.you === 'w' ? 'White' : 'Black'}
              </p>
            </div>
            <MoveList moves={game.moves} />
            {game.status !== 'over' && <p className="text-xs text-ink-400">Leave the page and the game is kept. Come back to continue it.</p>}
          </Panel>
        }
      />
    </div>
  );
}
