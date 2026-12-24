import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { REPORT_VERSION } from '@knightfall/core';
import { EmptyState, Icons, PageHeader, Panel, Pill, Segmented, Stat } from '../../../shared/ui.tsx';
import { MiniBoard } from '../../openings/MiniBoard.tsx';
import type { OpeningData, Side } from '../../openings/openingLogic.ts';
import { drillPath, lessonPath } from '../../openings/paths.ts';
import { useOpeningData } from '../../openings/useOpeningData.ts';
import { updateLine } from '../insights/insightsLogic.ts';
import { useReviewedGames } from '../insights/useInsightsData.ts';
import {
  buildOpeningReport, costText, headline, leaveText, MIN_HEADLINE_GAMES, MIN_REPORT_GAMES, points, practiceFor, shownSide, spotText, standingText, topSpots,
  type OpeningSpot, type OpeningSummaryRow,
} from './openingReportLogic.ts';

const SIDES = [{ id: 'w', label: 'As White' }, { id: 'b', label: 'As Black' }] as const;
const SIDE_NAME = { w: 'White', b: 'Black' } as const;

/** /analysis/openings: which openings cost the player the most, from their stored reviews. */
export default function OpeningReportPage() {
  const { inputs, users, reviews, updating } = useReviewedGames();
  const report = useMemo(() => (inputs && users ? buildOpeningReport(inputs, users, REPORT_VERSION) : undefined), [inputs, users]);
  const opening = useOpeningData();
  const [search, setSearch] = useSearchParams();

  const header = <PageHeader title="Opening report" subtitle="Where your openings cost you points" icon={Icons.book('h-6 w-6')} />;
  if (!report) {
    return (
      <div className="mx-auto max-w-5xl">
        {header}
        <p className="p-10 text-center text-ink-400">Loading…</p>
      </div>
    );
  }

  const progress = updating && (
    <p role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-ink-800/70 px-4 py-3 text-sm text-ink-200">
      <span className="h-2 w-2 animate-pulse rounded-full bg-ember-400" />
      {updateLine(updating.done, updating.total)}
      <span className="text-ink-400">(new move insights, runs in the background)</span>
    </p>
  );

  if (report.games < MIN_REPORT_GAMES) {
    return (
      <div className="mx-auto max-w-5xl">
        {header}
        {progress}
        <EmptyState
          icon={Icons.search('h-6 w-6')}
          title={`Review ${MIN_REPORT_GAMES} games to see your opening report`}
          action={<Link to="/analysis" className="font-bold text-ember-400">Import games</Link>}
        >
          {report.games === 0 ? 'No usable reviews yet.' : `${report.games} usable ${report.games === 1 ? 'review' : 'reviews'} so far.`}{' '}
          {report.unknownSide > 0
            ? `${report.unknownSide} of ${reviews} ${reviews === 1 ? 'review was' : 'reviews were'} skipped because we do not know which side is yours. Import by username to fix that.`
            : 'Import games by your username, review them, and your openings show up here.'}
        </EmptyState>
      </div>
    );
  }

  const side = shownSide(search.get('side'), report.rows);
  const rows = report.rows.filter((r) => r.side === side);
  const repeated = rows.filter((r) => r.games > 1);
  const once = rows.filter((r) => r.games === 1);
  const spots = topSpots(report.spots, side);
  const { costliest, strongest } = headline(rows);
  const data = opening.status === 'ready' ? opening.data : null;
  const pickSide = (v: Side) =>
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('side', v);
        return next;
      },
      { replace: true },
    );

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {header}
      {progress}
      <Segmented options={SIDES} value={side} onChange={pickSide} label="Your colour" />

      {costliest || strongest ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {costliest && <SummaryCard label="Costs you the most" row={costliest} accent="text-bad-400" />}
          {strongest && <SummaryCard label="Your steadiest" row={strongest} accent="text-good-400" />}
        </div>
      ) : (
        <p className="px-1 text-sm text-ink-400">Play an opening in {MIN_HEADLINE_GAMES} reviewed games to compare your openings.</p>
      )}

      <Panel>
        <h2 className="mb-3 text-lg font-extrabold">Fix these first</h2>
        {spots.length === 0 ? (
          <p className="text-sm text-ink-400">No repeated opening mistakes found. Nice.</p>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">{spots.map((s) => <SpotCard key={s.key} spot={s} />)}</div>
        )}
      </Panel>

      <Panel>
        <h2 className="mb-3 text-lg font-extrabold">Your openings as {SIDE_NAME[side]}</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-ink-400">No reviewed games as {SIDE_NAME[side]} yet.</p>
        ) : (
          <div className="space-y-2">
            {repeated.map((r) => <OpeningItem key={r.family} row={r} data={data} />)}
            {once.length > 0 && (
              <details open={repeated.length === 0}>
                <summary className="flex min-h-11 cursor-pointer items-center px-1 text-sm font-bold text-ink-300 hover:text-ink-100">
                  Played once ({once.length})
                </summary>
                <div className="space-y-2">{once.map((r) => <OpeningItem key={r.family} row={r} data={data} />)}</div>
              </details>
            )}
          </div>
        )}
      </Panel>

      <p className="px-1 text-xs text-ink-400">
        A point is one full game: a win is 1, a draw is half. Costs count your first 12 moves, measured against the engine's best move. Known moves come from a list of
        named openings, so leaving them is not always a mistake.
      </p>

      {(report.unknownSide > 0 || report.outdated > 0 || report.custom > 0) && (
        <p className="px-1 text-xs text-ink-400">
          {report.unknownSide > 0 && `${report.unknownSide} ${report.unknownSide === 1 ? 'review' : 'reviews'} skipped: we do not know which side was yours (import by username). `}
          {report.outdated > 0 && !updating && `${report.outdated} ${report.outdated === 1 ? 'review' : 'reviews'} skipped: it could not be updated. `}
          {report.custom > 0 && `${report.custom} ${report.custom === 1 ? 'review' : 'reviews'} skipped: the game did not start from the normal position.`}
        </p>
      )}
    </div>
  );
}

