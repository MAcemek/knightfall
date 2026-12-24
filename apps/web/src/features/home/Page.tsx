import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { dailyStreak, utcDateKey } from '@knightfall/core';
import { useBackupReminder } from '../../shared/backup/useBackupReminder.ts';
import { db } from '../../shared/db.ts';
import { useSettings } from '../../shared/settings.ts';
import { useProfile } from '../../shared/profile.ts';
import { useReviewSummary } from '../../shared/progress/index.ts';
import { prefetchAround } from '../../shared/puzzleSource.ts';
import { Icons, Panel } from '../../shared/ui.tsx';
import type { StripView } from '../coach/todayText.ts';
import { homeStrip } from '../coach/todayText.ts';
import { useToday } from '../coach/todayStore.ts';
import { CodeCard } from '../battle/CodeCard.tsx';
import { MyCode } from '../battle/MyCode.tsx';
import { StartLevelButtons } from '../puzzles/StartLevelGate.tsx';
import type { StartLevel } from '../puzzles/startLevel.ts';
import { saveStartLevel, shouldAskStartLevel } from '../puzzles/startLevelStore.ts';
import { shouldOfferTour } from '../tour/tourLogic.ts';
import { getTourState, startTour } from '../tour/tourStore.ts';
import { isReturning, nextStep, solvedToday, startOfLocalDay, type SavedGame } from './homeLogic.ts';
import { NextStepCard } from './NextStepCard.tsx';
import { readSavedGames } from './savedGames.ts';
import { TodayCard } from './TodayCard.tsx';
import { InstallCard } from './InstallCard.tsx';
import { NewGamesCard } from './NewGamesCard.tsx';

const MODES = [
  { to: '/puzzles', title: 'Puzzles', blurb: 'Rated tactics matched to your level. Build a streak.', icon: Icons.puzzle, tint: 'from-ember-500/25' },
  { to: '/train', title: 'Train', blurb: 'Drill a theme, your own game mistakes, openings, endgames or board vision. Unrated.', icon: Icons.target, tint: 'from-ember-300/20' },
  { to: '/analysis', title: 'Game Review', blurb: 'Analyse your games with Stockfish and find the turning points.', icon: Icons.search, tint: 'from-good-500/20' },
  { to: '/daily', title: 'Daily Puzzle', blurb: 'One hand-picked puzzle a day, same for everyone.', icon: Icons.calendar, tint: 'from-sky-400/25' },
  { to: '/rush', title: 'Puzzle Rush', blurb: 'Solve as many as you can. Three strikes and you are out.', icon: Icons.bolt, tint: 'from-good-500/25' },
  { to: '/battle', title: 'Puzzle Battle', blurb: 'Race a live opponent through the same puzzles.', icon: Icons.swords, tint: 'from-bad-500/25' },
  { to: '/play', title: 'Play', blurb: 'Bots, the computer, or a friend on this device.', icon: Icons.pawn, tint: 'from-ember-500/20' },
  { to: '/custom', title: 'Custom Puzzles', blurb: 'Set up a position, record the solution, share a link.', icon: Icons.pencil, tint: 'from-violet-400/25' },
  { to: '/stats', title: 'Stats & Achievements', blurb: 'Rating curve, strengths, weaknesses and unlocks.', icon: Icons.chart, tint: 'from-sky-400/15' },
];

const COACH_MODE = { to: '/coach', title: 'Coach', blurb: 'A 12-week plan with a short list for every day.', icon: Icons.bulb, tint: 'from-ember-400/20' };

