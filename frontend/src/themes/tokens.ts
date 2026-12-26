/**
 * Aevyra — Imperial Horizon Glass Edition
 * Centralized Global Design System Tokens (Phase 1 Foundation)
 *
 * Single source of truth mirroring CSS custom properties in src/index.css
 * and palette overrides in src/themes/palettes.ts.
 */

export const GLASS_TOKENS = {
  blur: {
    sm: '18px',
    mobile: '22px',
    default: '35px',
    strong: '40px',
  },
  opacity: {
    light: 0.08,
    base: 0.13,
    medium: 0.24,
    strong: 0.48,
  },
  borderOpacity: {
    subtle: 0.12,
    default: 0.18,
    strong: 0.36,
  },
  saturate: 1.45,
} as const;

export const RADIUS_TOKENS = {
  sm: '10px',
  md: '12px',
  glass: '16px',
  lg: '20px',
  xl: '24px',
  full: '9999px',
} as const;

export const SPACING_TOKENS = {
  1: '0.25rem',
  2: '0.5rem',
  3: '0.75rem',
  4: '1rem',
  5: '1.25rem',
  6: '1.5rem',
  8: '2rem',
  10: '2.5rem',
  12: '3rem',
  gutter: '1.25rem',
  sectionGap: '2.5rem',
  cardPad: '1.25rem',
} as const;

export const TYPOGRAPHY_TOKENS = {
  families: {
    display: "'Cormorant Garamond', Georgia, serif",
    sans: "'Manrope', system-ui, -apple-system, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, monospace",
  },
  scale: {
    xs: '0.75rem',
    sm: '0.875rem',
    base: '1rem',
    lg: '1.125rem',
    xl: '1.25rem',
    '2xl': '1.5rem',
    '3xl': '1.875rem',
    display: 'clamp(2.25rem, 4.4vw, 3.75rem)',
  },
  leading: {
    tight: '1.12',
    snug: '1.3',
    normal: '1.55',
    relaxed: '1.7',
  },
  tracking: {
    tight: '-0.02em',
    normal: '0em',
    wide: '0.08em',
  },
} as const;

export const MOTION_TOKENS = {
  duration: {
    instant: '100ms',
    fast: '150ms',
    normal: '260ms',
    slow: '420ms',
    theme: '360ms',
  },
  easing: {
    outExpo: 'cubic-bezier(0.16, 1, 0.3, 1)',
    standard: 'cubic-bezier(0.22, 1, 0.36, 1)',
    springSoft: 'cubic-bezier(0.34, 1.32, 0.64, 1)',
  },
} as const;

/**
 * Required palette-scoped CSS variables verified across all 5 palettes
 * in both light and dark modes.
 */
export const REQUIRED_PALETTE_CSS_VARS = [
  '--background',
  '--surface',
  '--surface-secondary',
  '--surface-elevated',
  '--primary',
  '--primary-dark',
  '--primary-light',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--text-on-gold',
  '--glass-opacity',
  '--glass-light',
  '--glass-surface',
  '--glass-medium',
  '--glass-strong',
  '--glass-background',
  '--glass-dark',
  '--glass-hover',
  '--glass-border',
  '--glass-border-subtle',
  '--glass-border-strong',
  '--glass-gold-border',
  '--glass-highlight',
  '--glass-shadow',
  '--shadow-glass-sm',
  '--shadow-glass-md',
  '--shadow-glass-lg',
  '--focus-ring',
  '--gold-glow',
  '--card-glow',
  '--ambient-orb-1',
  '--ambient-orb-2',
  '--ambient-orb-3',
  '--bg-gradient-fallback',
  '--bg-overlay-top',
  '--bg-overlay-mid',
  '--bg-overlay-bottom',
  '--bg-scrim-radial',
  '--sidebar-bg',
  '--sidebar-active-bg',
  '--sidebar-active-border',
  '--chart-1',
  '--chart-2',
  '--chart-3',
  '--chart-4',
  '--chart-5',
  '--chart-6',
  '--gold-gradient',
  '--bg-canvas',
  '--bg-surface',
  '--bg-elevated',
  '--bg-glass',
  '--border-hairline',
  '--accent-primary',
  '--accent-primary-fg',
  '--accent-secondary',
  '--accent-earth',
  '--accent-text',
] as const;

export type PaletteCssVarName = (typeof REQUIRED_PALETTE_CSS_VARS)[number];
