import {useEffect, useMemo, useState} from 'react';
import type {Transition} from 'motion/react';
import {useTheme} from '../store/themeStore';
import {MOTION_TRANSITION} from './tokens';
import type {MotionQuality} from '../types';

export type ResolvedMotionTier = 'full' | 'lightweight' | 'reduced';

interface NavigatorWithConnection extends Navigator {
  connection?: {
    saveData?: boolean;
  };
}

/**
 * Conservative, privacy-preserving runtime capability heuristic used ONLY
 * when motionQuality === 'auto'. Never claims a single hardware property
 * deterministically measures device performance; users can override in Settings.
 */
export function detectAutoMotionTier(): ResolvedMotionTier {
  if (typeof window === 'undefined') return 'full';

  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return 'reduced';
  }

  const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const isCompactViewport = window.innerWidth < 768;
  const saveData = Boolean((navigator as NavigatorWithConnection).connection?.saveData);

  if (saveData || (isCoarsePointer && isCompactViewport)) {
    return 'lightweight';
  }

  return 'full';
}

export function resolveMotionTier(
  motionQuality: MotionQuality | undefined,
  reducedMotionFlag: boolean,
  osReducedMotion: boolean,
  autoDetected: ResolvedMotionTier,
): ResolvedMotionTier {
  if (reducedMotionFlag || motionQuality === 'reduced') return 'reduced';
  if (motionQuality === 'lightweight') return 'lightweight';
  if (motionQuality === 'full') return osReducedMotion ? 'reduced' : 'full';
  if (osReducedMotion) return 'reduced';
  return autoDetected;
}

export interface MotionTierCapabilities {
  tier: ResolvedMotionTier;
  isReduced: boolean;
  isLightweight: boolean;
  isFull: boolean;
  allowParallax: boolean;
  allowTilt: boolean;
  allowStagger: boolean;
  transition: (preset: keyof typeof MOTION_TRANSITION) => Transition;
}

export function useMotionTier(): MotionTierCapabilities {
  const {prefs} = useTheme();
  const [osReduced, setOsReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  });
  const [autoTier, setAutoTier] = useState<ResolvedMotionTier>(() => detectAutoMotionTier());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarseQuery = window.matchMedia('(pointer: coarse)');
    const compactQuery = window.matchMedia('(max-width: 767px)');

    const sync = () => {
      const nextReduced = rmQuery.matches;
      const nextAuto = detectAutoMotionTier();
      setOsReduced((prev) => (prev === nextReduced ? prev : nextReduced));
      setAutoTier((prev) => (prev === nextAuto ? prev : nextAuto));
    };

    sync();

    rmQuery.addEventListener('change', sync);
    coarseQuery.addEventListener('change', sync);
    compactQuery.addEventListener('change', sync);

    return () => {
      rmQuery.removeEventListener('change', sync);
      coarseQuery.removeEventListener('change', sync);
      compactQuery.removeEventListener('change', sync);
    };
  }, []);

  return useMemo<MotionTierCapabilities>(() => {
    const tier = resolveMotionTier(prefs.motionQuality, prefs.reducedMotion, osReduced, autoTier);
    const isReduced = tier === 'reduced';
    const isLightweight = tier === 'lightweight';
    const isFull = tier === 'full';

    return {
      tier,
      isReduced,
      isLightweight,
      isFull,
      allowParallax: isFull,
      allowTilt: isFull,
      allowStagger: !isReduced,
      transition: (preset) => {
        if (isReduced) return MOTION_TRANSITION.instant;
        if (isLightweight) {
          const base = MOTION_TRANSITION[preset];
          const baseDur = 'duration' in base && typeof base.duration === 'number' ? base.duration : 0.24;
          return {
            ...base,
            duration: Math.min(baseDur * 0.78, 0.28),
          };
        }
        return MOTION_TRANSITION[preset];
      },
    };
  }, [prefs.motionQuality, prefs.reducedMotion, osReduced, autoTier]);
}
