import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { sfx } from '../../shared/fx/sound.ts';
import { playMoveSound } from '../../shared/PuzzlePlayer/usePuzzleRunner.ts';
import { Button, GameLayout, Panel, Pill } from '../../shared/ui.tsx';
import { CoachBubble } from './CoachBubble.tsx';
import { LessonBoard } from './LessonBoard.tsx';
import { lessonLines, moveLabel, type Step } from './lessonLogic.ts';
import type { Lesson } from './lessons/types.ts';

function play(fen: string, uci: string) {
  playMoveSound(new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || undefined }));
}

/** The player makes their own side's moves, main line first, then the side lines. */
export function LearnStage({ lesson, side, onLearned, onNext }: { lesson: Lesson; side: 'w' | 'b'; onLearned: () => void; onNext: () => void }) {
  const lines = useMemo(() => lessonLines(lesson), [lesson]);
  const [line, setLine] = useState(0);
  const [i, setI] = useState(0);
  const [wrong, setWrong] = useState<{ square: string; n: number } | null>(null);
  /** True right after the player's own move, to say why it was good. */
  const [praise, setPraise] = useState(false);
  const steps = lines[line].steps;
  const step = steps[i];
  const next: Step | undefined = steps[i + 1];
  const mine = !!next && next.by === side && !next.mistake;
  const lineDone = !next;
  const allDone = lineDone && line === lines.length - 1;

  useEffect(() => {
    if (allDone) onLearned();
  }, [allDone, onLearned]);

  function onMove(uci: string) {
    if (!mine || !next.uci) return;
    if (uci !== next.uci) {
      sfx.wrong();
      setWrong((w) => ({ square: uci.slice(2, 4), n: (w?.n ?? 0) + 1 }));
      return;
    }
    play(step.fen, uci);
    setWrong(null);
    setPraise(true);
    setI(i + 1);
  }

  function advance() {
    setWrong(null);
    setPraise(false);
    if (next?.uci) {
      play(step.fen, next.uci);
      setI(i + 1);
    } else {
      setLine(line + 1);
      setI(0);
    }
  }

  return (
    <GameLayout
      boardCap="max(16rem,calc(100dvh - 24rem))"
      board={
        <LessonBoard
          fen={step.fen}
          side={side}
          lastMove={step.lastMove}
          draw={mine ? undefined : step.draw}
          extra={mine && next.uci ? { from: next.uci.slice(0, 2), to: next.uci.slice(2, 4), color: 'hint' } : null}
          mark={wrong ? { square: wrong.square, kind: 'wrong', key: wrong.n } : null}
          movable={mine}
          onMove={onMove}
          positionKey={`${lesson.id}:${line}`}
        />
      }
      side={
        <Panel className="animate-rise">
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Pill>{lines[line].title ? `Side line ${line} of ${lines.length - 1}` : 'Main line'}</Pill>
            {step.mistake && <Pill className="bg-ember-500/15 text-ember-400">This is the mistake</Pill>}
          </div>
          {lines[line].title && <h2 className="mb-2 font-extrabold">{lines[line].title}</h2>}
          <CoachBubble>
            <p>
              {praise && <strong className="mr-1 text-good-400">Good.</strong>}
              {step.san && <strong className="mr-1.5 text-ember-400">{moveLabel(step)}</strong>}
              {step.text}
            </p>
            {mine && (
              <p className="mt-2 border-t border-ink-700 pt-2">
                <strong>Your turn: play {next.san}.</strong> {next.text}
              </p>
            )}
            {wrong && mine && <p className="mt-2 text-bad-400">Not that one. Follow the arrow.</p>}
            {allDone && <p className="mt-2 font-bold">You have learned every line. Time to test yourself.</p>}
          </CoachBubble>
          <div className="mt-3 flex flex-wrap gap-2">
            {!mine && !allDone && (
              <Button variant="primary" onClick={advance}>
                {lineDone ? 'Next line' : 'Continue'}
              </Button>
            )}
            {allDone && (
              <Button variant="primary" onClick={onNext}>
                Go to the challenges
              </Button>
            )}
          </div>
        </Panel>
      }
    />
  );
}
