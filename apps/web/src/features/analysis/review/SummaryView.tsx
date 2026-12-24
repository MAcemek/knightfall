import { memo, useMemo, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { accuracyGrade, coachSummary, gameSummary, type FindNote, type GameReport, type GameSummary, type MoveClass, type Side } from '@knightfall/core';
import { MOVE_CLASS_META, MoveGlyph, REPORT_TABLE_CLASSES } from '../../../shared/analysis/index.ts';
import type { StoredGame } from '../../../shared/db.ts';
import { motionOff } from '../../../shared/settings.ts';
import { Button } from '../../../shared/ui.tsx';
import { CoachBubble } from './CoachBubble.tsx';
import { EvalGraph, type GraphDot } from './parts.tsx';
import { moveLabel, phaseRows, siteAccuracyLine } from './reviewExtras.ts';
import { phaseMarks, type GraphGeometry } from './reviewLogic.ts';
import { formatSpent, timeAdvice, timeStats, type TimeControl } from './timeLogic.ts';

/** Where the collapsible part of the count table starts. */
const COLLAPSE_FROM = REPORT_TABLE_CLASSES.indexOf('inaccuracy');

const fmt1 = (n: number | null) => (n === null ? '—' : n.toFixed(1));
const fmtRating = (n: number | null) => (n === null ? '—' : String(Math.round(n)));

/** White | row label | Black. The scoreboard and the counts table share it so their columns line up. */
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_6.75rem_minmax(0,1fr)] items-center gap-1.5';

function RowLabel({ children }: { children: ReactNode }) {
  return <span className="text-center text-xs font-semibold text-ink-300">{children}</span>;
}

