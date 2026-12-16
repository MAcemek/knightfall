import { useEffect } from 'react';
import { OtbScreen } from './OtbScreen.tsx';
import { Setup } from './Setup.tsx';
import { useOtbGame } from './useOtbGame.ts';

/**
 * Two people, one device, mounted at /legacy/otb. Pick a clock (or none) and how the board behaves, then take turns
 * moving. A game that is left is kept and can be continued.
 */
export default function OtbPage() {
  const api = useOtbGame();
  const gameId = api.game?.id;
  // Starting, continuing or leaving a game swaps the whole page, so start it at the top (the board) on a phone.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [gameId]);
  if (!api.loaded) return null;
  return api.game ? <OtbScreen key={api.game.id} api={api} /> : <Setup api={api} />;
}
