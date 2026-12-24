import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { getKV, KEYS } from '../shared/db.ts';
import { Icons, PageHeader } from '../shared/ui.tsx';

export function ModeCard({ to, title, text, icon, inProgress }: { to: string; title: string; text: string; icon: ReactNode; inProgress: boolean }) {
  return (
    <Link
      to={to}
      className="flex min-h-24 items-center gap-4 rounded-2xl border border-ink-700 bg-ink-800 p-4 transition hover:border-ember-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400"
    >
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-ink-900 text-ember-400">{icon}</div>
      <div className="min-w-0">
        <h2 className="text-lg font-extrabold">{title}</h2>
        <p className="text-sm text-ink-400">{text}</p>
        {inProgress && <p className="mt-1 text-xs font-semibold text-ember-400">Game in progress</p>}
      </div>
    </Link>
  );
}

/** The two offline modes. A card says so when a game was left unfinished. */
export function LegacyHome() {
  const [ai, setAi] = useState(false);
  const [otb, setOtb] = useState(false);
  useEffect(() => {
    let live = true;
    void getKV<unknown>(KEYS.legacyAiGame, null).then((v) => live && setAi(v != null));
    void getKV<unknown>(KEYS.otbGame, null).then((v) => live && setOtb(v != null));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Play offline"
        subtitle="No connection needed"
        icon={Icons.pawn('h-6 w-6')}
        right={
          <Link to="/play" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-400 transition hover:text-ink-100">
            ← Play
          </Link>
        }
      />
      <div className="grid gap-3">
        <ModeCard to="/legacy/computer" title="Computer" text="Stockfish, levels 1 to 8, in eight variants" icon={Icons.pawn('h-6 w-6')} inProgress={ai} />
        <ModeCard to="/legacy/otb" title="Over the board" text="Two players on one phone or tablet, nine variants, seven kinds of clock" icon={Icons.users('h-6 w-6')} inProgress={otb} />
      </div>
    </div>
  );
}
