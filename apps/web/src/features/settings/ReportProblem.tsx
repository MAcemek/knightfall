import { useEffect, useState } from 'react';
import { useConnection } from '../../shared/battle/connection.ts';
import { useInstall } from '../../shared/pwa/install.ts';
import { toast } from '../../shared/toast.tsx';
import { Button, Panel } from '../../shared/ui.tsx';
import { problemReport, type UaHints } from './reportLogic.ts';

type UaData = { getHighEntropyValues?: (keys: string[]) => Promise<UaHints> };

/**
 * "Report a problem": hands a report of the app version and the device to the share sheet (or the clipboard), so the
 * player can send it to whoever helps them. The app itself sends nothing.
 */
export function ReportProblem() {
  const { status } = useConnection();
  const { view } = useInstall();
  const [manual, setManual] = useState<string | null>(null);
  const [hints, setHints] = useState<UaHints>({});
  // Asked for now, not on the tap: anything awaited before navigator.share loses Safari's tap permission.
  useEffect(() => {
    const data = (navigator as Navigator & { userAgentData?: UaData }).userAgentData;
    data?.getHighEntropyValues?.(['platformVersion', 'model']).then(
      (v) => setHints({ platformVersion: v.platformVersion, model: v.model }),
      () => {},
    );
  }, []);

  const report = async () => {
    const text = problemReport({
      build: import.meta.env.VITE_KF_BUILD ?? 'dev',
      at: new Date(),
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      hints,
      installed: view === 'installed',
      screen: { width: window.screen.width, height: window.screen.height },
      online: navigator.onLine,
      server: status,
    });
    setManual(null);
    // Nothing is awaited before the share sheet: Safari only opens it straight from the tap.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Knightfall problem report', text });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Report copied', body: 'Paste it in a message and add what happened.', icon: 'check', tone: 'good' });
    } catch {
      setManual(text);
    }
  };

  return (
    <Panel className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold">Report a problem</h2>
          <p className="text-sm text-ink-400">Makes a note of your app version and phone to send to whoever helps you. Add what happened.</p>
        </div>
        <Button className="shrink-0" onClick={() => void report()}>
          Report
        </Button>
      </div>
      {manual && (
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink-300">Copy this and send it</span>
          <textarea
            readOnly
            value={manual}
            rows={8}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-xl border border-ink-700 bg-ink-900 p-3 font-mono text-xs text-ink-100 outline-none focus:border-ember-500"
          />
        </label>
      )}
    </Panel>
  );
}
