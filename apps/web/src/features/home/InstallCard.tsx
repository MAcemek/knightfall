import { useState } from 'react';
import { useInstall } from '../../shared/pwa/install.ts';
import { IOS_INSTALL_STEPS } from '../../shared/pwa/installLogic.ts';
import { Button, Panel } from '../../shared/ui.tsx';

const HIDDEN_KEY = 'kf-install-card-hidden';

/** "Add Knightfall to your home screen" on Home, until the app is installed or the player hides the card. */
export function InstallCard() {
  const { view, install } = useInstall();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDDEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (hidden || (view !== 'prompt' && view !== 'ios-hint')) return null;

  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(HIDDEN_KEY, '1');
    } catch {
      /* private mode: hidden for this visit only */
    }
  };

  return (
    <Panel className="mb-6 flex animate-rise flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="font-extrabold">Add Knightfall to your home screen</h2>
        <p className="text-sm text-ink-400">{view === 'prompt' ? 'It opens like an app, and puzzles work offline.' : IOS_INSTALL_STEPS}</p>
      </div>
      <div className="flex gap-2">
        {view === 'prompt' && (
          <Button variant="primary" size="sm" onClick={() => void install()}>
            Install
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={hide}>
          Not now
        </Button>
      </div>
    </Panel>
  );
}
