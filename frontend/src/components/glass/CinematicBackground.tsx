import React, {createContext, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {useTheme} from '../../store/themeStore';
import {MOTION_EASE, useMotionTier} from '../../motion';
import imperialBackdropImg from '../../assets/images/backdrop_imperial_horizon_1797265406110.jpg';
import destLadakhImg from '../../assets/images/dest_ladakh_pangong_1797095746070.jpg';
import destManaliImg from '../../assets/images/dest_manali_valley_1797095744474.jpg';
import destKashmirImg from '../../assets/images/dest_kashmir_dallake_1797124374638.jpg';
import destJaipurImg from '../../assets/images/dest_jaipur_palace_1797095746204.jpg';
import destMunnarImg from '../../assets/images/dest_munnar_tea_1797095746211.jpg';
import destRishikeshImg from '../../assets/images/dest_rishikesh_ganga_1797124374831.jpg';
import destCoorgImg from '../../assets/images/dest_coorg_highlands_1797124372959.jpg';
import destGoaImg from '../../assets/images/dest_goa_coast_1797095746748.jpg';
import destHyderabadImg from '../../assets/images/dest_hyderabad_charminar_1797124373753.jpg';

export type BackgroundVariant =
  | 'home'
  | 'explore'
  | 'planner'
  | 'trips'
  | 'memories'
  | 'expenses'
  | 'assistant'
  | 'profile'
  | 'settings'
  | 'auth';

const BACKGROUND_IMAGES: Record<BackgroundVariant, {src: string; position: string}> = {
  home: {src: imperialBackdropImg, position: 'object-center'},
  explore: {src: destLadakhImg, position: 'object-center'},
  planner: {src: destManaliImg, position: 'object-center'},
  trips: {src: destKashmirImg, position: 'object-center'},
  memories: {src: destJaipurImg, position: 'object-center'},
  expenses: {src: destMunnarImg, position: 'object-center'},
  assistant: {src: destRishikeshImg, position: 'object-center'},
  profile: {src: destCoorgImg, position: 'object-center'},
  settings: {src: imperialBackdropImg, position: 'object-center'},
  auth: {src: destHyderabadImg, position: 'object-center'},
};

// Keep Goa asset available for future coastal route scenes while preserving clean scenic harmony
export const EXTRA_SCENIC_BACKDROPS = {
  coastal: destGoaImg,
  alpine: imperialBackdropImg,
} as const;

interface CinematicBackdropContextValue {
  variant: BackgroundVariant;
  setVariant: (variant: BackgroundVariant) => void;
}

const CinematicBackdropContext = createContext<CinematicBackdropContextValue | null>(null);

function BackdropVisualLayers({
  variant,
  positioning = 'fixed',
}: {
  variant: BackgroundVariant;
  positioning?: 'fixed' | 'absolute';
}) {
  const {resolvedDark} = useTheme();
  const {isReduced, isLightweight, allowParallax} = useMotionTier();
  const cfg = BACKGROUND_IMAGES[variant] ?? BACKGROUND_IMAGES.home;
  const parallaxWrapRef = useRef<HTMLDivElement>(null);
  const [failedSrcs, setFailedSrcs] = useState<Record<string, boolean>>({});

  // Clamped GPU-composited scroll parallax (desktop Full tier only, zero scroll hijacking)
  useEffect(() => {
    const el = parallaxWrapRef.current;
    if (!el) return;
    if (!allowParallax || positioning !== 'fixed') {
      el.style.transform = '';
      return;
    }

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const scrollY = window.scrollY || 0;
      const shift = Math.min(24, scrollY * 0.035);
      el.style.transform = `translate3d(0, ${-shift.toFixed(1)}px, 0)`;
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      el.style.transform = '';
    };
  }, [allowParallax, positioning]);

  const isFailed = Boolean(failedSrcs[cfg.src]);
  const photoTargetOpacity = resolvedDark
    ? variant === 'home' || variant === 'settings'
      ? 0.52
      : 0.42
    : variant === 'home' || variant === 'settings'
      ? 0.38
      : 0.3;

  return (
    <div
      className={`${positioning} inset-0 z-0 pointer-events-none overflow-hidden`}
      style={{background: 'var(--bg-gradient-fallback)'}}
      aria-hidden="true"
    >
      {/* Crossfading scenic backdrop photograph with subtle clamped parallax */}
      <div
        ref={parallaxWrapRef}
        className="absolute inset-0 will-change-transform"
        style={{inset: allowParallax ? '-24px 0' : '0'}}
      >
        <AnimatePresence initial={false}>
          {!isFailed && (
            <motion.img
              key={cfg.src}
              src={cfg.src}
              alt=""
              decoding="async"
              loading="eager"
              referrerPolicy="no-referrer"
              onError={() => setFailedSrcs((prev) => ({...prev, [cfg.src]: true}))}
              initial={
                isReduced
                  ? {opacity: photoTargetOpacity, scale: 1.03}
                  : {opacity: 0, scale: isLightweight ? 1.03 : 1.05}
              }
              animate={{opacity: photoTargetOpacity, scale: 1.03}}
              exit={isReduced ? undefined : {opacity: 0}}
              transition={
                isReduced
                  ? {duration: 0}
                  : {duration: isLightweight ? 0.34 : 0.56, ease: MOTION_EASE.outExpo}
              }
              className={`absolute inset-0 w-full h-full object-cover ${cfg.position} ${
                resolvedDark ? 'saturate-[1.18] contrast-[1.05]' : 'saturate-[1.05] contrast-[1.02]'
              }`}
            />
          )}
        </AnimatePresence>
      </div>

      {/* Lightweight GPU-friendly radial ambient lighting (no expensive dynamic blur loops) */}
      <div
        className="absolute inset-0 transition-[background] duration-300 ease-out"
        style={{
          backgroundImage: [
            'radial-gradient(680px 500px at 88% 6%, var(--ambient-orb-1) 0%, transparent 70%)',
            'radial-gradient(640px 540px at 8% 30%, var(--ambient-orb-3) 0%, transparent 72%)',
            'radial-gradient(580px 460px at 74% 94%, var(--ambient-orb-2) 0%, transparent 70%)',
          ].join(', '),
        }}
      />

      {/* Adaptive top-to-bottom readability scrim & radial crown glow */}
      <div
        className="absolute inset-0 transition-[background] duration-300 ease-out"
        style={{
          backgroundImage:
            'var(--bg-scrim-radial), linear-gradient(180deg, var(--bg-overlay-top) 0%, var(--bg-overlay-mid) 46%, var(--bg-overlay-bottom) 100%)',
        }}
      />

      {/* Subtle distant mountain silhouette anchoring the horizon */}
      <svg
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className={`absolute bottom-0 left-0 right-0 w-full h-36 sm:h-52 ${
          resolvedDark ? 'opacity-28' : 'opacity-10'
        }`}
      >
        <path
          d="M0 240 L180 155 L340 205 L560 118 L790 190 L1020 96 L1240 176 L1440 128 L1440 320 L0 320 Z"
          fill="var(--surface)"
        />
        <path
          d="M0 275 L240 212 L480 250 L720 185 L980 238 L1220 195 L1440 245 L1440 320 L0 320 Z"
          fill="var(--background)"
        />
      </svg>
    </div>
  );
}