export default function HomePage() {
  const profile = useProfile();
  const settings = useSettings();
  const navigate = useNavigate();
  const stats = useLiveQuery(async () => {
    const now = Date.now();
    const start = startOfLocalDay(now);
    const todayKey = utcDateKey(new Date(now));
    const [bestRush, daily, solved, attempts, battles, todayAttempts, todayBattles] = await Promise.all([
      db.rushRuns.orderBy('score').last(),
      db.daily.toArray(),
      db.attempts.filter((a) => a.solved).count(),
      db.attempts.count(),
      db.battles.count(),
      db.attempts.where('at').aboveOrEqual(start).toArray(),
      db.battles.where('at').aboveOrEqual(start).toArray(),
    ]);
    const todayDaily = daily.find((d) => d.date === todayKey);
    return {
      attempts,
      battles,
      dailies: daily.length,
      bestRush: bestRush?.score ?? 0,
      dailyStreak: dailyStreak(daily.filter((d) => d.solved).map((d) => d.date), todayKey),
      dailySolved: !!todayDaily?.solved,
      dailyAttempted: !!todayDaily,
      solved,
      solvedToday: solvedToday({ attempts: todayAttempts, battles: todayBattles, daily: todayDaily, now }),
    };
  }, []);
  const returning = !!stats && isReturning(stats);
  const backupReminder = useBackupReminder();
  const reviews = useReviewSummary();
  const coach = useToday();
  const modes = coach && !coach.plan ? [...MODES, COACH_MODE] : MODES;
  const rating = profile?.puzzleRating.rating;
  const [saved, setSaved] = useState<SavedGame[]>();
  useEffect(() => {
    let alive = true;
    void readSavedGames().then((games) => {
      if (alive) setSaved(games);
    });
    return () => {
      alive = false;
    };
  }, []);
  const strip = coach ? homeStrip(coach) : undefined;
  const step = nextStep({
    saved,
    reviewsDue: reviews?.due,
    coach: strip && (strip.kind === 'next' ? strip : null),
    dailyAttempted: stats?.dailyAttempted,
  });

  // Whether the first visit still has to ask for a level. Undefined until known.
  const [askLevel, setAskLevel] = useState<boolean>();
  const [saving, setSaving] = useState(false);
  const newPlayer = !!stats && !returning;
  useEffect(() => {
    if (!newPlayer) return;
    let alive = true;
    void shouldAskStartLevel().then((ask) => {
      if (alive) setAskLevel(ask);
    });
    return () => {
      alive = false;
    };
  }, [newPlayer]);
  const chooseLevel = async (level: StartLevel) => {
    setSaving(true);
    await saveStartLevel(level);
    navigate('/puzzles');
  };

  // The tour is offered once someone comes back after their first activity. Nowhere else starts it by itself.
  const tourAsked = useRef(false);
  const activity = stats ? stats.attempts + stats.battles + stats.dailies : 0;
  useEffect(() => {
    if (!activity || tourAsked.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    void getTourState().then((tourState) => {
      if (cancelled) return;
      tourAsked.current = true;
      if (shouldOfferTour({ tourState, activity })) timer = setTimeout(startTour, 400);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activity]);
  useEffect(() => {
    if (rating !== undefined) prefetchAround(rating);
  }, [rating]);

  return (
    <div className="mx-auto max-w-5xl">
      {!stats ? (
        <div aria-hidden className="mb-5 min-h-48" />
      ) : returning ? (
        <>
          <NextStepCard step={step} />
          <div className="mb-3">
            <TodayCard solved={stats.solvedToday} goal={settings.dailyGoal} dailySolved={stats.dailySolved} dailyStreak={stats.dailyStreak} hideDailyRow={step?.kind === 'daily'} />
          </div>
          <div className="mb-3 grid grid-cols-4 gap-2 sm:gap-3">
            <MiniStat label="Rating" value={profile ? Math.round(profile.puzzleRating.rating) : '—'} />
            <MiniStat label="Streak" value={profile ? profile.puzzleStreak.current : '—'} />
            <MiniStat label="Daily" value={stats.dailyStreak} />
            <MiniStat label="Rush" value={stats.bestRush} />
          </div>
        </>
      ) : (
      <section className="relative mb-5 overflow-hidden rounded-3xl border border-ink-800 bg-gradient-to-br from-ink-850 via-ink-900 to-ink-950 p-5 sm:mb-8 sm:p-10">
        <img src="/pieces/bN.svg" alt="" className="pointer-events-none absolute -right-8 -top-6 h-64 w-64 rotate-12 opacity-[0.07]" />
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-ember-400">Train your tactics</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-5xl">
          Find the move.
          <br />
          <span className="text-ink-400">Feel the click.</span>
        </h1>
        <div className="mt-5 sm:mt-6">
          {askLevel === false ? (
            <Link to="/puzzles" className="flex min-h-12 items-center justify-center rounded-xl bg-ember-500 px-6 py-3 font-bold text-ink-950 shadow-[0_4px_0_0_var(--color-ember-600)] transition hover:bg-ember-400 sm:inline-flex">
              Start solving
            </Link>
          ) : (
            <div className={askLevel ? '' : 'invisible'}>
              <h2 className="text-lg font-extrabold">Where do you want to start?</h2>
              <p className="mt-1 text-sm text-ink-300">Pick a level for your first puzzles. Your rating adjusts from there.</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <StartLevelButtons disabled={saving} onChoose={(l) => void chooseLevel(l)} />
              </div>
            </div>
          )}
        </div>
        <button type="button" onClick={startTour} className="mt-3 inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-ink-400 underline-offset-4 transition hover:text-ink-100 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400">
          Take the tour
        </button>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:mt-8 sm:grid-cols-4 sm:gap-3">
          <HeroStat label="Puzzle rating" value={profile ? Math.round(profile.puzzleRating.rating) : '—'} />
          <HeroStat label="Streak" value={profile ? `${profile.puzzleStreak.current} 🔥` : '—'} />
          <HeroStat label="Daily streak" value={stats ? `${stats.dailyStreak} days` : '—'} />
          <HeroStat label="Best rush" value={stats?.bestRush ?? '—'} />
        </div>
      </section>
      )}

      {backupReminder && (
        <Link to="/settings#backup" className={`${STRIP} transition hover:bg-ember-500/15`}>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold uppercase tracking-wider text-ember-400">Back up your progress</span>
            <span className="block text-sm font-normal text-ink-300">{backupReminder}</span>
          </span>
          <span className="shrink-0 font-bold">Save a backup</span>
        </Link>
      )}

      {(reviews?.due ?? 0) > 0 && !(returning && (!step || step.kind === 'review')) && (
        <Link to="/train/review" className={`${STRIP} transition hover:bg-ember-500/15`}>
          {Icons.layers('h-5 w-5 shrink-0')}
          <span className="min-w-0 flex-1">
            {reviews!.due} puzzle{reviews!.due === 1 ? '' : 's'} ready for review
          </span>
          {Icons.next('h-5 w-5 shrink-0')}
        </Link>
      )}

      {coach?.plan && strip && !(returning && strip.kind === 'next' && (!step || step.kind === 'coach')) && <CoachStrip strip={strip} />}

      {returning && <NewGamesCard />}

      <InstallCard />

      {returning && (
        <Panel className="mb-6 animate-rise">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.15em] text-ember-400">Battle</h2>
          <div className="mb-3">
            <MyCode compact testId="home-my-code" />
          </div>
          <CodeCard bare onDone={() => navigate('/battle')} />
          <Link to="/battle" className="mt-3 flex min-h-12 items-center justify-center rounded-xl bg-ink-700 px-4 py-3 font-bold shadow-[0_4px_0_0_var(--color-ink-800)] transition hover:bg-ink-600">
            Find an opponent
          </Link>
        </Panel>
      )}

      {/* Phones: compact rows (icon beside the text) so every mode fits in about two screens. */}
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {modes.map((m, i) => (
          <Link
            key={m.to}
            to={m.to}
            style={{ animationDelay: `${i * 45}ms` }}
            className={`group relative animate-rise flex items-center gap-3 overflow-hidden rounded-2xl border border-ink-800 bg-gradient-to-br ${m.tint} to-ink-900 to-60% p-4 transition hover:-translate-y-0.5 hover:border-ink-600 sm:block sm:p-5`}
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ink-950/60 text-ember-400 transition group-hover:scale-110 sm:mb-3">{m.icon('h-6 w-6')}</div>
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold leading-tight sm:leading-normal">{m.title}</h2>
              <p className="mt-0.5 text-sm text-ink-400 sm:mt-1">{m.blurb}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

const STRIP = 'mb-3 flex min-h-11 animate-rise items-center justify-between gap-3 rounded-2xl border border-ember-500/30 bg-ember-500/10 px-4 py-2 font-semibold text-ember-300';

/** The Coach strip: one line before and after the plan, the next task with an Open button during it. */
function CoachStrip({ strip }: { strip: StripView }) {
  if (strip.kind === 'none') return null;
  if (strip.kind === 'next') {
    return (
      <div className={STRIP}>
        {Icons.bulb('h-5 w-5 shrink-0')}
        <Link to="/coach" className="min-w-0 flex-1 rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400">
          <span className="block text-xs font-bold uppercase tracking-wider text-ember-400">Coach, next up</span>
          <span className="block break-words leading-snug">{strip.title}</span>
          <span className="block text-sm font-normal text-ink-300">{strip.sub}</span>
        </Link>
        <Link
          to={strip.to}
          aria-label={`Open ${strip.title}`}
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-ink-700 px-4 font-bold transition hover:bg-ink-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400"
        >
          Open
        </Link>
      </div>
    );
  }
  return (
    <Link to="/coach" className={`${STRIP} transition hover:bg-ember-500/15`}>
      {Icons.bulb('h-5 w-5 shrink-0')}
      <span className="min-w-0 flex-1">{strip.text}</span>
      {Icons.next('h-5 w-5 shrink-0')}
    </Link>
  );
}

function HeroStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-ink-950/50 px-3 py-2.5 sm:px-4 sm:py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">{label}</div>
      <div className="mt-0.5 font-mono text-xl font-bold">{value}</div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-ink-800 bg-ink-900 px-2 py-2 text-center">
      <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-ink-400">{label}</div>
      <div className="font-mono text-lg font-bold">{value}</div>
    </div>
  );
}
