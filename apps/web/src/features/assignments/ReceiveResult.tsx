import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from '../../shared/toast.tsx';
import { Button, EmptyState, Icons } from '../../shared/ui.tsx';
import { addResult, decodeResult } from './assignLogic.ts';
import { getAssignment, saveAssignment } from './store.ts';

// On an iPhone the app on the home screen keeps its own storage, apart from Safari, and links from chats open in Safari.
const NOT_HERE =
  'This result is for an assignment made somewhere else. If you made it in the Knightfall app on your home screen, copy this link, open the app and paste it under Train, Club assignments.';

/** /train/assignments/result#payload: a member's result link, opened on the leader's device. */
export function ReceiveResult() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const handled = useRef('');

  useEffect(() => {
    if (handled.current === hash) return;
    handled.current = hash;
    void (async () => {
      const d = decodeResult(hash);
      if (!d.ok) return setError(d.error);
      const a = await getAssignment(d.r.assignmentId);
      if (!a || a.role !== 'owner') return setError(NOT_HERE);
      const { a: next, status } = addResult(a, d.r, Date.now());
      if (status !== 'added' && status !== 'updated') return setError('This result does not match the assignment, so it was not added.');
      await saveAssignment(next);
      toast({ title: status === 'added' ? `Added ${d.r.name}'s result` : `Updated ${d.r.name}'s result`, icon: 'check', tone: 'good' });
      navigate(`/train/assignments/${a.id}`, { replace: true });
    })();
  }, [hash, navigate]);

  if (!error) return <div className="mx-auto max-w-2xl text-ink-400">Adding the result…</div>;
  return (
    <div className="mx-auto max-w-2xl">
      <EmptyState
        icon={Icons.x('h-6 w-6')}
        title="Could not add this result"
        action={
          <Link to="/train/assignments" className="font-bold text-ember-400">
            Club assignments
          </Link>
        }
      >
        {error}
        {error === NOT_HERE && <CopyThisLink />}
      </EmptyState>
    </div>
  );
}

function CopyThisLink() {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast({ title: 'Link copied', body: 'Paste it in Club assignments in the app.', icon: 'check', tone: 'good' });
    } catch {
      toast({ title: 'Could not copy the link', body: 'Copy it from the address bar instead.', icon: 'x', tone: 'ember' });
    }
  };
  return (
    <div className="mt-3">
      <Button variant="secondary" onClick={() => void copy()}>
        {Icons.share('h-4 w-4')} Copy this link
      </Button>
    </div>
  );
}
