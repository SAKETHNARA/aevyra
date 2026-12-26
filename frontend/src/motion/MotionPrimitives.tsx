import React, {useCallback, useEffect, useRef} from 'react';
import {motion} from 'motion/react';
import {MOTION_EASE, MOTION_TRANSITION, pageTransition, reducedMotionVariants} from './tokens';
import {useMotionTier} from './useMotionTier';

/**
 * Scroll-triggered entrance wrapper using native viewport intersection (once: true).
 * Never hides content permanently and renders immediately in reduced-motion mode.
 */
export function MotionReveal({
  children,
  className = '',
  delay = 0,
  y = 14,
  amount = 0.08,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  amount?: number;
}) {
  const {isReduced, isLightweight} = useMotionTier();

  if (isReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{opacity: 0, y: isLightweight ? Math.min(y, 8) : y}}
      whileInView={{opacity: 1, y: 0}}
      viewport={{once: true, amount}}
      transition={{
        duration: isLightweight ? 0.26 : 0.42,
        delay: isLightweight ? Math.min(delay, 0.06) : delay,
        ease: MOTION_EASE.outExpo,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Subtle GPU-composited scroll parallax layer for hero photographic backdrops.
 * Strictly clamped to <= 26px vertical shift, desktop Full Motion tier only,
 * zero scroll hijacking, passive scroll listener cleaned up on unmount.
 */
export function ParallaxHeroLayer({
  children,
  className = '',
  maxShiftPx = 22,
}: {
  children: React.ReactNode;
  className?: string;
  maxShiftPx?: number;
}) {
  const {allowParallax} = useMotionTier();
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = layerRef.current;
    if (!el) return;

    if (!allowParallax) {
      el.style.transform = '';
      return;
    }

    let rafId = 0;

    const update = () => {
      rafId = 0;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      if (rect.bottom < -60 || rect.top > vh + 60) return;

      const progress = Math.max(-1, Math.min(1, (rect.top + rect.height * 0.5 - vh * 0.5) / vh));
      const shift = Math.max(-maxShiftPx, Math.min(maxShiftPx, -progress * maxShiftPx));
      el.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0) scale(1.045)`;
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, {passive: true});
    window.addEventListener('resize', onScroll, {passive: true});

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      el.style.transform = '';
    };
  }, [allowParallax, maxShiftPx]);

  return (
    <div ref={layerRef} className={`will-change-transform ${className}`}>
      {children}
    </div>
  );
}

/**
 * Zero-re-render 3D perspective card tilt hook with dynamic specular lighting.
 * Writes CSS custom properties directly inside a coalesced requestAnimationFrame.
 *
 * - Capped to maxDeg (5°–6.5° default) for refined physical feel.
 * - Mouse pointer only (disabled on touch devices).
 * - Automatically disabled in Lightweight and Reduced Motion tiers.
 */
export function usePerspectiveTilt<T extends HTMLElement>({
  maxDeg = 5.5,
  liftPx = 5,
  enabled = true,
}: {
  maxDeg?: number;
  liftPx?: number;
  enabled?: boolean;
} = {}) {
  const {allowTilt} = useMotionTier();
  const ref = useRef<T | null>(null);
  const rafRef = useRef<number>(0);
  const active = enabled && allowTilt;

  useEffect(() => {
    const el = ref.current;
    if (!active && el) {
      el.style.removeProperty('--tilt-rx');
      el.style.removeProperty('--tilt-ry');
      el.style.removeProperty('--tilt-ty');
      el.style.removeProperty('--glare-x');
      el.style.removeProperty('--glare-y');
      el.style.removeProperty('--glare-opacity');
    }
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [active]);

  const onPointerMove = useCallback(
    (e: React.PointerEvent<T>) => {
      if (!active || e.pointerType !== 'mouse') return;
      const el = ref.current ?? e.currentTarget;
      const clientX = e.clientX;
      const clientY = e.clientY;

      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = 0;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const nx = Math.max(-0.5, Math.min(0.5, (clientX - rect.left) / rect.width - 0.5));
        const ny = Math.max(-0.5, Math.min(0.5, (clientY - rect.top) / rect.height - 0.5));

        const rx = (-ny * 2 * maxDeg).toFixed(2);
        const ry = (nx * 2 * maxDeg).toFixed(2);
        const gx = ((nx + 0.5) * 100).toFixed(1);
        const gy = ((ny + 0.5) * 100).toFixed(1);

        el.style.setProperty('--tilt-rx', `${rx}deg`);
        el.style.setProperty('--tilt-ry', `${ry}deg`);
        el.style.setProperty('--tilt-ty', `${-liftPx}px`);
        el.style.setProperty('--glare-x', `${gx}%`);
        el.style.setProperty('--glare-y', `${gy}%`);
        el.style.setProperty('--glare-opacity', '1');
      });
    },
    [active, maxDeg, liftPx],
  );

  const onPointerLeave = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--tilt-rx', '0deg');
    el.style.setProperty('--tilt-ry', '0deg');
    el.style.setProperty('--tilt-ty', '0px');
    el.style.setProperty('--glare-opacity', '0');
  }, []);

  return {
    ref,
    tiltEnabled: active,
    tiltHandlers: active ? {onPointerMove, onPointerLeave} : {},
  };
}

/**
 * Smooth, non-blocking route transition wrapper for main page content.
 * Keeps persistent navigation shell & cinematic background untouched.
 */
export function PageTransitionWrapper({
  routeKey,
  children,
  className = '',
  id,
  tabIndex,
}: {
  routeKey: string;
  children: React.ReactNode;
  className?: string;
  id?: string;
  tabIndex?: number;
}) {
  const {isReduced, isLightweight} = useMotionTier();

  if (isReduced) {
    return (
      <main id={id} tabIndex={tabIndex} key={routeKey} className={className}>
        {children}
      </main>
    );
  }

  return (
    <motion.main
      id={id}
      tabIndex={tabIndex}
      key={routeKey}
      variants={isLightweight ? reducedMotionVariants : pageTransition}
      initial={isLightweight ? {opacity: 0} : 'hidden'}
      animate={isLightweight ? {opacity: 1} : 'visible'}
      transition={isLightweight ? MOTION_TRANSITION.micro : MOTION_TRANSITION.page}
      className={className}
    >
      {children}
    </motion.main>
  );
}