function SummaryCard({ label, row, accent }: { label: string; row: OpeningSummaryRow; accent: string }) {
  return (
    <Stat
      label={label}
      value={<span className="break-words font-sans text-xl">{row.family}</span>}
      accent={accent}
      sub={
        <>
          <span className="block">{points(row.lossPerGame)} points per game over {row.games} games</span>
          <span className="block">{standingText(row.standing)}</span>
        </>
      }
    />
  );
}

function SpotCard({ spot }: { spot: OpeningSpot }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-ink-800/70 p-3">
      <MiniBoard fen={spot.fen} orientation={spot.side === 'w' ? 'white' : 'black'} />
      <div className="min-w-0 flex-1 break-words text-sm">
        <div className="font-bold">Move {spot.moveNumber} · {spot.family}</div>
        <div className="text-ink-400">{spotText(spot)}</div>
        <div className="mt-1">You played {spot.played.map((p) => (p.count > 1 ? `${p.san} (${p.count}×)` : p.san)).join(', ')}</div>
        <div className="font-semibold text-good-400">Better: {spot.best}</div>
        <div className="text-ink-400">{costText(spot)}</div>
        <Link to={spot.href} className="inline-flex min-h-11 items-center gap-1.5 font-bold text-ember-400 hover:underline">
          See it in the game
        </Link>
      </div>
    </div>
  );
}

function OpeningItem({ row, data }: { row: OpeningSummaryRow; data: OpeningData | null }) {
  const { lesson, drill } = practiceFor(row.family, row.side, data);
  const leave = leaveText(row.leave);
  return (
    <div className="rounded-xl bg-ink-800/70 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="break-words font-semibold">{row.family}</div>
          <div className="text-xs text-ink-400">
            {row.eco ? `${row.eco} · ` : ''}{row.games} {row.games === 1 ? 'game' : 'games'} · {row.wins}W {row.draws}D {row.losses}L
          </div>
        </div>
        <div className="flex gap-4 text-right font-mono text-sm">
          <div>
            <div className="font-bold">{points(row.lossPerGame)}</div>
            <div className="text-xs text-ink-400">points lost per game</div>
          </div>
          <div>
            <div className="font-bold">{row.score === null ? '–' : `${Math.round(row.score * 100)}%`}</div>
            <div className="text-xs text-ink-400">score</div>
          </div>
        </div>
      </div>
      {leave && <p className="mt-1 text-sm text-ink-300">{leave}</p>}
      {(lesson || drill) && (
        <div className="mt-1 flex flex-wrap gap-2">
          {lesson && (
            <Link to={lessonPath(lesson.id)} title={lesson.title} className="inline-flex min-h-11 items-center rounded-xl hover:underline">
              <Pill className="text-ember-400">{Icons.book('h-3.5 w-3.5')} Lesson</Pill>
            </Link>
          )}
          {drill && (
            <Link to={drillPath(row.family, row.side)} className="inline-flex min-h-11 items-center rounded-xl hover:underline">
              <Pill className="text-ember-400">{Icons.target('h-3.5 w-3.5')} Drill</Pill>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
