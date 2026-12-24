import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Icons, PageHeader, Panel } from '../../shared/ui.tsx';
import { Choice } from '../ui/Choice.tsx';
import { VariantPicker } from '../ui/VariantPicker.tsx';
import { variantParam } from '../game/trapDoorLogic.ts';
import { VARIANTS } from '../rules/index.ts';
import type { VariantKey } from '../rules/index.ts';
import { AI_LEVELS_LIST, ANTICHESS_NOTE, TRAP_DOOR_ENGINE_NOTE, engineName, isAiVariant, levelHint, type AiColorChoice } from './aiLogic.ts';
import type { AiGameApi } from './useAiGame.ts';

const LEVEL_CHOICES = AI_LEVELS_LIST.map((n) => ({ id: String(n), label: `Level ${n}` }));

const SIDES: readonly { id: AiColorChoice; label: string }[] = [
  { id: 'w', label: 'White' },
  { id: 'b', label: 'Black' },
  { id: 'random', label: 'Random' },
];

const Heading = ({ children }: { children: string }) => <span className="text-sm font-semibold text-ink-300">{children}</span>;

/** Pick the strength, the side and the variant, or continue the saved game. */
export function AiSetup({ api }: { api: AiGameApi }) {
  const saved = api.saved;
  const [level, setLevel] = useState(api.prefs.level);
  const [color, setColor] = useState<AiColorChoice>(api.prefs.color);
  const [params] = useSearchParams();
  const asked = variantParam(params.get('variant'));
  const [variant, setVariant] = useState<VariantKey>(isAiVariant(asked) ? asked : api.prefs.variant);

  const start = () => {
    if (saved && !window.confirm('Starting a new game replaces the game you have saved. Start anyway?')) return;
    api.start({ variant, level, color });
  };

  const savedVariant = saved ? (VARIANTS.find((v) => v.key === saved.variant)?.name ?? saved.variant) : '';

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Computer"
        subtitle="Stockfish, levels 1 to 8"
        icon={Icons.pawn('h-6 w-6')}
        right={
          <Link to="/legacy" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-400 transition hover:text-ink-100">
            ← Play offline
          </Link>
        }
      />

      {saved && (
        <Panel className="mb-4 animate-rise">
          <h2 className="text-lg font-extrabold">Continue your game</h2>
          <p className="mt-0.5 text-sm text-ink-400">
            {savedVariant}, {engineName(saved.level, saved.variant)}, you play {saved.you === 'w' ? 'White' : 'Black'}. {saved.moves.length}{' '}
            {saved.moves.length === 1 ? 'move' : 'moves'} played.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" onClick={api.continueSaved}>
              Continue
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                if (window.confirm('Discard the saved game? It will not be stored.')) api.discardSaved();
              }}
            >
              Discard
            </Button>
          </div>
        </Panel>
      )}

      <Panel className="animate-rise space-y-4">
        <div>
          <Heading>Opponent</Heading>
          <div className="mt-2">
            <Choice label="Opponent" cols="grid-cols-4" options={LEVEL_CHOICES} value={String(level)} onChange={(v) => setLevel(Number(v))} />
          </div>
          <p className="mt-1 text-xs text-ink-400">
            {engineName(level, variant)}: {levelHint(level).toLowerCase()} strength.
          </p>
        </div>

        <div>
          <Heading>Side</Heading>
          <div className="mt-2">
            <Choice label="Side" cols="grid-cols-3" options={SIDES} value={color} onChange={setColor} />
          </div>
        </div>

        <div>
          <Heading>Variant</Heading>
          <div className="mt-2">
            <VariantPicker
              value={variant}
              onChange={(v) => {
                if (isAiVariant(v)) setVariant(v);
              }}
              disabled={{ antichess: ANTICHESS_NOTE }}
            />
          </div>
          {variant === 'trapDoor' && <p className="mt-2 text-xs font-semibold text-ink-300">{TRAP_DOOR_ENGINE_NOTE}</p>}
        </div>

        <Button variant="primary" size="lg" className="w-full" onClick={start}>
          Start
        </Button>
      </Panel>
    </div>
  );
}
