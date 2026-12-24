import { useEffect, useMemo, useState } from 'react';
import { motionOff } from '../../shared/settings.ts';
import { playMoveSound } from '../../shared/PuzzlePlayer/usePuzzleRunner.ts';
import { Button, GameLayout, Icons, Panel, Switch } from '../../shared/ui.tsx';
import { Chess } from 'chess.js';
import { CoachBubble } from './CoachBubble.tsx';
import { LessonBoard } from './LessonBoard.tsx';
import { lessonLines, moveLabel, type Step } from './lessonLogic.ts';
import { Plans } from './Plans.tsx';
import type { Lesson } from './lessons/types.ts';
import { useLocalVoice, useSpeak } from './useSpeech.ts';

const SPEEDS = [0.75, 1, 1.5, 2];

function soundFor(before: Step, step: Step) {
  if (!step.uci) return;
  const move = new Chess(before.fen).move({ from: step.uci.slice(0, 2), to: step.uci.slice(2, 4), promotion: step.uci.slice(4) || undefined });
  playMoveSound(move);
}

/** The lines played like a short video. */
export function WatchStage({ lesson, side, voiceOn, onVoice, onWatched }: {
  lesson: Lesson;
  side: 'w' | 'b';
  voiceOn: boolean;
  onVoice: (on: boolean) => void;
  onWatched: () => void;
}) {
  const lines = useMemo(() => lessonLines(lesson), [lesson]);
  const [line, setLine] = useState(0);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const voice = useLocalVoice();
  const steps = lines[line].steps;
  const step = steps[i];
  const last = steps.length - 1;
  const speaking = voiceOn && !!voice;

  function go(to: number) {
    const next = Math.max(0, Math.min(last, to));
    if (next === i + 1) soundFor(step, steps[next]);
    setI(next);
  }

  function advance() {
    if (i >= last) setPlaying(false);
    else go(i + 1);
  }

  const heard = useSpeak(`${line}:${i}`, step.text, voice, voiceOn, speed);

  // With the voice, move on once the sentence is heard (30 s if the browser never says so). Without it,
  // each step stays long enough to read it.
  useEffect(() => {
    if (!playing) return;
    const wait = speaking ? (heard ? 400 : 30_000) : Math.max(2500, step.text.length * 60) / speed;
    const t = window.setTimeout(advance, wait);
    return () => window.clearTimeout(t);
    // advance is rebuilt on every render; the step, speed and play state are what restart the wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, i, line, speed, speaking, heard]);

  useEffect(() => {
    if (line === 0 && i === last) onWatched();
  }, [line, i, last, onWatched]);

  function choose(n: number) {
    setLine(n);
    setI(0);
    setPlaying(false);
  }

  return (
    <GameLayout
      boardCap="max(16rem,calc(100dvh - 25rem))"
      board={<LessonBoard fen={step.fen} side={side} lastMove={step.lastMove} draw={step.draw} positionKey={`${lesson.id}:${line}`} />}
      side={
        <Panel className={motionOff() ? '' : 'animate-rise'}>
          {/* First, so on a phone the board and its controls are on screen together. */}
          <div className="mb-3 grid grid-cols-3 gap-2">
            <Button onClick={() => { setPlaying(false); go(i - 1); }} disabled={i === 0}>
              Back
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!playing && i >= last) setI(0);
                setPlaying(!playing);
              }}
            >
              {playing ? 'Pause' : 'Play'}
            </Button>
            <Button onClick={() => { setPlaying(false); go(i + 1); }} disabled={i === last}>
              Forward
            </Button>
          </div>
          <CoachBubble>
            {step.san && <strong className="mr-1.5 text-ember-400">{moveLabel(step)}</strong>}
            {step.text}
          </CoachBubble>
          {line === 0 && i === 0 && <Plans lesson={lesson} />}
          <input
            type="range"
            min={0}
            max={last}
            value={i}
            onChange={(e) => {
              setPlaying(false);
              setI(Number(e.target.value));
            }}
            aria-label="Move"
            aria-valuetext={step.san ? moveLabel(step) : 'Start'}
            className="mt-3 h-11 w-full accent-ember-500"
          />
          <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Speed">
            <span className="mr-1 text-xs font-semibold text-ink-400">Speed</span>
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === speed}
                onClick={() => setSpeed(s)}
                className={`h-11 min-w-11 rounded-lg px-2 text-sm font-bold focus-visible:outline-2 focus-visible:outline-ember-400 ${s === speed ? 'bg-ink-700 text-ember-400' : 'text-ink-400 hover:text-ink-100'}`}
              >
                {s}x
              </button>
            ))}
          </div>
          {lines.length > 1 && (
            <label className="mt-3 block text-xs font-semibold text-ink-400">
              Line to watch
              <select
                value={line}
                onChange={(e) => choose(Number(e.target.value))}
                className="mt-1 h-11 w-full rounded-xl border border-ink-700 bg-ink-900 px-2 text-sm text-ink-100 focus-visible:outline-2 focus-visible:outline-ember-400"
              >
                {lines.map((l, n) => (
                  <option key={n} value={n}>
                    {l.title ?? 'Main line'}
                  </option>
                ))}
              </select>
            </label>
          )}
          {voice && (
            <div className="mt-3">
              <Switch checked={voiceOn} onChange={onVoice} label="Voice" hint="Coach reads aloud using your device's voice." />
            </div>
          )}
          <p className="mt-3 flex items-center gap-2 text-xs text-ink-400">
            {Icons.layers('h-4 w-4 shrink-0')} Move {i} of {last}
          </p>
        </Panel>
      }
    />
  );
}
