import { toast } from '../../shared/toast.tsx';
import { encodeResult, NAME_MAX, resultPath, type Assignment } from './assignLogic.ts';
import { saveAssignment, setPlayerName } from './store.ts';

/**
 * Make this person's result link (`memberId` from getMemberId, read beforehand) and hand it over: the share sheet when the device has one, else the clipboard.
 * Stores `sentAt` and remembers the name. Resolves to 'cancelled' when the share sheet was closed, and to the link
 * itself when neither the share sheet nor the clipboard worked (some in-app browsers block both), to show for copying.
 */
export async function sendResult(a: Assignment, rawName: string, memberId: string): Promise<'sent' | 'cancelled' | { link: string }> {
  const name = rawName.trim().slice(0, NAME_MAX);
  if (!name) return 'cancelled';
  const results = a.puzzles.map((_, i) => a.progress?.[i] ?? null);
  // Nothing is awaited before the share sheet opens: Safari only opens it straight from the tap.
  const payload = encodeResult({ assignmentId: a.id, memberId, name, results, at: Date.now() });
  const url = `${window.location.origin}${resultPath(payload)}`;
  const text = `${name}'s result for "${a.title}"`;
  let sent = false;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: a.title, text, url });
      sent = true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  if (!sent) {
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: 'Result link copied', body: a.by ? `Send it to ${a.by}.` : 'Send it to the person who made the assignment.', icon: 'share', tone: 'good' });
      sent = true;
    } catch {
      // Not sent yet: the page shows the link to copy by hand.
    }
  }
  await saveAssignment({ ...a, sentAt: Date.now() });
  // The backup accepts a saved name of 2 to 20 characters.
  if (name.length >= 2) await setPlayerName(name.slice(0, 20));
  return sent ? 'sent' : { link: url };
}
