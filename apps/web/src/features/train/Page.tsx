import { lazy } from 'react';
import { Navigate, Route, Routes, useParams, useSearchParams } from 'react-router-dom';
import { GamesTrainer } from './GamesTrainer.tsx';
import { MistakesPage } from './MistakesPage.tsx';
import { ReviewTrainer } from './ReviewTrainer.tsx';
import { ThemeGuidePage } from './ThemeGuidePage.tsx';
import { ThemeTrainer } from './ThemeTrainer.tsx';
import { TrainHub } from './TrainHub.tsx';
import { WeakTrainer } from './WeakTrainer.tsx';

// No Suspense of their own: they suspend to the app-wide boundary, which keeps the Train hub on screen while
// the code loads and then plays the page entrance on the trainer itself.
const OpeningsPage = lazy(() => import('../openings/Page.tsx'));
const EndgamesPage = lazy(() => import('../endgames/Page.tsx'));
const WoodpeckerPage = lazy(() => import('../woodpecker/Page.tsx'));
const BlunderCheckPage = lazy(() => import('../blundercheck/Page.tsx'));
const VisionPage = lazy(() => import('../vision/Page.tsx'));
const AssignmentsPage = lazy(() => import('../assignments/Page.tsx'));

/**
 * Train (all unrated).
 *   /train                 hub: My mistakes panel, modes, theme picker
 *   /train/mistakes        My mistakes: tabs Due, From my games, Weak themes (?tab=due|games|weak)
 *   /train/theme/:keys     theme session ("fork+pin", ?d=easiest|easier|normal|harder|hardest)
 *   /train/themes/guide/:theme  what a theme is, with an example
 *   /train/weak            session on your weakest themes (started from My mistakes)
 *   /train/review          session: spaced-repetition review of missed puzzles
 *   /train/games           redirects to /train/mistakes?tab=games
 *   /train/games/play      session on puzzles from your analysed games (?m=due|all)
 *   /train/woodpecker/*    one fixed puzzle set, repeated faster every cycle
 *   /train/blunder-check/* is this move safe? (checks, captures, threats)
 *   /train/openings/*      opening trainer
 *   /train/endgames/*      endgame drills (tablebase)
 *   /train/vision/*        board vision drills (find / name the square, knight routes)
 *   /train/assignments/*   club assignments: puzzle sets shared as links, results sent back as links
 */
export default function TrainPage() {
  return (
    <Routes>
      <Route index element={<TrainHub />} />
      <Route path="theme/:keys" element={<ThemeTrainerRoute />} />
      <Route path="themes/guide/:theme" element={<ThemeGuidePage />} />
      <Route path="weak" element={<WeakTrainer />} />
      <Route path="review" element={<ReviewTrainer />} />
      <Route path="mistakes" element={<MistakesPage />} />
      <Route path="games" element={<Navigate to="/train/mistakes?tab=games" replace />} />
      <Route path="games/play" element={<GamesTrainerRoute />} />
      <Route path="woodpecker/*" element={<WoodpeckerPage />} />
      <Route path="blunder-check/*" element={<BlunderCheckPage />} />
      <Route path="openings/*" element={<OpeningsPage />} />
      <Route path="endgames/*" element={<EndgamesPage />} />
      <Route path="vision/*" element={<VisionPage />} />
      <Route path="assignments/*" element={<AssignmentsPage />} />
      <Route path="*" element={<Navigate to="/train" replace />} />
    </Routes>
  );
}

/** Keyed so that choosing other themes/difficulty starts a fresh session. */
function ThemeTrainerRoute() {
  const { keys } = useParams();
  const [params] = useSearchParams();
  return <ThemeTrainer key={`${keys}?${params.get('d') ?? ''}`} />;
}

/** Keyed so that switching between due and all starts a fresh queue. */
function GamesTrainerRoute() {
  const [params] = useSearchParams();
  return <GamesTrainer key={params.get('m') ?? ''} />;
}
