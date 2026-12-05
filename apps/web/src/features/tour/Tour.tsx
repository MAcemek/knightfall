import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motionOff } from '../../shared/settings.ts';
import { Button } from '../../shared/ui.tsx';
import { placeCard, tourSteps, type Rect, type TourLayout } from './tourLogic.ts';
import { endTour } from './tourStore.ts';

const PAD = 6;
const CARD_WIDTH = 340;

/** Both navigation bars are in the page and CSS hides one, so take the first match that is actually shown. */
function findTarget(id: string): Rect | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)) {
    if (el.getClientRects().length === 0) continue;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  return null;
}

function currentLayout(): TourLayout {
  return window.matchMedia('(min-width: 1024px)').matches ? 'desktop' : 'phone';
}

/** The first-visit tour: a dimmed screen, a spotlight on one navigation item and a card that says what it is. */
export function Tour() {
  const navigate = useNavigate();
  const [layout, setLayout] = useState<TourLayout>(currentLayout);
  const steps = tourSteps(layout);
  const [stepId, setStepId] = useState('welcome');
  const found = steps.findIndex((s) => s.id === stepId);
  const index = found < 0 ? 0 : found;
  const step = steps[index];
  const last = index === steps.length - 1;
  const [rect, setRect] = useState<Rect | null>(null);
  const [size, setSize] = useState({ width: CARD_WIDTH, height: 200 });
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const cardRef = useRef<HTMLDivElement>(null);

  // What had focus before the tour gets it back when the tour closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setLayout(mq.matches ? 'desktop' : 'phone');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // Measure the target again on a step change, resize, scroll or rotation.
  useLayoutEffect(() => {
    const measure = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      setRect(step.target ? findTarget(step.target) : null);
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('orientationchange', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('orientationchange', measure);
    };
  }, [step.target, layout]);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    setSize((s) => (s.width === w && s.height === h ? s : { width: w, height: h }));
  });

  useEffect(() => {
    cardRef.current?.querySelector<HTMLElement>('[data-primary]')?.focus();
  }, [step.id]);

  const go = (d: number) => setStepId(steps[Math.min(steps.length - 1, Math.max(0, index + d))].id);
  const skip = () => endTour(last ? 'done' : 'skipped');
  const latest = useRef({ go, skip });
  latest.current = { go, skip };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        latest.current.skip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        latest.current.go(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        latest.current.go(-1);
      } else if (e.key === 'Tab') {
        const items = [...(cardRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
        if (!items.length) return;
        const first = items[0];
        const lastItem = items[items.length - 1];
        const inside = cardRef.current?.contains(document.activeElement) ?? false;
        if (e.shiftKey && (!inside || document.activeElement === first)) {
          e.preventDefault();
          lastItem.focus();
        } else if (!e.shiftKey && (!inside || document.activeElement === lastItem)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const pos = placeCard({ target: rect, card: size, viewport });
  const animate = !motionOff();
  const total = steps.length - 2;

  const finishAndSolve = () => {
    endTour('done');
    navigate('/puzzles');
  };

  return createPortal(
    <div className={`fixed inset-0 z-[110] ${rect ? '' : 'bg-ink-950/75'}`} onClick={(e) => e.stopPropagation()}>
      {rect && (
        <div
          aria-hidden
          className={`pointer-events-none fixed rounded-xl outline-2 outline-ember-400 ${animate ? 'transition-[top,left,width,height] duration-[250ms] ease-out' : ''}`}
          style={{
            left: rect.left - PAD,
            top: rect.top - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: '0 0 0 9999px rgb(5 8 14 / 0.72)',
          }}
        />
      )}
      <div
        ref={cardRef}
        key={step.id}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kf-tour-title"
        className="fixed animate-dialog-in rounded-2xl border border-ink-700 bg-ink-900 p-5 shadow-2xl"
        style={{ left: pos.left, top: pos.top, width: `min(${CARD_WIDTH}px, 100vw - 32px)` }}
      >
        <h2 id="kf-tour-title" className="text-lg font-extrabold">
          {step.title}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-300">{step.body}</p>
        {index > 0 && !last && (
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-ink-400">
            Step {index} of {total}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {index === 0 ? (
            <>
              <Button data-primary variant="primary" onClick={() => go(1)}>
                Show me around
              </Button>
              <Button onClick={() => endTour('skipped')}>Not now</Button>
            </>
          ) : last ? (
            <>
              <Button data-primary variant="primary" onClick={finishAndSolve}>
                Solve a puzzle
              </Button>
              <Button onClick={() => endTour('done')}>Finish</Button>
            </>
          ) : (
            <>
              <Button onClick={() => go(-1)}>Back</Button>
              <Button data-primary variant="primary" onClick={() => go(1)}>
                Next
              </Button>
              <Button variant="ghost" size="sm" className="ml-auto" onClick={() => endTour('skipped')}>
                Skip tour
              </Button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default Tour;
