import type {Transition, Variants} from 'motion/react';

/**
 * AEVYRA — IMPERIAL HORIZON GLASS EDITION (Phase 8)
 * Centralized Motion Design System Tokens & Reusable Variants
 *
 * All motion prioritizes GPU-composited properties (transform, opacity)
 * with disciplined durations, smooth deceleration curves, and zero gimmicks.
 */

export const MOTION_DURATION = {
  micro: 0.14,
  button: 0.16,
  hover: 0.24,
  layout: 0.28,
  modal: 0.26,
  page: 0.34,
  card: 0.42,
  chart: 0.56,
  cinematic: 0.72,
  staggerStep: 0.055,
  staggerFast: 0.035,
} as const;

export const MOTION_EASE = {
  outExpo: [0.16, 1, 0.3, 1] as const,
  standard: [0.22, 1, 0.36, 1] as const,
  settle: [0.2, 0.8, 0.2, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
} as const;

export const MOTION_SPRING = {
  tabIndicator: {type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.85},
  sidebarPill: {type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.9},
  microPop: {type: 'spring' as const, stiffness: 460, damping: 24},
  itineraryReorder: {type: 'spring' as const, stiffness: 420, damping: 34},
} as const;

export const MOTION_TRANSITION = {
  instant: {duration: 0} satisfies Transition,
  micro: {duration: MOTION_DURATION.micro, ease: MOTION_EASE.outExpo} satisfies Transition,
  hover: {duration: MOTION_DURATION.hover, ease: MOTION_EASE.standard} satisfies Transition,
  layout: {duration: MOTION_DURATION.layout, ease: MOTION_EASE.outExpo} satisfies Transition,
  modal: {duration: MOTION_DURATION.modal, ease: MOTION_EASE.outExpo} satisfies Transition,
  page: {duration: MOTION_DURATION.page, ease: MOTION_EASE.outExpo} satisfies Transition,
  card: {duration: MOTION_DURATION.card, ease: MOTION_EASE.outExpo} satisfies Transition,
  chart: {duration: MOTION_DURATION.chart, ease: MOTION_EASE.outExpo} satisfies Transition,
  cinematic: {duration: MOTION_DURATION.cinematic, ease: MOTION_EASE.outExpo} satisfies Transition,
} as const;

export const fadeIn: Variants = {
  hidden: {opacity: 0},
  visible: {opacity: 1, transition: MOTION_TRANSITION.card},
  exit: {opacity: 0, transition: {duration: MOTION_DURATION.micro, ease: MOTION_EASE.exit}},
};

export const fadeOut: Variants = {
  visible: {opacity: 1},
  exit: {opacity: 0, transition: {duration: MOTION_DURATION.micro, ease: MOTION_EASE.exit}},
};

export const slideUp: Variants = {
  hidden: {opacity: 0, y: 14},
  visible: {opacity: 1, y: 0, transition: MOTION_TRANSITION.card},
  exit: {opacity: 0, y: 8, transition: {duration: MOTION_DURATION.micro, ease: MOTION_EASE.exit}},
};

export const slideDown: Variants = {
  hidden: {opacity: 0, y: -10},
  visible: {opacity: 1, y: 0, transition: MOTION_TRANSITION.layout},
  exit: {opacity: 0, y: -6, transition: {duration: MOTION_DURATION.micro, ease: MOTION_EASE.exit}},
};

export const slideLeft: Variants = {
  hidden: {opacity: 0, x: 16},
  visible: {opacity: 1, x: 0, transition: MOTION_TRANSITION.layout},
  exit: {opacity: 0, x: -12, transition: {duration: MOTION_DURATION.micro, ease: MOTION_EASE.exit}},
};

export const slideRight: Variants = {
  hidden: {opacity: 0, x: -16},
  visible: {opacity: 1, x: 0, transition: MOTION_TRANSITION.layout},
  exit: {opacity: 0, x: 12, transition: {duration: MOTION_DURATION.micro, ease: MOTION_EASE.exit}},
};

export const scaleIn: Variants = {
  hidden: {opacity: 0, scale: 0.96},
  visible: {opacity: 1, scale: 1, transition: MOTION_TRANSITION.modal},
  exit: {opacity: 0, scale: 0.97, transition: {duration: MOTION_DURATION.micro, ease: MOTION_EASE.exit}},
};

export const staggerContainer: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: MOTION_DURATION.staggerStep,
      delayChildren: 0.02,
    },
  },
};

export const staggerItem: Variants = {
  hidden: {opacity: 0, y: 12},
  visible: {
    opacity: 1,
    y: 0,
    transition: {duration: 0.36, ease: MOTION_EASE.outExpo},
  },
};

export const cardHover = {
  y: -4,
  transition: MOTION_TRANSITION.hover,
} as const;

export const buttonTap = {
  scale: 0.975,
  transition: {duration: 0.1, ease: MOTION_EASE.outExpo},
} as const;

export const modalBackdrop: Variants = {
  hidden: {opacity: 0},
  visible: {opacity: 1, transition: {duration: 0.2, ease: MOTION_EASE.standard}},
  exit: {opacity: 0, transition: {duration: 0.16, ease: MOTION_EASE.exit}},
};

export const modalContent: Variants = {
  hidden: {opacity: 0, y: 16, scale: 0.97},
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: MOTION_TRANSITION.modal,
  },
  exit: {
    opacity: 0,
    y: 10,
    scale: 0.98,
    transition: {duration: 0.18, ease: MOTION_EASE.exit},
  },
};

export const pageTransition: Variants = {
  hidden: {opacity: 0, y: 8},
  visible: {
    opacity: 1,
    y: 0,
    transition: MOTION_TRANSITION.page,
  },
  exit: {
    opacity: 0,
    transition: {duration: 0.14, ease: MOTION_EASE.exit},
  },
};

export const layoutTransition: Transition = {
  layout: {duration: MOTION_DURATION.layout, ease: MOTION_EASE.outExpo},
};

export const imageReveal: Variants = {
  hidden: {opacity: 0, scale: 1.05},
  visible: {
    opacity: 1,
    scale: 1,
    transition: {duration: 0.62, ease: MOTION_EASE.outExpo},
  },
};

export const reducedMotionVariants: Variants = {
  hidden: {opacity: 1, x: 0, y: 0, scale: 1},
  visible: {opacity: 1, x: 0, y: 0, scale: 1, transition: {duration: 0}},
  exit: {opacity: 1, x: 0, y: 0, scale: 1, transition: {duration: 0}},
};
