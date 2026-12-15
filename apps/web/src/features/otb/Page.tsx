import { OtbScreen } from './OtbScreen.tsx';
import { Setup } from './Setup.tsx';
import { useOtbGame } from './useOtbGame.ts';

/**
 * Two people, one device, mounted at /otb. Pick a clock (or none) and how the board behaves, then take turns
 * moving. A game that is left is kept and can be continued.
 */
export default function OtbPage() {
  const api = useOtbGame();
  if (!api.loaded) return null;
  return api.game ? <OtbScreen key={api.game.id} api={api} /> : <Setup api={api} />;
}
