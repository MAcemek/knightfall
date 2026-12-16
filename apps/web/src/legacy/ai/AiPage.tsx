import { useEffect } from 'react';
import { AiScreen } from './AiScreen.tsx';
import { AiSetup } from './AiSetup.tsx';
import { useAiGame } from './useAiGame.ts';

/** Play the computer, mounted at /legacy/computer. A game that is left is kept and can be continued. */
export default function AiPage() {
  const api = useAiGame();
  const gameId = api.game?.id;
  // Starting, continuing or leaving a game swaps the whole page, so start it at the top (the board) on a phone.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [gameId]);
  if (!api.loaded) return null;
  return api.game ? <AiScreen key={api.game.id} api={api} /> : <AiSetup api={api} />;
}
