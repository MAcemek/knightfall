import { Link } from 'react-router-dom';
import { pieceUrl } from '../../../shared/Board/index.ts';
import { Icons, PageHeader } from '../../../shared/ui.tsx';
import { endgameSummary } from '../endgameSummary.ts';
import { positionsOfSection } from '../navigation.ts';
import { SECTIONS } from '../positions.ts';
import { useEndgameProgress } from '../progressStore.ts';
import { BackLink, FOCUS, OfflineNotice, ProgressLine } from './shared.tsx';

/** /train/endgames: the six sections. */
export function EndgameList() {
  const progress = useEndgameProgress() ?? {};
  const { solved, total } = endgameSummary(progress);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Endgames"
        subtitle={`Play it out against perfect defence · ${solved} of ${total} solved`}
        icon={Icons.trophy('h-6 w-6')}
        right={<BackLink to="/train">Train</BackLink>}
      />
      <OfflineNotice />
      <ul className="grid gap-3 sm:grid-cols-2">
        {SECTIONS.map((s) => (
          <li key={s.id}>
            <Link
              to={`/train/endgames/s/${s.id}`}
              className={`flex h-full animate-rise flex-col gap-3 rounded-2xl border border-ink-700/60 bg-ink-850 p-4 shadow-xl shadow-black/20 transition-colors hover:border-ember-400/60 ${FOCUS}`}
            >
              <span aria-hidden="true" className="flex h-14 items-center gap-1 rounded-xl bg-ink-700/60 px-2">
                {s.pieces.map((code, i) => (
                  <img key={i} src={pieceUrl(code)} alt="" className="h-11 w-11" />
                ))}
              </span>
              <span className="flex-1">
                <span className="block text-lg font-extrabold">{s.title}</span>
                <span className="block text-sm text-ink-400">{s.blurb}</span>
              </span>
              <ProgressLine positions={positionsOfSection(s.id)} progress={progress} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
