import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { dismissInstallPrompt, loadInstallMemory, useInstall } from '../../shared/pwa/install.ts';
import { iosInstallSteps, shouldShowInstallPrompt } from '../../shared/pwa/installLogic.ts';
import { Button } from '../../shared/ui.tsx';
import { useTourOpen } from '../tour/tourStore.ts';

const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
    {d}
  </svg>
);
/** The iOS Share button: a square, open at the top, with an arrow leaving it. */
const shareIcon = svg(
  <>
    <path d="M8 10H6a2 2 0 00-2 2v7a2 2 0 002 2h12a2 2 0 002-2v-7a2 2 0 00-2-2h-2" />
    <path d="M12 15V3M8.5 6.5L12 3l3.5 3.5" />
  </>,
);
/** The "Add to Home Screen" icon: a square with a plus. */
const addIcon = svg(
  <>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="M12 8.5v7M8.5 12h7" />
  </>,
);

/**
 * "Add Knightfall to your home screen": a bottom sheet on phones, a centred card on desktop. It shows on Home from the
 * player's second visit on, not during the tour, and backs off after "Not now" (see shouldShowInstallPrompt).
 */
export function InstallCard() {
  const { view, browser, install } = useInstall();
  const tourOpen = useTourOpen();
  const [memory, setMemory] = useState(loadInstallMemory);
  const [now] = useState(Date.now);
  const show = !tourOpen && shouldShowInstallPrompt({ view, opens: memory.opens, lastDismissedAt: memory.lastDismissedAt, dismissals: memory.dismissals, now });

  const dismiss = () => setMemory(dismissInstallPrompt());
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!show) return;
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLElement>('[data-primary]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        const items = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        const inside = dialogRef.current?.contains(document.activeElement) ?? false;
        if (e.shiftKey && (!inside || document.activeElement === first)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      dismissRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      back?.focus();
    };
  }, [show]);

  if (!show) return null;
  const steps = view === 'ios-hint' && browser ? iosInstallSteps(browser) : null;

  return createPortal(
    <div className="fixed inset-0 z-[85] flex animate-fade-in items-end justify-center bg-ink-950/75 backdrop-blur-sm lg:items-center lg:p-4" onClick={dismiss}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-title"
        className="w-full max-w-md animate-dialog-in rounded-t-3xl border-t border-ink-700 bg-ink-850 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 shadow-2xl lg:rounded-3xl lg:border"
        onClick={(e) => e.stopPropagation()}
      >
        <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink-600 lg:hidden" />
        <div className="mb-3 flex items-center gap-3">
          <img src="/pieces/wN.svg" alt="" className="h-11 w-11 -scale-x-100 rounded-xl bg-ink-800 p-1.5" />
          <div className="min-w-0">
            <h2 id="install-title" className="text-lg font-extrabold leading-tight">
              Add Knightfall to your home screen
            </h2>
            <p className="text-sm text-ink-400">It opens like an app, and puzzles work offline.</p>
          </div>
        </div>
        {steps && (
          <ol className="mb-4 space-y-2">
            {steps.map((text, i) => (
              <li key={i} className="flex items-start gap-3 rounded-xl bg-ink-900/60 p-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink-800 text-ember-400">{i === 0 ? shareIcon : addIcon}</span>
                <span className="min-w-0 text-sm text-ink-200">
                  <span className="mr-1.5 font-mono font-bold text-ember-400">{i + 1}.</span>
                  {text}
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          {steps ? (
            <Button data-primary variant="primary" className="w-full sm:w-auto" onClick={dismiss}>
              Got it
            </Button>
          ) : (
            <>
              <Button data-primary variant="primary" className="w-full sm:w-auto" onClick={() => void install()}>
                Install
              </Button>
              <Button variant="ghost" className="w-full sm:w-auto" onClick={dismiss}>
                Not now
              </Button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
