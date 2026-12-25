import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import type { Glicko } from '@knightfall/core';
import { defaults, getKV, KEYS } from '../../shared/db.ts';
import { themedPuzzleNear } from '../../shared/puzzleSource.ts';
import { themeLabel } from '../../shared/themes.ts';
import { Button, EmptyState, Icons, Pill } from '../../shared/ui.tsx';
import { allSeen, DIFFICULTIES, parseDifficulty, parseThemeParam, trainTargetRating } from './trainLogic.ts';
import { recordTheme } from './recordTheme.ts';
import { SessionGuide } from './SessionGuide.tsx';
import { TrainSession, type TrainSource } from './TrainSession.tsx';

/** /train/theme/:keys — unrated puzzles that match any of the chosen themes, near the player's level. */
export function ThemeTrainer() {
  const { keys } = useParams();
  const [params] = useSearchParams();
  const themes = useMemo(() => parseThemeParam(keys), [keys]);
  const difficulty = parseDifficulty(params.get('d'));
  const seen = useRef(new Set<string>());
  /** Set when every puzzle of the chosen themes has come up in this session. */
  const [exhausted, setExhausted] = useState(false);
  /** "Start again" remounts the session, which holds its own finished state. */
  const [round, setRound] = useState(0);

  const source = useMemo<TrainSource>(
    () => ({
      next: async () => {
        const rating = (await getKV<Glicko>(KEYS.puzzleRating, defaults.puzzleRating)).rating;
        const p = await themedPuzzleNear(trainTargetRating(rating, difficulty), themes, seen.current);
        if (allSeen(p, seen.current)) {
          setExhausted(true);
          return null;
        }
        if (p) seen.current.add(p.id);
        return p;
      },
      record: recordTheme,
    }),
    [themes, difficulty],
  );

  if (!themes.length) return <Navigate to="/train" replace />;

  return (
    <TrainSession
      key={round}
      title="Theme training"
      subtitle="Unrated · puzzles near your level"
      icon={Icons.target('h-6 w-6')}
      badges={
        <div className="mb-4 flex flex-wrap gap-1.5">
          {themes.map((t) => (
            <Pill key={t} className="bg-ember-500/15 text-ember-400">
              {themeLabel(t)}
            </Pill>
          ))}
          <Pill>{DIFFICULTIES.find((d) => d.id === difficulty)?.label}</Pill>
          {themes.length === 1 && <SessionGuide key={themes[0]} theme={themes[0]} />}
        </div>
      }
      source={source}
      finished={
        exhausted ? (
          <EmptyState
            icon={Icons.target('h-6 w-6')}
            title="You have done all of them"
            action={
              <Button
                variant="primary"
                onClick={() => {
                  seen.current.clear();
                  setExhausted(false);
                  setRound((n) => n + 1);
                }}
              >
                Start again
              </Button>
            }
          >
            Every puzzle here has come up in this session.
          </EmptyState>
        ) : (
          <EmptyState
            icon={Icons.target('h-6 w-6')}
            title="No puzzles for this theme"
            action={
              <Link to="/train" className="font-bold text-ember-400">
                Pick another theme
              </Link>
            }
          >
            The bundled puzzle set has nothing for this combination.
          </EmptyState>
        )
      }
    />
  );
}
