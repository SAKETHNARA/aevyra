import React, {createContext, useContext, useEffect, useMemo, useState} from 'react';
import {THEME_PALETTES} from '../themes/palettes';
import type {MotionQuality, PaletteId, ThemeMode, ThemePreferences} from '../types';
import {readStorage, writeStorage} from './storage';

const THEME_STORAGE_KEY = 'aevyra_theme_prefs_v2';

const DEFAULT_PREFS: ThemePreferences = {
  mode: 'dark',
  palette: 'sandstone',
  reducedMotion: false,
  motionQuality: 'auto',
  highContrast: false,
  enable3D: true,
  syncAccountId: null,
};

interface ThemeContextValue {
  prefs: ThemePreferences;
  resolvedDark: boolean;
  setMode: (mode: ThemeMode) => void;
  setPalette: (palette: PaletteId) => void;
  setReducedMotion: (value: boolean) => void;
  setMotionQuality: (quality: MotionQuality) => void;
  setHighContrast: (value: boolean) => void;
  setEnable3D: (value: boolean) => void;
  resetTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isValidMotionQuality(val: unknown): val is MotionQuality {
  return val === 'auto' || val === 'full' || val === 'lightweight' || val === 'reduced';
}

function loadStoredPrefs(): ThemePreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = readStorage(THEME_STORAGE_KEY);
    if (!raw) {
      const sysReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      return {
        ...DEFAULT_PREFS,
        reducedMotion: sysReduced,
        motionQuality: sysReduced ? 'reduced' : 'auto',
      };
    }
    const parsed = JSON.parse(raw) as Partial<ThemePreferences>;
    const reduced = Boolean(parsed.reducedMotion);
    const motionQuality: MotionQuality = isValidMotionQuality(parsed.motionQuality)
      ? parsed.motionQuality
      : reduced
        ? 'reduced'
        : 'auto';

    return {
      mode: parsed.mode === 'light' || parsed.mode === 'dark' || parsed.mode === 'system' ? parsed.mode : 'dark',
      palette: parsed.palette && parsed.palette in THEME_PALETTES ? parsed.palette : 'sandstone',
      reducedMotion: reduced || motionQuality === 'reduced',
      motionQuality,
      highContrast: Boolean(parsed.highContrast),
      enable3D: parsed.enable3D !== undefined ? Boolean(parsed.enable3D) : true,
      syncAccountId: parsed.syncAccountId ?? null,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function ThemeProvider({children}: {children: React.ReactNode}) {
  const [prefs, setPrefs] = useState<ThemePreferences>(loadStoredPrefs);
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedDark = prefs.mode === 'dark' || (prefs.mode === 'system' && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const effectiveQuality: MotionQuality = prefs.reducedMotion
      ? 'reduced'
      : prefs.motionQuality ?? 'auto';

    const isReduced = effectiveQuality === 'reduced';
    const isAutoLightweight =
      effectiveQuality === 'auto' &&
      typeof window !== 'undefined' &&
      ((window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth < 768) ||
        Boolean((navigator as Navigator & {connection?: {saveData?: boolean}}).connection?.saveData));
    const isLightweight = !isReduced && (effectiveQuality === 'lightweight' || isAutoLightweight);

    root.classList.toggle('reduced-motion', isReduced);
    root.classList.toggle('lightweight-motion', isLightweight);
    root.dataset.motionTier = isReduced ? 'reduced' : isLightweight ? 'lightweight' : 'full';

    root.dataset.palette = prefs.palette;
    root.dataset.theme = resolvedDark ? 'dark' : 'light';

    const paletteDef = THEME_PALETTES[prefs.palette] ?? THEME_PALETTES.sandstone;
    const vars = resolvedDark ? paletteDef.dark : paletteDef.light;
    Object.entries(vars).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });

    if (prefs.highContrast) {
      const strongEdge = resolvedDark ? 'rgba(255, 255, 255, 0.36)' : 'rgba(9, 25, 36, 0.34)';
      const subtleEdge = resolvedDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(9, 25, 36, 0.22)';
      root.style.setProperty('--border-hairline', strongEdge);
      root.style.setProperty('--glass-border', strongEdge);
      root.style.setProperty('--glass-border-subtle', subtleEdge);
    }

    try {
      writeStorage(THEME_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota failures
    }
  }, [prefs, resolvedDark]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      prefs,
      resolvedDark,
      setMode: (mode) => setPrefs((p) => ({...p, mode})),
      setPalette: (palette) => setPrefs((p) => ({...p, palette})),
      setReducedMotion: (reducedMotion) =>
        setPrefs((p) => ({
          ...p,
          reducedMotion,
          motionQuality: reducedMotion
            ? 'reduced'
            : p.motionQuality === 'reduced'
              ? 'auto'
              : p.motionQuality ?? 'auto',
        })),
      setMotionQuality: (motionQuality) =>
        setPrefs((p) => ({
          ...p,
          motionQuality,
          reducedMotion: motionQuality === 'reduced',
        })),
      setHighContrast: (highContrast) => setPrefs((p) => ({...p, highContrast})),
      setEnable3D: (enable3D) => setPrefs((p) => ({...p, enable3D})),
      resetTheme: () => setPrefs(DEFAULT_PREFS),
    }),
    [prefs, resolvedDark],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
