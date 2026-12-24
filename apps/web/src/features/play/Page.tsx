import { Route, Routes } from 'react-router-dom';
import { GameScreen } from './GameScreen.tsx';
import { Lobby } from './Lobby.tsx';
import { PlayHub } from './PlayHub.tsx';
import { useBotGame } from './useBotGame.ts';

/**
 * Slow training games against a limited-strength Stockfish.
 * With the blunder check on (the default), every move is held until checks, captures and threats are ticked.
 */
function BotPage() {
  const api = useBotGame();
  if (!api.loaded) return null;
  return api.game ? <GameScreen key={api.game.id} api={api} /> : <Lobby api={api} />;
}

/** Mounted at /play/*: the Play hub, with bot games at /play/bot. */
export default function PlayPage() {
  return (
    <Routes>
      <Route index element={<PlayHub />} />
      <Route path="bot" element={<BotPage />} />
      <Route path="*" element={<PlayHub />} />
    </Routes>
  );
}
