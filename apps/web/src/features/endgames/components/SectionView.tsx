import { Link } from 'react-router-dom';
import { Icons, PageHeader, Panel } from '../../../shared/ui.tsx';
import { positionsOfTopic, topicsOfSection } from '../navigation.ts';
import type { EndgameSection } from '../positions.ts';
import { useEndgameProgress } from '../progressStore.ts';
import { BackLink, FOCUS, OfflineNotice, ProgressLine } from './shared.tsx';

/** /train/endgames/s/:section: the topics of one section. */
export function SectionView({ section }: { section: EndgameSection }) {
  const progress = useEndgameProgress() ?? {};
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={section.title} subtitle={section.blurb} icon={Icons.trophy('h-6 w-6')} right={<BackLink to="/train/endgames">Endgames</BackLink>} />
      <OfflineNotice />
      <Panel>
        <ul className="divide-y divide-ink-700/60">
          {topicsOfSection(section.id).map((t) => (
            <li key={t.id}>
              <Link to={`/train/endgames/t/${t.id}`} className={`flex min-h-11 items-center gap-3 py-3 transition-colors hover:text-ember-400 ${FOCUS}`}>
                <span className="min-w-0 flex-1">
                  <span className="mb-0.5 block font-bold">{t.title}</span>
                  <ProgressLine positions={positionsOfTopic(t.id)} progress={progress} />
                </span>
                {Icons.chevRight('h-4 w-4 shrink-0 text-ink-500')}
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
