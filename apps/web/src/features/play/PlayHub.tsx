import { useEffect, useState } from 'react';
import { TrapDoorCard } from './TrapDoorCard.tsx';
import { ModeCard } from '../../legacy/LegacyHome.tsx';
import { getKV, KEYS } from '../../shared/db.ts';
import { Icons, PageHeader } from '../../shared/ui.tsx';
import { sanitizeBotGame } from './playLogic.ts';

/** /play: every way to play a whole game. A card says so when a game was left unfinished. */
export function PlayHub() {
  const [going, setGoing] = useState({ bot: false, ai: false, otb: false });
  useEffect(() => {
    let live = true;
    void Promise.all([KEYS.botGame, KEYS.legacyAiGame, KEYS.otbGame].map((k) => getKV<unknown>(k, null))).then(
      ([bot, ai, otb]) => live && setGoing({ bot: sanitizeBotGame(bot) != null, ai: ai != null, otb: otb != null }),
    );
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Play" subtitle="Whole games, against the engine or a friend" icon={Icons.pawn('h-6 w-6')} />
      <div className="grid gap-3">
        <TrapDoorCard title="Trap Door" isNew />
        <ModeCard to="/play/bot" title="Bot games" text="Slow training games, with an optional blunder check" icon={Icons.clock('h-6 w-6')} inProgress={going.bot} />
        <ModeCard to="/legacy/computer" title="Computer" text="Levels 1 to 8, in nine variants" icon={Icons.pawn('h-6 w-6')} inProgress={going.ai} />
        <ModeCard to="/legacy/otb" title="Over the board" text="Two players on one device, ten variants" icon={Icons.users('h-6 w-6')} inProgress={going.otb} />
      </div>
    </div>
  );
}
