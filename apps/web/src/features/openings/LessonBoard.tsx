import { Board, type BoardArrow, type BoardMark } from '../../shared/Board/index.ts';
import type { Drawing } from './lessonLogic.ts';

export function LessonBoard({ fen, side, lastMove, draw, extra, mark, movable, onMove, positionKey }: {
  fen: string;
  side: 'w' | 'b';
  lastMove: [string, string] | null;
  draw?: Drawing;
  /** An arrow on top of the drawing: the move to make or the answer. */
  extra?: BoardArrow | null;
  mark?: BoardMark | null;
  movable?: boolean;
  onMove?: (uci: string) => void;
  positionKey: string;
}) {
  const arrows: BoardArrow[] = [...(draw?.arrows ?? []).map((a) => ({ ...a, color: 'blue' as const })), ...(extra ? [extra] : [])];
  const tints = Object.fromEntries((draw?.squares ?? []).map((sq) => [sq, 'rgb(255 154 31 / 0.4)']));
  return (
    <Board
      fen={fen}
      orientation={side === 'w' ? 'white' : 'black'}
      interactive={!!movable}
      movableColor={side}
      lastMove={lastMove}
      arrows={arrows}
      tints={tints}
      mark={mark ?? null}
      onMove={onMove}
      positionKey={positionKey}
      annotationKey={positionKey}
    />
  );
}