/** A white-side or black-side value box. */
function SideBox({ side, children, caption }: { side: Side; children: ReactNode; caption?: string }) {
  return (
    <div
      className={`rounded-lg px-1 py-2 text-center ${side === 'w' ? 'bg-ink-100 text-ink-900' : 'border border-ink-600 bg-ink-950 text-ink-100'}`}
      aria-label={side === 'w' ? 'White' : 'Black'}
    >
      <div className="font-mono text-base font-extrabold leading-none min-[360px]:text-lg">{children}</div>
      {caption && <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">{caption}</div>}
    </div>
  );
}

function Player({ name, rating, side, mine }: { name: string; rating: number | undefined; side: Side; mine: boolean }) {
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  return (
    <div className="min-w-0 space-y-1 self-start text-center">
      <div
        className={`mx-auto flex h-12 w-12 items-center justify-center rounded-lg text-xl font-extrabold ${side === 'w' ? 'bg-ink-200 text-ink-900' : 'bg-ink-700 text-ink-100'} ${mine ? 'ring-2 ring-good-500' : ''}`}
        aria-hidden
      >
        {initial}
      </div>
      <div className="truncate text-xs font-semibold text-ink-200" title={name}>{name}</div>
      {rating !== undefined && <div className="font-mono text-xs text-ink-400">{rating}</div>}
    </div>
  );
}

/** One count of the table. A non-zero count is a button that opens the review at that side's first such move. */
function CountCell({ side, cls, n, onOpen }: { side: Side; cls: MoveClass; n: number; onOpen: (side: Side, cls: MoveClass) => void }) {
  const m = MOVE_CLASS_META[cls];
  if (n === 0) return <span className="text-center font-mono font-bold text-ink-400">0</span>;
  return (
    <button
      type="button"
      onClick={() => onOpen(side, cls)}
      aria-label={`${side === 'w' ? 'White' : 'Black'}: ${n} ${m.label.toLowerCase()}. Show these moves`}
      title="Show these moves"
      className={`-my-1 min-h-9 w-full rounded-md font-mono font-bold underline decoration-dotted underline-offset-4 hover:bg-ink-800 focus-visible:outline-2 focus-visible:outline-ember-400 ${m.text}`}
    >
      {n}
    </button>
  );
}

/** A grade glyph with the rounded accuracy, or a dash. */
function Grade({ value }: { value: number | null }) {
  const cls = accuracyGrade(value);
  if (value === null || !cls) return <span className="text-center text-ink-400" aria-label="Not available">{'—'}</span>;
  return (
    <span className="flex items-center justify-center gap-1">
      <MoveGlyph cls={cls} size={20} title={MOVE_CLASS_META[cls].label} />
      <span className="font-mono text-sm font-bold text-ink-100">{Math.round(value)}</span>
    </span>
  );
}

function SummaryHeading({ children }: { children: ReactNode }) {
  return <h3 className="text-sm font-extrabold text-ink-100">{children}</h3>;
}

/** What went well, the turning points (each opens the review at that move) and one thing to practise. */
function SummaryCard({ summary, onSeek }: { summary: GameSummary; onSeek: (index: number) => void }) {
  const { wentWell, turningPoints, practise } = summary;
  return (
    <section aria-label="Game summary" className="space-y-4 rounded-xl border border-ink-700/60 bg-ink-800/60 p-3">
      {wentWell.length > 0 && (
        <div className="space-y-1">
          <SummaryHeading>What went well</SummaryHeading>
          <ul className="space-y-1 text-sm text-ink-200">
            {wentWell.map((t) => (
              <li key={t} className="min-w-0 break-words">
                {t}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="space-y-1">
        <SummaryHeading>Turning points</SummaryHeading>
        {turningPoints.length === 0 ? (
          <p className="text-sm text-ink-300">There was no real turning point in this game.</p>
        ) : (
          <ul className="space-y-1">
            {turningPoints.map((t) => {
              const m = MOVE_CLASS_META[t.cls];
              const label = moveLabel(t);
              return (
                <li key={t.ply}>
                  <button
                    type="button"
                    onClick={() => onSeek(t.ply + 1)}
                    aria-label={`Open move ${label}, ${m.label.toLowerCase()}. ${t.reason}${t.find ? ` ${t.find}` : ''}`}
                    className="grid min-h-11 w-full grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-2 rounded-lg px-2 py-1.5 text-left hover:bg-ink-700 focus-visible:outline-2 focus-visible:outline-ember-400"
                  >
                    <MoveGlyph cls={t.cls} size={20} className="mt-0.5" title={m.label} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-ink-100">{label}</span>
                      <span className="block break-words text-sm text-ink-300">{t.reason}</span>
                      {t.find && <span className="block break-words text-xs font-semibold text-ink-400">{t.find}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {practise && (
        <div className="space-y-1">
          <SummaryHeading>Practise this</SummaryHeading>
          <p className="break-words text-sm text-ink-300">{practise.reason}</p>
          <Link
            to={practise.href}
            className="inline-flex min-h-11 items-center rounded-lg bg-ink-700 px-3 text-sm font-bold text-ink-100 hover:bg-ink-600 focus-visible:outline-2 focus-visible:outline-ember-400"
          >
            Train: {practise.label}
          </Link>
        </div>
      )}
    </section>
  );
}

/** Average time per move for both sides, and one piece of advice for the player. Nothing when no times are known. */
function TimeSection({ report, mySide, times, clocksMs, timeControl }: {
  report: GameReport;
  mySide: Side | null;
  times: readonly (number | null)[];
  clocksMs: readonly (number | null)[];
  timeControl: TimeControl;
}) {
  const white = timeStats(report.moves, times, clocksMs, timeControl, 'w');
  const black = timeStats(report.moves, times, clocksMs, timeControl, 'b');
  if (white.average === null && black.average === null) return null;
  const advice = mySide ? timeAdvice(mySide === 'w' ? white : black, 'you') : null;
  const show = (ms: number | null) => (ms === null ? '—' : formatSpent(ms));
  return (
    <section aria-label="Time" className="space-y-2">
      <h3 className="text-sm font-extrabold text-ink-100">Time</h3>
      <div className={`${COLUMNS} px-[13px]`}>
        <SideBox side="w">{show(white.average)}</SideBox>
        <RowLabel>Average per move</RowLabel>
        <SideBox side="b">{show(black.average)}</SideBox>
      </div>
      {advice && <p className="text-sm text-ink-300">{advice}</p>}
    </section>
  );
}

function HowItWorks() {
  return (
    <details className="rounded-xl border border-ink-700/60 px-3 text-sm text-ink-300">
      <summary className="cursor-pointer py-3 font-bold text-ink-200 focus-visible:outline-2 focus-visible:outline-ember-400">How these numbers work</summary>
      <div className="space-y-2 pb-3">
        <p>Each move gets a label by comparing it with the engine's best move, by how much it lowers the chance of winning.</p>
        <p>Brilliant is a sound sacrifice that is also the best or nearly the best move.</p>
        <p>Accuracy is worked out from every move. It is set to land close to chess.com's number: about 5 points off on average, more in some games.</p>
        <p>The game rating is a rough estimate from accuracy and both players' ratings.</p>
        <p>Another site's engine can see some moves differently.</p>
      </div>
    </details>
  );
}

export const SummaryView = memo(function SummaryView(props: {
  report: GameReport;
  game: StoredGame;
  mySide: Side | null;
  /** Find notes by move index. */
  notes: readonly (FindNote | null)[];
  geom: GraphGeometry;
  dots: GraphDot[];
  /** Time spent on each move in ms, by ply; null when unknown. */
  times: readonly (number | null)[];
  clocksMs: readonly (number | null)[];
  timeControl: TimeControl;
  mistakeCount: number;
  /** False when the user's side is unknown: Practise first asks "Which side were you?". */
  sideKnown: boolean;
  practiseBusy: boolean;
  staleEngine: boolean;
  /** Key moments of the player (brilliant, great, miss, mistake, blunder); the button is hidden when 0. */
  keyMomentCount: number;
  onStart: () => void;
  onKeyMoments: () => void;
  onSeek: (index: number) => void;
  /** Open the review at `side`'s first move of class `cls`. */
  onOpenClass: (side: Side, cls: MoveClass) => void;
  onPractise: (side?: Side) => void;
  onReanalyse: () => void;
}) {
  const { report, game, mySide, notes, geom, dots, mistakeCount, sideKnown, practiseBusy, staleEngine } = props;
  const [open, setOpen] = useState(true);
  const [asking, setAsking] = useState(false);
  const instant = motionOff();
  const summary = useMemo(() => gameSummary(report, mySide, notes), [report, mySide, notes]);
  const phases = useMemo(() => phaseMarks(report.moves, geom), [report, geom]);
  const site = siteAccuracyLine(game);

  const rows = REPORT_TABLE_CLASSES.map((c) => ({ c, w: report.counts.white[c], b: report.counts.black[c] }));
  const byPhase = phaseRows(report);

  const countRow = (r: { c: MoveClass; w: number; b: number }) => {
    const m = MOVE_CLASS_META[r.c];
    return (
      <div key={r.c} className={`${COLUMNS} py-1 text-sm`}>
        <CountCell side="w" cls={r.c} n={r.w} onOpen={props.onOpenClass} />
        <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ink-200">
          <MoveGlyph cls={r.c} size={20} className="shrink-0" title={m.label} />
          <span className="truncate">{m.label}</span>
        </span>
        <CountCell side="b" cls={r.c} n={r.b} onOpen={props.onOpenClass} />
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <CoachBubble>{coachSummary(report, { perspective: mySide, result: game.result })}</CoachBubble>

      <EvalGraph geom={geom} count={report.evals.length} current={null} dots={dots} onSeek={props.onSeek} moves={report.moves} evals={report.evals} phases={phases} />

      <section className="space-y-2 rounded-xl border border-ink-700/60 bg-ink-800/60 p-3" aria-label="Players and accuracy">
        <div className={COLUMNS}>
          <Player name={game.white.name} rating={game.white.rating} side="w" mine={mySide === 'w'} />
          <span />
          <Player name={game.black.name} rating={game.black.rating} side="b" mine={mySide === 'b'} />
        </div>
        <div className={COLUMNS}>
          <SideBox side="w">{fmt1(report.accuracy.white)}</SideBox>
          <RowLabel>Accuracy</RowLabel>
          <SideBox side="b">{fmt1(report.accuracy.black)}</SideBox>
        </div>
        {site && <p className="text-center text-xs text-ink-400">{site}</p>}
        <div className={COLUMNS}>
          <SideBox side="w" caption="est.">{fmtRating(report.estimatedRating.white)}</SideBox>
          <RowLabel>Game rating</RowLabel>
          <SideBox side="b" caption="est.">{fmtRating(report.estimatedRating.black)}</SideBox>
        </div>
      </section>

      <div className="space-y-2">
        <Button variant="good" size="lg" className="w-full text-lg" onClick={props.onStart}>
          Start Review
        </Button>
        {props.keyMomentCount > 0 && (
          <Button variant="secondary" className="w-full" onClick={props.onKeyMoments}>
            Key moments {'\u00b7'} {props.keyMomentCount}
          </Button>
        )}
      </div>

      <section aria-label="Move counts" className="px-[13px]">
        {rows.slice(0, COLLAPSE_FROM).map(countRow)}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? 'Hide mistake counts' : 'Show mistake counts'}
          className="my-0.5 flex w-full items-center justify-center rounded-md py-0.5 text-ink-400 hover:bg-ink-800 hover:text-ink-100 focus-visible:outline-2 focus-visible:outline-ember-400"
        >
          <svg viewBox="0 0 24 24" className={`h-5 w-5 transition-transform ${open ? '' : '-rotate-90'}`} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        {open && (
          <motion.div initial={instant ? false : { opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
            {rows.slice(COLLAPSE_FROM).map(countRow)}
          </motion.div>
        )}
      </section>

      {byPhase.length > 0 && (
        <section aria-label="By phase" className="space-y-2">
          <h3 className="text-sm font-extrabold text-ink-100">By phase</h3>
          {byPhase.map((row) => (
            <div key={row.label} className={`${COLUMNS} px-[13px]`}>
              <Grade value={row.white} />
              <RowLabel>{row.label}</RowLabel>
              <Grade value={row.black} />
            </div>
          ))}
        </section>
      )}

      <TimeSection report={report} mySide={mySide} times={props.times} clocksMs={props.clocksMs} timeControl={props.timeControl} />

      <SummaryCard summary={summary} onSeek={props.onSeek} />

      <div className="space-y-2">
        {sideKnown || !asking ? (
          <Button
            variant="secondary"
            className="w-full"
            disabled={(sideKnown && mistakeCount === 0) || practiseBusy}
            onClick={() => (sideKnown ? props.onPractise() : setAsking(true))}
          >
            {sideKnown ? `Practise ${mistakeCount} mistake${mistakeCount === 1 ? '' : 's'}` : 'Practise my mistakes'}
          </Button>
        ) : (
          <div className="space-y-2" role="group" aria-label="Which side were you?">
            <p className="text-center text-sm font-semibold text-ink-300">Which side were you?</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" disabled={practiseBusy} onClick={() => props.onPractise('w')}>
                White
              </Button>
              <Button variant="secondary" disabled={practiseBusy} onClick={() => props.onPractise('b')}>
                Black
              </Button>
            </div>
          </div>
        )}
        <Link to="/train/mistakes?tab=games" className="block text-center text-xs font-semibold text-ink-400 underline hover:text-ink-200">
          Open My mistakes
        </Link>
      </div>

      <HowItWorks />

      {staleEngine && (
        <p className="flex flex-wrap items-center justify-center gap-x-2 text-xs text-ink-400">
          Analysed with an earlier review version {'·'}
          <button type="button" onClick={props.onReanalyse} className="font-bold text-ember-400 underline hover:text-ember-300">
            Re-analyse
          </button>
        </p>
      )}
    </div>
  );
});
