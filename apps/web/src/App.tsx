import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { FxLayer } from './shared/fx/index.ts';
import { Icons } from './shared/ui.tsx';
import { ErrorBoundary } from './shared/ErrorBoundary.tsx';
import { useProfile } from './shared/profile.ts';
import { ProgressWatcher, useReviewSummary } from './shared/progress/index.ts';
import { setSetting, useSettings } from './shared/settings.ts';
import { UpdateWatcher } from './shared/pwa/UpdateWatcher.tsx';
import { SyncWatcher } from './shared/sync/SyncWatcher.tsx';
import { ToastHost } from './shared/toast.tsx';
import { ChallengeInbox } from './shared/battle/ChallengeInbox.tsx';
import { startBattleNetwork } from './shared/battle/store.ts';
import { isPlayPath, phoneTabIndex, viewKey } from './shared/routeView.ts';
import { SideNavMarker } from './shared/SideNavMarker.tsx';
import { MoreSheet } from './features/home/MoreSheet.tsx';
import { useTourOpen } from './features/tour/tourStore.ts';

/**
 * Each mode lives in src/features/<mode>/ and default-exports its page from Page.tsx.
 * Routes below are the only place features are wired in.
 */
const Home = lazy(() => import('./features/home/Page.tsx'));
const Puzzles = lazy(() => import('./features/puzzles/Page.tsx'));
const Train = lazy(() => import('./features/train/Page.tsx'));
const Daily = lazy(() => import('./features/daily/Page.tsx'));
const Rush = lazy(() => import('./features/rush/Page.tsx'));
const Battle = lazy(() => import('./features/battle/Page.tsx'));
const Custom = lazy(() => import('./features/custom/Page.tsx'));
const Analysis = lazy(() => import('./features/analysis/Page.tsx'));
const AnalysisInsights = lazy(() => import('./features/analysis/insights/Page.tsx'));
const OpeningReport = lazy(() => import('./features/analysis/openings/Page.tsx'));
const Play = lazy(() => import('./features/play/Page.tsx'));
const Legacy = lazy(() => import('./legacy/Page.tsx'));
const Coach = lazy(() => import('./features/coach/Page.tsx'));
const Stats = lazy(() => import('./features/stats/Page.tsx'));
const Settings = lazy(() => import('./features/settings/Page.tsx'));
const Tour = lazy(() => import('./features/tour/Tour.tsx'));

/** The data-tour value of a navigation item (features/tour spotlights it). */
const tourId = (to: string) => (to === '/' ? 'home' : to.slice(1));

/** Main modes for the desktop sidebar. The phone bottom bar uses PHONE_TABS instead. */
const NAV = [
  { to: '/', label: 'Home', icon: Icons.home, end: true },
  { to: '/puzzles', label: 'Puzzles', icon: Icons.puzzle },
  { to: '/train', label: 'Train', icon: Icons.target },
  { to: '/play', label: 'Play', icon: Icons.pawn },
  { to: '/daily', label: 'Daily', icon: Icons.calendar },
  { to: '/rush', label: 'Rush', icon: Icons.bolt },
  { to: '/battle', label: 'Battle', icon: Icons.swords },
  { to: '/analysis', label: 'Review', icon: Icons.search },
];

/** Phone bottom bar: five columns. "More" is a button that opens a sheet with Play, Train and the other modes and pages. */
const PHONE_TABS = [
  { to: '/', label: 'Home', icon: Icons.home, end: true },
  { to: '/puzzles', label: 'Puzzles', icon: Icons.puzzle },
  { to: '/analysis', label: 'Review', icon: Icons.search },
  { to: '/battle', label: 'Battle', icon: Icons.swords },
];

/** Coach: second in the desktop sidebar, a labelled link in the phone top bar. */
const COACH: { to: string; label: string; icon: typeof Icons.bulb; end?: boolean } = { to: '/coach', label: 'Coach', icon: Icons.bulb };

/** Secondary pages: below the divider in the sidebar; on phones they are in the More sheet. */
const MORE = [
  { to: '/custom', label: 'Custom', icon: Icons.pencil },
  { to: '/stats', label: 'Stats', icon: Icons.chart },
  { to: '/settings', label: 'Settings', icon: Icons.sliders },
];

/**
 * Shown only while a page's code is still downloading on first load. It waits a moment so a fast load shows no
 * flash of "Loading…"; in-app navigation keeps the old page on screen until the new one is ready instead.
 */
function PageLoading() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShown(true), 250);
    return () => clearTimeout(t);
  }, []);
  return shown ? <div className="animate-fade-in p-10 text-center text-ink-400">Loading…</div> : null;
}

