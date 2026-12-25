import { useEffect, useRef, useState } from 'react';
import { deviceCounts, isThisDeviceFresh, restoreBackup, saveBackup, type DeviceCounts } from '../../shared/backup/backup.ts';
import { forgetTransfer, receiveProgress, sendProgress } from '../../shared/backup/transfer.ts';
import { formatTransferCode } from '../../shared/backup/transferLogic.ts';
import { MAX_BACKUP_BYTES, parseBackup, type BackupSummary, type CleanBackup } from '../../shared/backup/backupLogic.ts';
import { useBackupReminder } from '../../shared/backup/useBackupReminder.ts';
import { SyncSection } from './SyncSection.tsx';
import { db } from '../../shared/db.ts';
import { toast } from '../../shared/toast.tsx';
import { Button, Modal, Panel } from '../../shared/ui.tsx';

interface Pending {
  backup: CleanBackup;
  summary: BackupSummary;
  device: DeviceCounts | null;
  /** Where it came from: a backup file, or another device by transfer code. */
  source: 'file' | 'device';
  /** Nothing here to lose: no safety backup download first. */
  fresh: boolean;
  /** For progress from another device: the server forgets it once it is restored here. */
  transferId?: string;
}

const CODE_INPUT_CLASS =
  'h-11 w-full max-w-xs rounded-xl border border-ink-600 bg-ink-800 px-3 font-mono text-lg font-bold uppercase tracking-widest text-ink-100 placeholder:text-ink-400 focus-visible:outline-2 focus-visible:outline-ember-400';

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'an unknown date' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function BackupPanel() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  const reminder = useBackupReminder();
  const [sentCode, setSentCode] = useState('');
  const [receiving, setReceiving] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [moving, setMoving] = useState<'send' | 'receive' | null>(null);
  const [moveError, setMoveError] = useState('');

  useEffect(() => {
    if (window.location.hash === '#backup') document.getElementById('backup')?.scrollIntoView({ block: 'start' });
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('restored') !== '1') return;
    const syncOff = params.get('syncoff') === '1';
    toast({ title: 'Progress restored', ...(syncOff ? { body: 'Sync was turned off on this device.' } : {}), icon: 'check', tone: 'good' });
    params.delete('restored');
    params.delete('syncoff');
    const qs = params.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const name = await saveBackup();
      toast({ title: 'Backup saved', body: name, icon: 'check', tone: 'good' });
    } catch {
      setError('Could not save the backup.');
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = '';
    if (!file) return;
    setError('');
    if (file.size > MAX_BACKUP_BYTES) {
      setError('That file is too large to be a Knightfall backup.');
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setError('Could not read that file.');
      return;
    }
    await offer(text, 'file', setError);
  };

  /** Check a backup's text and ask before replacing this device's progress with it. */
  const offer = async (text: string, source: Pending['source'], fail: (msg: string) => void, transferId?: string) => {
    const r = parseBackup(text, db.verno);
    if (!r.ok) {
      fail(r.error);
      return;
    }
    setRestoreError('');
    let device: DeviceCounts | null = null;
    let fresh = false;
    try {
      [device, fresh] = await Promise.all([deviceCounts(), isThisDeviceFresh()]);
    } catch {
      /* the confirmation just shows the backup's numbers, and a safety copy is made */
    }
    setPending({ backup: r.backup, summary: r.summary, device, source, fresh, ...(transferId ? { transferId } : {}) });
  };

  const send = async () => {
    setMoving('send');
    setMoveError('');
    setSentCode('');
    setReceiving(false);
    try {
      const r = await sendProgress();
      if (r.ok) setSentCode(r.code);
      else setMoveError(r.error);
    } catch {
      setMoveError('Could not send your progress. Try again.');
    } finally {
      setMoving(null);
    }
  };

  const receive = async () => {
    setMoving('receive');
    setMoveError('');
    try {
      const r = await receiveProgress(codeInput);
      if (r.ok) await offer(r.text, 'device', setMoveError, r.id);
      else setMoveError(r.error);
    } catch {
      setMoveError('Could not receive the progress. Try again.');
    } finally {
      setMoving(null);
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(formatTransferCode(sentCode));
      toast({ title: 'Code copied', icon: 'check', tone: 'good' });
    } catch {
      /* the code is on screen to read out */
    }
  };

  const replace = async () => {
    if (!pending || busy) return;
    setBusy(true);
    setRestoreError('');
    try {
      // Safety copy of what is on this device now. If it cannot be made, nothing is replaced.
      if (!pending.fresh) await saveBackup();
    } catch {
      setRestoreError('Could not save a backup of this device first, so nothing was replaced.');
      setBusy(false);
      return;
    }
    let wasSynced: boolean;
    try {
      wasSynced = await restoreBackup(pending.backup);
    } catch {
      setRestoreError('Restore failed. Nothing was changed.');
      setBusy(false);
      return;
    }
    if (pending.transferId) await forgetTransfer(pending.transferId);
    // A full page load: settings, sound and the battle connection hold in-memory copies of the old data.
    window.location.assign(`/settings?restored=1${wasSynced ? '&syncoff=1' : ''}`);
  };

  const saveFirst = async () => {
    setBusy(true);
    try {
      const name = await saveBackup();
      toast({ title: 'Backup saved', body: name, icon: 'check', tone: 'good' });
    } catch {
      setRestoreError('Could not save a backup of this device.');
    } finally {
      setBusy(false);
    }
  };

  const s = pending?.summary;
  const d = pending?.device;
  const theirs = pending?.source === 'device' ? 'Other device' : 'Backup file';

  return (
    <div id="backup">
      <Panel className="space-y-4">
        <h2 className="text-lg font-extrabold">Backup</h2>
        {reminder && (
          <p className="rounded-xl border border-ember-500/30 bg-ember-500/10 px-3 py-2 text-sm font-semibold text-ember-300" role="status">
            {reminder} Press Save backup to keep a copy.
          </p>
        )}
        <p className="text-sm text-ink-400">Your progress is stored in this browser. Save a backup file to keep it safe.</p>
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" disabled={busy} onClick={() => void save()}>
            Save backup
          </Button>
          <Button disabled={busy} onClick={() => fileInput.current?.click()}>
            Restore backup
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Backup file"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        {error && (
          <p className="text-sm text-bad-400" role="alert">
            {error}
          </p>
        )}

        <SyncSection />

        <div className="space-y-3 border-t border-ink-700/60 pt-4">
          <h3 className="font-bold">Move to another device</h3>
          <p className="text-sm text-ink-400">
            Send your progress with a one-time code, then type the code on the other device, in the browser or the home-screen app.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy || moving !== null} onClick={() => void send()}>
              {moving === 'send' ? 'Sending…' : 'Send to another device'}
            </Button>
            <Button
              disabled={busy || moving !== null}
              onClick={() => {
                setReceiving(true);
                setSentCode('');
                setMoveError('');
              }}
            >
              Receive from another device
            </Button>
          </div>
          {moving === 'send' && <p className="text-sm text-ink-400">This can take up to a minute while the server wakes up.</p>}
          {sentCode && (
            <div className="space-y-2 rounded-xl border border-good-500/40 bg-good-500/10 p-3" role="status">
              <p className="text-sm text-ink-200">On your other device, open Settings, press Receive from another device and type:</p>
              <div className="flex flex-wrap items-center gap-3">
                <span data-testid="transfer-code" className="font-mono text-2xl font-extrabold tracking-widest text-ink-50">
                  {formatTransferCode(sentCode)}
                </span>
                <Button size="sm" variant="secondary" onClick={() => void copyCode()}>
                  Copy
                </Button>
              </div>
              <p className="text-xs text-ink-400">The code works for 15 minutes, until your other device has the progress. It also stays on this device.</p>
            </div>
          )}
          {receiving && (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void receive();
              }}
            >
              <label className="grid w-full max-w-xs gap-1 text-sm font-semibold text-ink-200">
                Transfer code
                <input
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="ABCD-EFGH-JKMN"
                  maxLength={20}
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className={CODE_INPUT_CLASS}
                />
              </label>
              <Button type="submit" variant="primary" disabled={busy || moving !== null || !codeInput.trim()}>
                {moving === 'receive' ? 'Receiving…' : 'Receive'}
              </Button>
            </form>
          )}
          {moveError && (
            <p className="text-sm text-bad-400" role="alert">
              {moveError}
            </p>
          )}
        </div>
      </Panel>

      <Modal open={!!pending} onClose={busy ? undefined : () => setPending(null)} label="Replace all progress">
        <h2 className="text-lg font-extrabold">Replace all progress on this device?</h2>
        {s && (
          <div className="mt-3 text-sm text-ink-200">
            <p>{pending?.source === 'device' ? 'Sent from your other device' : 'Backup file'}, made on {formatDate(s.exportedAt)}</p>
            <div className="mt-2 grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1">
              <span />
              <span className="text-xs font-bold uppercase tracking-wider text-ink-400">This device</span>
              <span className="text-xs font-bold uppercase tracking-wider text-ink-400">{theirs}</span>
              {[
                ['Player', d?.playerName ?? '-', s.playerName ?? '-'],
                ['Puzzle rating', d?.rating ?? '-', s.puzzleRating ?? '-'],
                ['Puzzles tried', d?.attempts ?? '-', s.attempts],
                ['Battles', d?.battles ?? '-', s.battles],
                ['Games', d?.games ?? '-', s.games],
                ['Custom puzzles', d?.customPuzzles ?? '-', s.customPuzzles],
              ].map(([label, now, then]) => (
                <div key={label} className="contents">
                  <span>{label}</span>
                  <span className="font-mono">{now}</span>
                  <span className="font-mono">{then}</span>
                </div>
              ))}
            </div>
            {d && d.attempts > s.attempts && (
              <p className="mt-2 font-semibold text-ember-300">This device has more puzzles than the {pending?.source === 'device' ? 'other device' : 'backup file'}.</p>
            )}
            {s.skipped > 0 && <p className="mt-2 text-ink-400">{plural(s.skipped, 'damaged entry', 'damaged entries')} will be skipped</p>}
          </div>
        )}
        <p className="mt-3 text-sm font-semibold text-bad-400">
          Everything stored on this device now will be replaced.{pending?.fresh ? '' : ' A backup of this device is downloaded first.'}
        </p>
        {restoreError && (
          <p className="mt-3 text-sm font-semibold text-bad-400" role="alert">
            {restoreError}
          </p>
        )}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <Button disabled={busy} onClick={() => void saveFirst()}>
            Save a backup of this device first
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => setPending(null)}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void replace()}>
            {busy ? 'Working...' : 'Replace progress'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
