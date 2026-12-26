import {browserMapKey} from '../services/maps/browserConfig';
import React, {
  Suspense,
  createContext,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {useLocation, useNavigate} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {GlassSkeleton} from '../components/glass';
import {useMotionTier} from '../motion';
import type {PlaceInfoSubject} from '../types';

const PlaceInfoDrawerContent = lazy(
  () => import('../components/places/PlaceInfoDrawerContent'),
);

const MOBILE_DRAWER_MEDIA = '(max-width: 1023px)';

function readIsMobileDrawerViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(MOBILE_DRAWER_MEDIA).matches;
}

interface PlaceInfoContextValue {
  activeSubject: PlaceInfoSubject | null;
  recentlyViewed: PlaceInfoSubject[];
  openPlaceInfo: (subject: PlaceInfoSubject) => void;
  closePlaceInfo: () => void;
}

const PlaceInfoContext = createContext<PlaceInfoContextValue | null>(null);

export function PlaceInfoProvider({children}: {children: React.ReactNode}) {
  const [activeSubject, setActiveSubject] = useState<PlaceInfoSubject | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(readIsMobileDrawerViewport);
  const drawerRef = useRef<HTMLDivElement>(null);
  const {isReduced} = useMotionTier();
  const navigate = useNavigate();
  const location = useLocation();
  const apiKey = browserMapKey;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(MOBILE_DRAWER_MEDIA);
    const update = () => setIsMobileViewport(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  const [recentlyViewed, setRecentlyViewed] = useState<PlaceInfoSubject[]>([]);
  const openPlaceInfo = useCallback((subject: PlaceInfoSubject) => {
    setRecentlyViewed(prev => [subject, ...prev.filter(item => item.id !== subject.id)].slice(0, 5));
    setActiveSubject(subject);
  }, []);

  const closePlaceInfo = useCallback(() => {
    setActiveSubject(null);
  }, []);

  // Close drawer on route transitions
  useEffect(() => {
    setActiveSubject(null);
  }, [location.pathname]);

  useEffect(() => {
    if (!activeSubject) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveSubject(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSubject]);

  // Keep the underlying workspace from scrolling while the modal drawer is open,
  // and place keyboard focus inside the drawer for predictable Escape/tab behavior.
  useEffect(() => {
    if (!activeSubject || typeof document === 'undefined') return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.requestAnimationFrame(() => drawerRef.current?.focus());
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [activeSubject]);

  const handleExploreNearby = useCallback(
    (target: PlaceInfoSubject) => {
      const params = new URLSearchParams();
      params.set('engine', 'google');
      params.set('anchorName', target.name);
      if (typeof target.lat === 'number' && typeof target.lng === 'number') {
        params.set('lat', target.lat.toFixed(5));
        params.set('lng', target.lng.toFixed(5));
      }
      setActiveSubject(null);
      navigate(`/explore?${params.toString()}`);
    },
    [navigate],
  );

  const value = useMemo<PlaceInfoContextValue>(
    () => ({
      activeSubject, recentlyViewed,
      openPlaceInfo,
      closePlaceInfo,
    }),
    [activeSubject, recentlyViewed, openPlaceInfo, closePlaceInfo],
  );

  return (
    <PlaceInfoContext.Provider value={value}>
      {children}

      <AnimatePresence>
        {activeSubject && (
          <div
            className="fixed inset-0 z-[95] flex items-end lg:items-stretch lg:justify-end"
            role="dialog"
            aria-modal="true"
            aria-label={`${activeSubject.name} full place information`}
          >
            {/* Scrim Backdrop */}
            <motion.div
              initial={isReduced ? {opacity: 1} : {opacity: 0}}
              animate={{opacity: 1}}
              exit={isReduced ? {opacity: 0} : {opacity: 0}}
              transition={{duration: isReduced ? 0 : 0.22}}
              className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
              onClick={closePlaceInfo}
              aria-hidden="true"
            />

            {/* Glass Side Panel (Desktop) / Swipeable Bottom Sheet (Mobile) */}
            <motion.div
              initial={
                isReduced
                  ? false
                  : isMobileViewport
                    ? {y: '100%', opacity: 0.7}
                    : {x: '100%', opacity: 0.7}
              }
              animate={{x: 0, y: 0, opacity: 1}}
              exit={
                isReduced
                  ? {opacity: 0}
                  : isMobileViewport
                    ? {y: '100%', opacity: 0}
                    : {x: '100%', opacity: 0}
              }
              transition={
                isReduced ? {duration: 0} : {duration: 0.32, ease: [0.16, 1, 0.3, 1]}
              }
              ref={drawerRef}
              tabIndex={-1}
              className="relative z-10 w-full lg:w-[540px] xl:w-[580px] max-h-[90vh] lg:max-h-full lg:h-full rounded-t-3xl lg:rounded-t-none lg:rounded-l-3xl aevyra-glass-strong aevyra-card-glow border-t lg:border-t-0 lg:border-l border-[var(--glass-gold-border)] shadow-2xl overflow-hidden flex flex-col focus-visible:outline-none"
            >
              <Suspense
                fallback={
                  <div className="p-6 space-y-4" aria-busy="true" aria-label="Loading place details">
                    <GlassSkeleton className="h-44 w-full rounded-2xl" />
                    <GlassSkeleton className="h-6 w-2/3" />
                    <GlassSkeleton className="h-4 w-full" />
                    <GlassSkeleton className="h-24 w-full rounded-2xl" />
                  </div>
                }
              >
                <PlaceInfoDrawerContent
                  apiKey={apiKey}
                  subject={activeSubject}
                  isMobileViewport={isMobileViewport}
                  onClose={closePlaceInfo}
                  onSelectSubject={setActiveSubject}
                  onExploreNearby={handleExploreNearby}
                />
              </Suspense>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </PlaceInfoContext.Provider>
  );
}

export function usePlaceInfo(): PlaceInfoContextValue {
  const ctx = useContext(PlaceInfoContext);
  if (!ctx) throw new Error('usePlaceInfo must be used within PlaceInfoProvider');
  return ctx;
}
