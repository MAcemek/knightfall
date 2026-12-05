import { useState } from 'react';
import { isGeneratedName, setPlayerName, useProfile } from '../../shared/profile.ts';
import { Button, Icons, Panel } from '../../shared/ui.tsx';

/**
 * "Playing as …" with a Change button, so players can set the name friends and the club room see without going to
 * Settings. A player who still has the random starting name is asked to set one.
 */
export function NameCard() {
  const profile = useProfile();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState(false);
  if (!profile) return null;
  const generated = isGeneratedName(profile.name);

  const save = async () => {
    const saved = await setPlayerName(draft);
    if (!saved) return setError(true);
    setEditing(false);
  };

  if (editing) {
    return (
      <Panel>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label htmlFor="battle-name" className="mb-1 block text-sm font-semibold text-ink-300">
            Your name
          </label>
          <div className="flex gap-2">
            <input
              id="battle-name"
              autoFocus
              value={draft}
              maxLength={20}
              autoComplete="nickname"
              enterKeyHint="done"
              aria-invalid={error}
              aria-describedby="battle-name-hint"
              onChange={(e) => {
                setDraft(e.target.value);
                setError(false);
              }}
              className="h-11 min-w-0 flex-1 rounded-xl border border-ink-700 bg-ink-900 px-3 font-semibold text-ink-100 outline-none focus:border-ember-400"
            />
            <Button type="submit" variant="primary">
              Save
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
          <p id="battle-name-hint" className={`mt-1.5 text-xs ${error ? 'text-bad-400' : 'text-ink-400'}`} role={error ? 'alert' : undefined}>
            {error ? 'Use 2 to 20 characters.' : 'Friends and your club room see this name.'}
          </p>
        </form>
      </Panel>
    );
  }

  return (
    <Panel className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-ink-400">Playing as</div>
        <div className="truncate font-bold text-ink-100" data-testid="battle-name">
          {profile.name}
        </div>
        {generated && <div className="text-xs font-semibold text-ember-400">Set your real name so your club knows it's you.</div>}
      </div>
      <Button
        size="sm"
        className="shrink-0 whitespace-nowrap"
        variant={generated ? 'primary' : 'secondary'}
        onClick={() => {
          setDraft(generated ? '' : profile.name);
          setError(false);
          setEditing(true);
        }}
      >
        {Icons.pencil('h-4 w-4')} {generated ? 'Set name' : 'Change'}
      </Button>
    </Panel>
  );
}
