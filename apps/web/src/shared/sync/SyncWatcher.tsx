import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { CHECK_AFTER_HIDDEN_MS, isPlayingPath } from './scheduleLogic.ts';
import { holdPlaying, noteInteraction, reloadIfPending, syncAuto, uploadWaiting, useSyncStatus } from './syncStore.ts';

/** Runs sync at the right moments. Renders nothing. */
export function SyncWatcher() {
  const { pathname } = useLocation();
  const { last } = useSyncStatus();
  const waiting = last === 'waiting';
  const waitingRef = useRef(waiting);
  waitingRef.current = waiting;

  // A page someone plays on tells every tab to leave the data alone.
  const playing = isPlayingPath(pathname);
  useEffect(() => (playing ? holdPlaying() : undefined), [playing]);

  useEffect(() => {
    const touched = () => noteInteraction();
    window.addEventListener('pointerdown', touched, { capture: true, once: true });
    window.addEventListener('keydown', touched, { capture: true, once: true });
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        void uploadWaiting().then((due) => (due ? syncAuto('auto') : undefined));
        return;
      }
      reloadIfPending();
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (away >= CHECK_AFTER_HIDDEN_MS || waitingRef.current) void syncAuto('auto');
    };
    document.addEventListener('visibilitychange', onVisibility);
    void syncAuto('start');
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointerdown', touched, { capture: true });
      window.removeEventListener('keydown', touched, { capture: true });
    };
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (pathname !== '/' && pathname !== '/settings') return;
    reloadIfPending();
    void (async () => {
      if (waitingRef.current || (await uploadWaiting())) await syncAuto('auto');
    })();
  }, [pathname]);

  return null;
}
