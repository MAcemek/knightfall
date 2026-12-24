import { Navigate, Route, Routes } from 'react-router-dom';
import { LessonPlayer } from './LessonPlayer.tsx';
import { OpeningDrill } from './OpeningDrill.tsx';
import { OpeningsHome } from './OpeningsHome.tsx';

/**
 * Opening trainer, mounted at /train/openings/*.
 *   /train/openings                          lessons, chosen families, what is due
 *   /train/openings/learn/:id?stage=         one lesson: watch, learn, challenges, practise
 *   /train/openings/drill?f=Italian+Game&c=w drill one family as White (c=w) or Black (c=b)
 */
export default function OpeningsPage() {
  return (
    <Routes>
      <Route index element={<OpeningsHome />} />
      <Route path="drill" element={<OpeningDrill />} />
      <Route path="learn/:id" element={<LessonPlayer />} />
      <Route path="*" element={<Navigate to="/train/openings" replace />} />
    </Routes>
  );
}