/**
 * Provides a single continuous full-viewport cinematic backdrop across all routes.
 * Prevents background flicker on navigation and eliminates duplicate fixed backdrop layers.
 */
export function CinematicBackdropProvider({
  initialVariant = 'home',
  children,
}: {
  initialVariant?: BackgroundVariant;
  children: React.ReactNode;
}) {
  const [variant, setVariant] = useState<BackgroundVariant>(initialVariant);
  const value = useMemo(() => ({variant, setVariant}), [variant]);

  return (
    <CinematicBackdropContext.Provider value={value}>
      <BackdropVisualLayers variant={variant} positioning="fixed" />
      {children}
    </CinematicBackdropContext.Provider>
  );
}

export function CinematicBackground({
  variant = 'explore',
  children,
  className = '',
}: {
  variant?: BackgroundVariant;
  children: React.ReactNode;
  className?: string;
}) {
  const backdropCtx = useContext(CinematicBackdropContext);

  useEffect(() => {
    if (backdropCtx) {
      backdropCtx.setVariant(variant);
    }
  }, [backdropCtx, variant]);

  // Inside AppShell's persistent CinematicBackdropProvider, avoid stacking duplicate backdrops.
  if (backdropCtx) {
    return (
      <div className={`relative z-10 min-h-[calc(100vh-4rem)] overflow-x-clip ${className}`}>
        {children}
      </div>
    );
  }

  // Standalone fallback if rendered outside AppShell
  return (
    <div className={`relative min-h-[calc(100vh-4rem)] overflow-x-clip ${className}`}>
      <BackdropVisualLayers
        variant={variant}
        positioning={variant === 'home' ? 'absolute' : 'fixed'}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
