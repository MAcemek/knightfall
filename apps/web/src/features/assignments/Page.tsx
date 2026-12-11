import { Navigate, Route, Routes } from 'react-router-dom';
import { AssignmentBuilder } from './AssignmentBuilder.tsx';
import { AssignmentPlay } from './AssignmentPlay.tsx';
import { AssignmentResults } from './AssignmentResults.tsx';
import { CoachView } from './CoachView.tsx';
import { AssignmentsHub } from './AssignmentsHub.tsx';
import { OpenAssignment } from './OpenAssignment.tsx';
import { ReceiveResult } from './ReceiveResult.tsx';

/**
 * Club assignments (all unrated, no server: the data travels in the URL hash).
 *   /train/assignments             your lists
 *   /train/assignments/new         build one
 *   /train/assignments/open#...    open a link someone sent you
 *   /train/assignments/result#...  add a member's result link (leader's device)
 *   /train/assignments/coach       all your assignments side by side
 *   /train/assignments/:id         results of one you made
 *   /train/assignments/:id/play    solve one
 */
export default function AssignmentsPage() {
  return (
    <Routes>
      <Route index element={<AssignmentsHub />} />
      <Route path="new" element={<AssignmentBuilder />} />
      <Route path="open" element={<OpenAssignment />} />
      <Route path="result" element={<ReceiveResult />} />
      <Route path="coach" element={<CoachView />} />
      <Route path=":id" element={<AssignmentResults />} />
      <Route path=":id/play" element={<AssignmentPlay />} />
      <Route path="*" element={<Navigate to="/train/assignments" replace />} />
    </Routes>
  );
}
