import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { sfx } from '../../shared/fx/sound.ts';
import { playMoveSound } from '../../shared/PuzzlePlayer/usePuzzleRunner.ts';
import { Button, GameLayout, Icons, Panel, Pill } from '../../shared/ui.tsx';
import { CoachBubble } from './CoachBubble.tsx';
import { LessonBoard } from './LessonBoard.tsx';
import { judgeAnswer, playMoves, splitMoves } from './lessonLogic.ts';
import type { Lesson } from './lessons/types.ts';

interface Attempt {
  right: boolean;
  reply: string;
  uci: string;
}

export function ChallengeStage({ lesson, onFinished, onNext }: { lesson: Lesson; onFinished: () => void; onNext: () => void }) {
  const [n, setN] = useState(0);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [tries, setTries] = useState(0);
  const [hint, setHint] = useState(false);
  const [shown, setShown] = useState(false);
  const [finished, setFinished] = useState(false);
  const challenge = lesson.challenges[n];
  const total = lesson.challenges.length;

  const start = useMemo(() => {
    const chess = playMoves(splitMoves(challenge.pos));
    const last = chess.history({ verbose: true }).at(-1);
    const answer = new Chess(chess.fen()).move(splitMoves(challenge.ok)[0]);
    return { fen: chess.fen(), side: chess.turn(), lastMove: last ? ([last.from, last.to] as [string, string]) : null, answer };
  }, [challenge]);

  const solved = attempt?.right ?? false;
  const after = useMemo(() => {
    if (!attempt?.right) return start.fen;
    const chess = new Chess(start.fen);
    chess.move({ from: attempt.uci.slice(0, 2), to: attempt.uci.slice(2, 4), promotion: attempt.uci.slice(4) || undefined });
    return chess.fen();
  }, [attempt, start.fen]);

  function onMove(uci: string) {
    const move = new Chess(start.fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || undefined });
    const result = judgeAnswer(challenge, move.san);
    if (result.right) {
      playMoveSound(move);
      sfx.solved();
    } else {
      sfx.wrong();
    }
    setTries((t) => t + 1);
    setAttempt({ ...result, uci });
  }

  function nextChallenge() {
    if (n + 1 >= total) {
      setFinished(true);
      onFinished();
      return;
    }
    setN(n + 1);
    setAttempt(null);
    setHint(false);
    setShown(false);
  }

  return (
    <GameLayout
      boardCap="max(16rem,calc(100dvh - 24rem))"
      board={
        <LessonBoard
          fen={after}
          side={start.side}
          lastMove={solved && attempt ? [attempt.uci.slice(0, 2), attempt.uci.slice(2, 4)] : start.lastMove}
          extra={shown && !solved ? { from: start.answer.from, to: start.answer.to, color: 'hint' } : null}
          mark={attempt ? { square: attempt.uci.slice(2, 4), kind: attempt.right ? 'correct' : 'wrong', key: tries } : null}
          movable={!solved && !finished}
          onMove={onMove}
          positionKey={`${lesson.id}:c${n}`}
        />
      }
      side={
        <Panel className="animate-rise">
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Pill>
              Challenge {n + 1} of {total}
            </Pill>
            <Pill>{start.side === 'w' ? 'White' : 'Black'} to move</Pill>
          </div>
          <CoachBubble>
            <p className="font-semibold">{finished ? 'All challenges done. Nice work.' : challenge.q}</p>
            {!finished && hint && !solved && <p className="mt-2">Hint: {challenge.hint}</p>}
            {!finished && attempt && <p className={`mt-2 ${attempt.right ? 'text-good-400' : 'text-bad-400'}`}>{attempt.reply}</p>}
            {!finished && shown && !solved && <p className="mt-2">The answer is {start.answer.san}. Play it on the board.</p>}
          </CoachBubble>
          <div className="mt-3 flex flex-wrap gap-2">
            {finished ? (
              <Button variant="primary" onClick={onNext}>
                Go to practice
              </Button>
            ) : (
              <>
                {(solved || shown) && (
                  <Button variant="primary" onClick={nextChallenge}>
                    {n + 1 >= total ? 'Finish' : 'Next challenge'}
                  </Button>
                )}
                {attempt && !solved && <Button onClick={() => setAttempt(null)}>{Icons.retry('h-4 w-4')} Retry</Button>}
                {!solved && (
                  <>
                    <Button onClick={() => setHint(true)} disabled={hint}>
                      {Icons.bulb('h-4 w-4')} Hint
                    </Button>
                    <Button variant="ghost" onClick={() => setShown(true)} disabled={shown}>
                      {Icons.eye('h-4 w-4')} Show answer
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
        </Panel>
      }
    />
  );
}
