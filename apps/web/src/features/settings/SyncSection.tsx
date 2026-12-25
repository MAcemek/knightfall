import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { isThisDeviceFresh, saveBackup } from '../../shared/backup/backup.ts';
import { formatSyncCode, parseSyncCode } from '../../shared/sync/codeLogic.ts';
import {
  deleteOnlineCopy, joinWithCode, MESSAGES, syncAvailable, syncNow, syncState, turnSyncOff, turnSyncOn, useSyncStatus,
} from '../../shared/sync/syncStore.ts';
import type { Outcome } from '../../shared/sync/runLogic.ts';
import { toast } from '../../shared/toast.tsx';
import { Button, Modal } from '../../shared/ui.tsx';

const CODE_INPUT_CLASS =
  'h-11 w-full max-w-xs rounded-xl border border-ink-600 bg-ink-800 px-3 font-mono text-base font-bold uppercase tracking-wider text-ink-100 placeholder:text-ink-400 focus-visible:outline-2 focus-visible:outline-ember-400';

function ago(at: number | null, now: number): string {
  if (at === null) return 'not yet';
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'just now';
  const [n, unit] = minutes < 60 ? [minutes, 'minute'] : minutes < 1440 ? [Math.floor(minutes / 60), 'hour'] : [Math.floor(minutes / 1440), 'day'];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}

/** Full load: pages hold the rating and settings in memory. */
const reload = () => window.location.assign('/settings?synced=1');

