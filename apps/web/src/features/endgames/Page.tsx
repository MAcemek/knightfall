import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { DrillView } from './components/DrillView.tsx';
import { EndgameList } from './components/EndgameList.tsx';
import { SectionView } from './components/SectionView.tsx';
import { TopicView } from './components/TopicView.tsx';
import { findEndgame, SECTIONS, TOPICS } from './positions.ts';

/**
 * Endgame drills (unrated), mounted at /train/endgames/*.
 *   /train/endgames                    the six sections
 *   /train/endgames/s/:section         its topics
 *   /train/endgames/t/:topic           coach introduction and positions
 *   /train/endgames/:id                one drill against the Lichess tablebase
 */
export default function EndgamesPage() {
  return (
    <Routes>
      <Route index element={<EndgameList />} />
      <Route path="s/:section" element={<SectionRoute />} />
      <Route path="t/:topic" element={<TopicRoute />} />
      <Route path=":id" element={<DrillRoute />} />
      <Route path="*" element={<Back />} />
    </Routes>
  );
}

const Back = () => <Navigate to="/train/endgames" replace />;

function SectionRoute() {
  const { section } = useParams();
  const found = SECTIONS.find((s) => s.id === section);
  return found ? <SectionView section={found} /> : <Back />;
}

function TopicRoute() {
  const { topic } = useParams();
  const found = TOPICS.find((t) => t.id === topic);
  return found ? <TopicView topic={found} /> : <Back />;
}

function DrillRoute() {
  const { id } = useParams();
  const position = findEndgame(id);
  return position ? <DrillView key={position.id} position={position} /> : <Back />;
}
