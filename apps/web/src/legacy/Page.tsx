import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { LegacyHome } from './LegacyHome.tsx';

const AiPage = lazy(() => import('./ai/AiPage.tsx'));
const OtbPage = lazy(() => import('./otb/Page.tsx'));

/** Play offline, mounted at /legacy: the Computer and Over the board. */
export default function LegacyPage() {
  return (
    <Routes>
      <Route index element={<LegacyHome />} />
      <Route path="computer" element={<AiPage />} />
      <Route path="otb" element={<OtbPage />} />
      <Route path="*" element={<LegacyHome />} />
    </Routes>
  );
}