const sideLink = ({ isActive }: { isActive: boolean }) =>
  `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 font-semibold transition-colors ${isActive ? 'bg-ink-800 text-ember-400' : 'text-ink-300 hover:bg-ink-850 hover:text-ink-100'}`;

export function App() {
  const settings = useSettings();
  const profile = useProfile();
  const reviews = useReviewSummary();
  const due = reviews?.due ?? 0;
  // The page entrance replays when the view changes (/train → /train/woodpecker) but not when only a parameter
  // does (another Daily date), so a board in use never fades out. See routeView.ts.
  const { pathname } = useLocation();
  const view = viewKey(pathname);
  const activeTab = phoneTabIndex(pathname);
  const [moreOpen, setMoreOpen] = useState(false);
  const tourOpen = useTourOpen();
  const moreRef = useRef<HTMLButtonElement>(null);
  const toggleSound = () => setSetting('sound', !settings.sound);

  // The More sheet closes whenever the page changes (a row link, back, or a link from elsewhere).
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  // A new page starts at the top. Without this, opening a game from a scrolled lobby (Rush, a review,
  // a drill) on a phone keeps the old scroll offset and hides the clock or the top of the board.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  // One app-wide battle socket, opened shortly after load so friend invitations reach any page.
  useEffect(() => {
    const t = setTimeout(startBattleNetwork, 1200);
    return () => clearTimeout(t);
  }, []);

  // Saved reviews made with older rules are brought up to date in the background, well after the page has loaded.
  useEffect(() => {
    const t = setTimeout(() => void import('./shared/analysis/refresh.ts').then((m) => m.refreshOldAnalyses()).catch(() => undefined), 6000);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-ink-950 lg:flex-row">
      {/* Sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col overflow-y-auto border-r border-ink-800 bg-ink-900 px-3 py-5 lg:flex">
        <NavLink to="/" className="group mb-7 flex items-center gap-2.5 px-2">
          <img src="/pieces/wN.svg" alt="" className="h-9 w-9 -scale-x-100 drop-shadow-[0_0_10px_rgb(255_154_31/0.45)] transition-transform duration-300 group-hover:-rotate-12" />
          <span className="text-xl font-black tracking-tight">
            Knight<span className="text-ember-400">fall</span>
          </span>
        </NavLink>
        <nav className="relative flex flex-col gap-1">
          <SideNavMarker pathname={pathname} />
          {[NAV[0], COACH, ...NAV.slice(1)].map((n) => {
            // Play also stands for /legacy, which NavLink cannot express; SideNavMarker looks for aria-current.
            const play = n.to === '/play';
            const active = play && isPlayPath(pathname);
            const body = (
              <>
                <span className="transition-transform duration-150 group-hover:scale-110">{n.icon('h-5 w-5')}</span>
                {n.label}
                {n.to === '/train' && due > 0 && (
                  <span className="ml-auto rounded-full bg-ember-500 px-1.5 font-mono text-[11px] font-black leading-5 text-ink-950" title={`${due} review${due === 1 ? '' : 's'} due`}>
                    {due > 99 ? '99+' : due}
                  </span>
                )}
              </>
            );
            return play ? (
              <Link key={n.to} to={n.to} className={sideLink({ isActive: active })} aria-current={active ? 'page' : undefined} data-tour={tourId(n.to)}>
                {body}
              </Link>
            ) : (
              <NavLink key={n.to} to={n.to} end={n.end} className={sideLink} data-tour={tourId(n.to)}>
                {body}
              </NavLink>
            );
          })}
          <div className="my-2 border-t border-ink-800" />
          {MORE.map((n) => (
            <NavLink key={n.to} to={n.to} className={sideLink} data-tour={tourId(n.to)}>
              <span className="transition-transform duration-150 group-hover:scale-110">{n.icon('h-5 w-5')}</span>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-3 px-2 pt-4">
          {profile && (
            <div className="rounded-xl bg-ink-850 p-3 text-sm">
              <div className="truncate font-semibold">{profile.name}</div>
              <div className="mt-1 flex justify-between text-ink-400">
                <span>Puzzles</span>
                <span className="font-mono font-bold text-ink-100">{Math.round(profile.puzzleRating.rating)}</span>
              </div>
              <div className="flex justify-between text-ink-400">
                <span>Battle</span>
                <span className="font-mono font-bold text-ink-100">{profile.battleRating}</span>
              </div>
            </div>
          )}
          <button className="flex items-center gap-2 text-sm text-ink-400 transition-colors hover:text-ink-100" onClick={toggleSound}>
            {settings.sound ? Icons.volume('h-4 w-4') : Icons.mute('h-4 w-4')} Sound {settings.sound ? 'on' : 'off'}
          </button>
        </div>
      </aside>

      {/* Top bar (mobile) */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-ink-800 bg-ink-900/95 pb-1 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[calc(0.25rem+env(safe-area-inset-top))] backdrop-blur lg:hidden">
        <NavLink to="/" className="flex h-11 items-center gap-2">
          <img src="/pieces/wN.svg" alt="" className="h-7 w-7 -scale-x-100" />
          <span className="text-lg font-black">
            Knight<span className="text-ember-400">fall</span>
          </span>
        </NavLink>
        <div className="flex items-center">
          <NavLink to={COACH.to} className={({ isActive }) => `flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold ${isActive ? 'text-ember-400' : 'text-ink-300'}`}>
            {COACH.icon()}
            {COACH.label}
          </NavLink>
          <button className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-300" aria-label="Toggle sound" onClick={toggleSound}>
            {settings.sound ? Icons.volume() : Icons.mute()}
          </button>
        </div>
      </header>

      <main className="min-w-0 flex-1 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-3 lg:px-8 lg:pb-8 lg:pt-8">
        {/* Suspense sits outside the keyed wrapper on purpose: an already-shown boundary lets navigation keep the
            old page up while the next page's code loads, and the entrance then plays on the real page, not on a
            loading placeholder. */}
        <Suspense fallback={<PageLoading />}>
        <div key={view} className="animate-page-in">
          <ErrorBoundary key={pathname}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/puzzles/*" element={<Puzzles />} />
              <Route path="/train/*" element={<Train />} />
              <Route path="/daily/*" element={<Daily />} />
              <Route path="/rush/*" element={<Rush />} />
              <Route path="/battle/*" element={<Battle />} />
              <Route path="/custom/*" element={<Custom />} />
              <Route path="/analysis/insights" element={<AnalysisInsights />} />
              <Route path="/analysis/openings" element={<OpeningReport />} />
              <Route path="/analysis/*" element={<Analysis />} />
              <Route path="/play/*" element={<Play />} />
              <Route path="/legacy/*" element={<Legacy />} />
              <Route path="/otb" element={<Navigate to="/legacy/otb" replace />} />
              <Route path="/coach/*" element={<Coach />} />
              <Route path="/stats" element={<Stats />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<div className="p-10 text-center text-ink-400">Page not found.</div>} />
            </Routes>
          </ErrorBoundary>
        </div>
        </Suspense>
      </main>

      {/* Bottom nav (mobile) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-ink-800 bg-ink-900/95 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur lg:hidden">
        {/* Active-tab marker: one column wide, slid to the active tab; hidden on pages the bar has no tab for. */}
        <span
          aria-hidden
          className={`kf-nav-marker pointer-events-none absolute -top-px flex justify-center ${activeTab < 0 ? 'opacity-0' : ''}`}
          style={{
            left: 'env(safe-area-inset-left)',
            width: 'calc((100% - env(safe-area-inset-left) - env(safe-area-inset-right)) / 5)',
            transform: `translateX(${Math.max(0, activeTab) * 100}%)`,
          }}
        >
          <span className="h-0.5 w-8 rounded-full bg-ember-400 shadow-[0_0_8px_rgb(255_154_31/0.6)]" />
        </span>
        {PHONE_TABS.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            data-tour={tourId(n.to)}
            className={({ isActive }) => `relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] font-semibold leading-tight transition-colors ${isActive ? 'text-ember-400' : 'text-ink-400'}`}
          >
            {n.icon('h-5 w-5')}
            {n.label}
          </NavLink>
        ))}
        <button
          ref={moreRef}
          type="button"
          data-tour="more"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
          className={`relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] font-semibold leading-tight transition-colors ${activeTab === 4 ? 'text-ember-400' : 'text-ink-400'}`}
        >
          {Icons.layers('h-5 w-5')}
          More
          {due > 0 && <span className="absolute right-[26%] top-1.5 h-2 w-2 rounded-full bg-ember-500" />}
        </button>
      </nav>
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} returnFocus={moreRef} />
      <ProgressWatcher />
      <SyncWatcher />
      <ToastHost />
      <UpdateWatcher />
      <ChallengeInbox />
      {tourOpen && (
        <Suspense fallback={null}>
          <Tour />
        </Suspense>
      )}
      <FxLayer />
    </div>
  );
}
