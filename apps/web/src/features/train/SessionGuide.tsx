import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Panel } from '../../shared/ui.tsx';
import { markGuideRead, readGuides } from './guideRead.ts';
import { GuideText } from './GuideText.tsx';
import { THEME_GUIDES } from './themeGuides.ts';

/**
 * The guide in a single-theme session: a button in the badges row and a card above the board, open the first time
 * until it is closed. In the page flow, so it never covers the board.
 */
export function SessionGuide({ theme }: { theme: string }) {
  const [open, setOpen] = useState(false);
  const guide = THEME_GUIDES[theme];

  useEffect(() => {
    let alive = true;
    void readGuides().then((read) => {
      if (alive && !read.includes(theme)) setOpen(true);
    });
    return () => {
      alive = false;
    };
  }, [theme]);

  if (!guide) return null;
  const close = () => {
    setOpen(false);
    void markGuideRead(theme);
  };

  return (
    <>
      <Button size="sm" variant="ghost" className="-my-2.5" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
        {open ? 'Hide tips' : 'How to spot it'}
      </Button>
      {open && (
        <Panel className="order-last w-full space-y-3">
          <GuideText guide={guide} />
          <div className="flex items-center justify-between gap-3">
            <Link to={`/train/themes/guide/${theme}`} className="inline-flex min-h-11 items-center text-sm font-bold text-ember-400">
              See an example
            </Link>
            <Button size="sm" variant="primary" onClick={close}>
              Got it
            </Button>
          </div>
        </Panel>
      )}
    </>
  );
}
