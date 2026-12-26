import React, {useEffect, useState} from 'react';
import {Link, useLocation} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {Compass, Play} from 'lucide-react';
import {Navbar} from './Navbar';
import {Navbar as CinematicNavbar} from './CinematicNavbar';
import {GlassSidebar, MobileGlassDrawer} from './GlassSidebar';
import {MobileBottomNav} from './MobileBottomNav';
import {Footer} from './Footer';
import {CinematicBackdropProvider} from '../glass/CinematicBackground';
import {PageTransitionWrapper, MOTION_EASE, useMotionTier} from '../../motion';
import {useItineraryStops} from '../../store/itineraryStore';
import {useJourney} from '../../store/journeyStore';
import {readStorage, writeStorage} from '../../store/storage';

const SIDEBAR_STORAGE_KEY = 'aevyra_sidebar_collapsed_v1';
const TABLET_RAIL_MEDIA = '(min-width: 768px) and (max-width: 1023px)';

function readInitialSidebarCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
  return readStorage(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readIsTabletViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(TABLET_RAIL_MEDIA).matches;
}

export function AppShell({children}: {children: React.ReactNode}) {
  const location = useLocation();
  const {isReduced} = useMotionTier();
  const {trips} = useItineraryStops();
  const {activeJourneySession} = useJourney();

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readInitialSidebarCollapsed);
  const [isTabletViewport, setIsTabletViewport] = useState<boolean>(readIsTabletViewport);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(TABLET_RAIL_MEDIA);
    const update = () => setIsTabletViewport(mql.matches);
    update();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', update);
      return () => mql.removeEventListener('change', update);
    }
    mql.addListener(update);
    return () => mql.removeListener(update);
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        writeStorage(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // ignore storage quota failures
      }
      return next;
    });
  };

  const isOnJourneyRoute = location.pathname.startsWith('/journey');
  const activeJourneyTrip = activeJourneySession
    ? trips.find((t) => t.id === activeJourneySession.tripId) ?? null
    : null;
  const isCinematicHome = location.pathname === '/';

  return (
    <CinematicBackdropProvider initialVariant="home">
      <div className="min-h-screen flex text-[var(--text-primary)] relative overflow-x-clip">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[120] focus:px-4 focus:py-2.5 focus:rounded-full focus:aevyra-gold-btn focus:text-xs focus:font-semibold focus:shadow-xl"
        >
          Skip to main content
        </a>

        {!isCinematicHome && (
          <>
            <GlassSidebar
              collapsed={sidebarCollapsed}
              isCompactViewport={isTabletViewport}
              onToggleCollapse={toggleSidebar}
            />
            <MobileGlassDrawer open={mobileDrawerOpen} onClose={() => setMobileDrawerOpen(false)} />
          </>
        )}

        {/* Workspace Column synced with 20px Floating Sidebar Margins (76px compact / 252px expanded) */}
        <div
          className={`relative z-10 flex-1 min-w-0 flex flex-col min-h-screen ${
            isCinematicHome
              ? ''
              : `md:pl-[104px] transition-[padding-left] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${sidebarCollapsed ? 'lg:pl-[104px]' : 'lg:pl-[280px]'}`
          }`}
        >
          {isCinematicHome ? (
            <CinematicNavbar />
          ) : (
            <Navbar
              sidebarCollapsed={sidebarCollapsed}
              mobileDrawerOpen={mobileDrawerOpen}
              onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
            />
          )}

          <PageTransitionWrapper
            id="main-content"
            tabIndex={-1}
            routeKey={location.pathname}
            className={`flex-1 min-w-0 focus:outline-none overflow-x-clip ${
              isCinematicHome ? '' : 'pt-3 sm:pt-4'
            }`}
          >
            {children}
          </PageTransitionWrapper>

          {!isCinematicHome && <AnimatePresence>
            {activeJourneySession && activeJourneyTrip && !isOnJourneyRoute && (
              <motion.div
                key="resume-journey-pill"
                initial={isReduced ? false : {opacity: 0, y: 14, scale: 0.96}}
                animate={{opacity: 1, y: 0, scale: 1}}
                exit={isReduced ? undefined : {opacity: 0, y: 10, scale: 0.96}}
                transition={isReduced ? {duration: 0} : {duration: 0.28, ease: MOTION_EASE.outExpo}}
                className="fixed bottom-[86px] md:bottom-6 right-4 z-40 max-w-[calc(100vw-2rem)]"
              >
                <Link
                  to={`/journey/${encodeURIComponent(activeJourneyTrip.id)}`}
                  aria-label={`Resume ${activeJourneyTrip.title} active journey`}
                  className="aevyra-glass-strong aevyra-card-glow border border-[var(--sidebar-active-border)] rounded-full pl-3.5 pr-3.5 py-2 min-h-[46px] inline-flex items-center gap-2.5 shadow-xl hover:border-[var(--primary-light)] active:scale-[0.98] transition-all duration-150"
                >
                  <Compass className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--text-primary)] truncate max-w-[170px] sm:max-w-[240px]">
                    {activeJourneySession.state === 'paused' ? 'Paused:' : 'Active:'}{' '}
                    {activeJourneyTrip.title}
                  </span>
                  <span className="aevyra-gold-btn px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0">
                    <Play className="w-3 h-3" aria-hidden="true" />
                    <span>Resume</span>
                  </span>
                </Link>
              </motion.div>
            )}
          </AnimatePresence>}

          <Footer />
          {!isCinematicHome && <MobileBottomNav />}
        </div>
      </div>
    </CinematicBackdropProvider>
  );
}
