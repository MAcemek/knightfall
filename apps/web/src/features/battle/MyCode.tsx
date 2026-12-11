import { useState } from 'react';
import { formatCode } from '@knightfall/core';
import { Button, Icons } from '../../shared/ui.tsx';
import { useConnection } from '../../shared/battle/connection.ts';
import { MOVED_TEXT } from '../../shared/battle/challengeLogic.ts';

/**
 * The player's own friend code with Copy and Share. `compact` is the one-line variant for Home's Battle card;
 * the full variant is the big block in the Battle page's "Play a friend" card.
 */
export function MyCode({ compact = false, testId = 'my-code' }: { compact?: boolean; testId?: string }) {
  const connection = useConnection();
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const code = connection.code;
  const link = code ? `${location.origin}/battle?challenge=${code}` : '';

  const flash = (kind: 'code' | 'link') => {
    setCopied(kind);
    setTimeout(() => setCopied(null), 1600);
  };
  const copy = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      flash(kind);
    } catch {
      /* clipboard blocked: nothing to confirm */
    }
  };
  const share = async () => {
    if (!code) return;
    if (!navigator.share) return void copy(link, 'link');
    try {
      await navigator.share({ title: 'Knightfall Puzzle Battle', text: `Challenge me to a Puzzle Battle on Knightfall! My code: ${formatCode(code)}`, url: link });
    } catch (e) {
      if ((e as DOMException)?.name !== 'AbortError') void copy(link, 'link');
    }
  };

  const codeText = code
    ? formatCode(code)
    : connection.status === 'outdated'
      ? 'Not available yet'
      : connection.status === 'offline'
        ? 'Server offline'
        : 'Connecting…';

  const buttons = (
    <>
      <Button size="sm" variant="secondary" className={compact ? 'min-h-11' : undefined} disabled={!code} onClick={() => code && void copy(formatCode(code), 'code')}>
        {copied === 'code' ? Icons.check('h-4 w-4') : null} {copied === 'code' ? 'Copied' : 'Copy'}
      </Button>
      <Button size="sm" variant="secondary" className={compact ? 'min-h-11' : undefined} disabled={!code} onClick={() => void share()}>
        {copied === 'link' ? Icons.check('h-4 w-4') : Icons.share('h-4 w-4')} {copied === 'link' ? 'Link copied' : 'Share'}
      </Button>
    </>
  );
  const notes = (
    <>
      {connection.status === 'outdated' && <p className="mt-2 text-xs text-ink-400">Battle server is updating, try again in a minute.</p>}
      {connection.moved && (
        <p className="mt-2 text-xs font-semibold text-ember-400" role="status" data-testid={compact ? `${testId}-moved` : 'moved-note'}>
          {MOVED_TEXT}
        </p>
      )}
    </>
  );

  if (compact) {
    return (
      <div className="rounded-xl bg-ink-800/60 px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1 basis-32">
            <div className="text-xs font-semibold text-ink-400">Your code</div>
            <div className={`font-mono font-black ${code ? 'text-xl tracking-widest text-ink-100' : 'text-sm text-ink-400'}`} aria-live="polite" data-testid={testId}>
              {codeText}
            </div>
          </div>
          <div className="flex gap-2">{buttons}</div>
        </div>
        {notes}
      </div>
    );
  }

  return (
    <div>
      <div className="text-xs font-semibold text-ink-400">Your code</div>
      <div className={`mt-1 font-mono font-black ${code ? 'text-3xl tracking-widest text-ink-100' : 'text-lg text-ink-400'}`} aria-live="polite" data-testid={testId}>
        {codeText}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">{buttons}</div>
      {notes}
    </div>
  );
}