export function SyncSection() {
  const state = useLiveQuery(() => syncState(), []);
  const { running, last } = useSyncStatus();
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shown, setShown] = useState(false);
  const [joining, setJoining] = useState(false);
  const [input, setInput] = useState('');
  const [confirm, setConfirm] = useState<'join' | 'delete' | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    void syncAvailable().then(setAvailable);
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('synced') !== '1') return;
    toast({ title: 'Progress synced', icon: 'check', tone: 'good' });
    params.delete('synced');
    const qs = params.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
  }, []);

  /** Run one action, showing why it did not work. True when it did. */
  const act = async (action: () => Promise<Outcome | null>, ok: Outcome['status'][]): Promise<Outcome | null> => {
    setBusy(true);
    setError('');
    try {
      const r = await action();
      if (!r) return null;
      if (ok.includes(r.status)) return r;
      setError(MESSAGES[r.status] ?? MESSAGES.error!);
      return null;
    } finally {
      setBusy(false);
      setNow(Date.now());
    }
  };

  const turnOn = async () => {
    if (await act(turnSyncOn, ['synced'])) toast({ title: 'Sync is on', icon: 'check', tone: 'good' });
  };

  const join = async () => {
    const code = parseSyncCode(input);
    if (!code) return;
    setConfirm(null);
    setBusy(true);
    setError('');
    try {
      // What is on this device is combined with the other progress; a copy of it comes first.
      if (!(await isThisDeviceFresh())) await saveBackup();
    } catch {
      setError('Could not save a backup of this device first, so nothing was changed.');
      setBusy(false);
      return;
    }
    if (await act(() => joinWithCode(code), ['synced'])) reload();
  };

  const askJoin = async () => {
    setError('');
    if (!parseSyncCode(input)) {
      setError('A sync code is 16 letters and numbers, like ABCD-EFGH-JKMN-PQRS.');
      return;
    }
    if (await isThisDeviceFresh()) await join();
    else setConfirm('join');
  };

  const syncPressed = async () => {
    const r = await act(syncNow, ['synced', 'unchanged', 'deleted']);
    if (r?.status === 'deleted') toast({ title: 'Sync turned off', body: 'The online copy was deleted. Your progress is still on this device.' });
    else if (r?.changedLocal) reload();
  };

  const turnOff = async () => {
    setError('');
    await turnSyncOff();
    setShown(false);
  };

  const remove = async () => {
    setConfirm(null);
    if (!(await act(deleteOnlineCopy, ['deleted']))) return;
    // A later code is only shown when asked for.
    setShown(false);
    toast({ title: 'Online copy deleted', icon: 'check', tone: 'good' });
  };

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(formatSyncCode(code));
      toast({ title: 'Code copied', icon: 'check', tone: 'good' });
    } catch {
      /* the code is on screen to read out */
    }
  };

  // undefined while the database is being read.
  if (state === undefined || (!state && !available)) return null;
  const working = busy || running;
  const message = error || (state && last && MESSAGES[last]) || '';

  return (
    <div className="space-y-3 border-t border-ink-700/60 pt-4">
      <h3 className="font-bold">Keep devices in sync</h3>
      {state ? (
        <>
          <p className="text-sm text-ink-400">Sync is on. To add a device, open Settings on it, press I have a sync code and type the code.</p>
          <div className="flex flex-wrap items-center gap-3">
            {shown ? (
              <>
                <span data-testid="sync-code" className="font-mono text-lg font-extrabold tracking-wider text-ink-50">
                  {formatSyncCode(state.code)}
                </span>
                <Button size="sm" variant="secondary" onClick={() => void copy(state.code)}>
                  Copy
                </Button>
              </>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => setShown(true)}>
                Show code
              </Button>
            )}
          </div>
          <p className="text-sm text-ink-400">Anyone with this code can see and change your progress. Keep it private.</p>
          <p className="text-sm text-ink-400">If you lose every device and the code, the online copy cannot be opened.</p>
          <p className="text-sm font-semibold text-ink-200" role="status">
            {working ? 'Syncing…' : `Last synced ${ago(state.lastSyncAt, now)}`}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" disabled={working} onClick={() => void syncPressed()}>
              Sync now
            </Button>
            <Button disabled={working} onClick={() => void turnOff()}>
              Turn off on this device
            </Button>
            <Button variant="ghost" disabled={working} onClick={() => setConfirm('delete')}>
              Delete the online copy
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-400">
            Keep the same progress on your phone and computer. An encrypted copy is kept online, and only your code can open it.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button disabled={working} onClick={() => void turnOn()}>
              {working && !joining ? 'Working…' : 'Turn on sync'}
            </Button>
            <Button
              disabled={working}
              onClick={() => {
                setJoining(true);
                setError('');
              }}
            >
              I have a sync code
            </Button>
          </div>
          {joining && (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void askJoin();
              }}
            >
              <label className="grid w-full max-w-xs gap-1 text-sm font-semibold text-ink-200">
                Sync code
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="ABCD-EFGH-JKMN-PQRS"
                  maxLength={24}
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className={CODE_INPUT_CLASS}
                />
              </label>
              <Button type="submit" variant="primary" disabled={working || !input.trim()}>
                {working ? 'Joining…' : 'Join'}
              </Button>
            </form>
          )}
        </>
      )}
      {message && (
        <p className="text-sm text-bad-400" role="alert">
          {message}
        </p>
      )}

      <Modal open={confirm !== null} onClose={() => setConfirm(null)} label={confirm === 'delete' ? 'Delete the online copy' : 'Combine progress'}>
        <h2 className="text-lg font-extrabold">{confirm === 'delete' ? 'Delete the online copy?' : 'Combine progress?'}</h2>
        <p className="mt-3 text-sm text-ink-200">
          {confirm === 'delete'
            ? 'Sync turns off on all your devices. The progress on each device stays there.'
            : 'The progress on this device and the progress behind the code will be combined. A backup of this device is downloaded first.'}
        </p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <Button variant="ghost" onClick={() => setConfirm(null)}>
            Cancel
          </Button>
          {confirm === 'delete' ? (
            <Button variant="danger" onClick={() => void remove()}>
              Delete
            </Button>
          ) : (
            <Button variant="primary" onClick={() => void join()}>
              Combine
            </Button>
          )}
        </div>
      </Modal>
    </div>
  );
}
