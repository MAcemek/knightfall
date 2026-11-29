import { toast } from '../../shared/toast.tsx';
import { encodeResult, NAME_MAX, resultPath, type Assignment } from './assignLogic.ts';
import { getMemberId, saveAssignment, setPlayerName } from './store.ts';

/**
 * Make this person's result link and hand it over: the share sheet when the device has one, else the clipboard.
 * Stores `sentAt` and remembers the name. Resolves to false when nothing was sent (cancelled or failed).
 */
export async function sendResult(a: Assignment, rawName: string): Promise<boolean> {
  const name = rawName.trim().slice(0, NAME_MAX);
  if (!name) return false;
  const results = a.puzzles.map((_, i) => a.progress?.[i] ?? null);
  const payload = encodeResult({ assignmentId: a.id, memberId: await getMemberId(), name, results, at: Date.now() });
  const url = `${window.location.origin}${resultPath(payload)}`;
  const text = `${name}'s result for "${a.title}"`;
  let sent = false;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: a.title, text, url });
      sent = true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  if (!sent) {
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: 'Result link copied', body: a.by ? `Send it to ${a.by}.` : 'Send it to the person who made the assignment.', icon: 'share', tone: 'good' });
      sent = true;
    } catch {
      toast({ title: 'Could not copy the link', body: 'Please try again.', icon: 'x', tone: 'ember' });
      return false;
    }
  }
  await saveAssignment({ ...a, sentAt: Date.now() });
  // The backup accepts a saved name of 2 to 20 characters.
  if (name.length >= 2) await setPlayerName(name.slice(0, 20));
  return true;
}
