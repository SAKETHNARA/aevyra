import {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  Bell,
  Check,
  Cloud,
  Globe,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sliders,
  Sun,
} from 'lucide-react';
import {THEME_PALETTES} from '../themes/palettes';
import {useTheme} from '../store/themeStore';
import {useLocale} from '../store/localeStore';
import {useMotionTier} from '../motion';
import {CinematicBackground, GlassBadge, GlassPanel} from '../components/glass';
import {readStorage, writeStorage} from '../store/storage';
import type {LocaleCode, MotionQuality, PaletteId, ThemeMode} from '../types';

const MOTION_QUALITY_OPTIONS: Array<{
  id: MotionQuality;
  label: string;
  caption: string;
}> = [
  {id: 'auto', label: 'Auto Adaptive', caption: 'Full on desktop, lighter on mobile'},
  {id: 'full', label: 'Full Cinematic', caption: 'Parallax, 3D card tilt & reveals'},
  {id: 'lightweight', label: 'Lightweight', caption: 'Essential fades, lower GPU blur'},
  {id: 'reduced', label: 'Reduced', caption: 'Minimal transitions, zero parallax'},
];

const MODE_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  caption: string;
  icon: typeof Sun;
}> = [
  {
    id: 'light',
    label: 'Daylight Glass',
    caption: 'Crisp mist translucency',
    icon: Sun,
  },
  {
    id: 'dark',
    label: 'Midnight Horizon',
    caption: 'Deep nocturnal frosted glass',
    icon: Moon,
  },
  {
    id: 'system',
    label: 'System Auto',
    caption: 'Follows device preference',
    icon: Monitor,
  },
];

function ThemeModeMiniPreview({mode}: {mode: ThemeMode}) {
  if (mode === 'light') {
    return (
      <div
        className="h-16 rounded-xl overflow-hidden border border-slate-900/12 bg-gradient-to-br from-[#EAF1EE] via-[#DCE7E3] to-[#C8DBD5] p-2 flex gap-2"
        aria-hidden="true"
      >
        <div className="w-6 rounded-lg bg-white/75 border border-white/80 flex flex-col gap-1 p-1">
          <span className="h-1.5 rounded-full bg-amber-500/80" />
          <span className="h-1 rounded-full bg-slate-400/50" />
          <span className="h-1 rounded-full bg-slate-400/40" />
        </div>
        <div className="flex-1 flex flex-col gap-1.5">
          <div className="h-3.5 rounded-md bg-white/75 border border-white/80 w-2/3" />
          <div className="flex-1 grid grid-cols-2 gap-1.5">
            <div className="rounded-md bg-white/65 border border-white/75" />
            <div className="rounded-md bg-white/55 border border-white/70" />
          </div>
        </div>
      </div>
    );
  }
  if (mode === 'dark') {
    return (
      <div
        className="h-16 rounded-xl overflow-hidden border border-white/15 bg-gradient-to-br from-[#06181F] via-[#0C2630] to-[#081A22] p-2 flex gap-2"
        aria-hidden="true"
      >
        <div className="w-6 rounded-lg bg-white/10 border border-white/15 flex flex-col gap-1 p-1">
          <span className="h-1.5 rounded-full bg-amber-300/90" />
          <span className="h-1 rounded-full bg-white/30" />
          <span className="h-1 rounded-full bg-white/20" />
        </div>
        <div className="flex-1 flex flex-col gap-1.5">
          <div className="h-3.5 rounded-md bg-white/12 border border-white/15 w-2/3" />
          <div className="flex-1 grid grid-cols-2 gap-1.5">
            <div className="rounded-md bg-white/10 border border-white/15" />
            <div className="rounded-md bg-white/8 border border-white/12" />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div
      className="h-16 rounded-xl overflow-hidden border border-white/20 flex"
      aria-hidden="true"
    >
      <div className="w-1/2 bg-gradient-to-br from-[#EAF1EE] to-[#CBE0DA] p-2 flex flex-col gap-1.5">
        <div className="h-2.5 w-3/4 rounded bg-white/80" />
        <div className="flex-1 rounded bg-white/65 border border-white/80" />
      </div>
      <div className="w-1/2 bg-gradient-to-br from-[#071B24] to-[#11313D] p-2 flex flex-col gap-1.5">
        <div className="h-2.5 w-3/4 rounded bg-white/18" />
        <div className="flex-1 rounded bg-white/10 border border-white/15" />
      </div>
    </div>
  );
}

export function SettingsPage() {
  const {
    prefs,
    setMode,
    setPalette,
    setReducedMotion,
    setMotionQuality,
    setHighContrast,
    setEnable3D,
    resetTheme,
  } = useTheme();
  const {tier: resolvedMotionTier} = useMotionTier();
  const {locale, setLocale} = useLocale();

  const [notifications, setNotifications] = useState<{
    itineraryReminders: boolean;
    weatherAlerts: boolean;
    expenseUpdates: boolean;
  }>(() => {
    const defaults = {
      itineraryReminders: true,
      weatherAlerts: false,
      expenseUpdates: true,
    };
    if (typeof window === 'undefined') return defaults;
    try {
      const raw = readStorage('aevyra_notification_prefs_v1');
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<typeof defaults>;
      return {
        itineraryReminders:
          typeof parsed.itineraryReminders === 'boolean'
            ? parsed.itineraryReminders
            : defaults.itineraryReminders,
        weatherAlerts:
          typeof parsed.weatherAlerts === 'boolean'
            ? parsed.weatherAlerts
            : defaults.weatherAlerts,
        expenseUpdates:
          typeof parsed.expenseUpdates === 'boolean'
            ? parsed.expenseUpdates
            : defaults.expenseUpdates,
      };
    } catch {
      return defaults;
    }
  });

  useEffect(() => {
    try {
      writeStorage('aevyra_notification_prefs_v1', JSON.stringify(notifications));
    } catch {
      // ignore storage quota errors
    }
  }, [notifications]);

  return (
    <CinematicBackground variant="settings">
      <div className="min-w-0 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-20 lg:pb-12 space-y-6">
        <header aria-labelledby="settings-page-title" className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--glass-border-subtle)] pb-5">
          <div className="space-y-1.5">
            <p className="text-xs font-medium tracking-[0.14em] uppercase text-[var(--accent-text)]">
              Guest preferences stay local; authenticated sync uses Supabase when configured.
            </p>
            <h1 id="settings-page-title" className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)]">
              Settings &amp; Appearance
            </h1>
          </div>

          <button
            type="button"
            onClick={resetTheme}
            className="min-h-[44px] px-4 py-1.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--accent-text)] inline-flex items-center gap-1.5 self-start sm:self-auto transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Theme Defaults</span>
          </button>
        </header>
        <details className="p-4 aevyra-glass-inner rounded-2xl text-sm">
          <summary className="min-h-11 py-3 cursor-pointer font-semibold">Prepare feedback or a bug report</summary>
          <p>Omit account and private trip details. Download a copy to send to the project owner yourself.</p>
          <label className="block mt-3">What happened and what did you expect?
            <textarea id="feedback-draft" className="block w-full rounded-xl aevyra-glass-inner p-3 mt-2" rows={5} maxLength={3000}/>
          </label>
          <button type="button" className="min-h-11 px-4 mt-3 rounded-full aevyra-gold-btn" onClick={() => {
            const draft = document.querySelector<HTMLTextAreaElement>('#feedback-draft');
            if (!draft?.value.trim()) { draft?.focus(); return; }
            const url = URL.createObjectURL(new Blob([draft.value], {type: 'text/plain;charset=utf-8'}));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'Aevyra-feedback.txt';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}>Download draft</button>
        </details>

        {/* Visual Theme Mode Preview Cards */}
        <GlassPanel variant="surface" goldBorder className="p-5 sm:p-6 space-y-4 aevyra-card-glow">
          <div className="space-y-0.5">
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
              Color Mode
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Switch instantly between Light, Dark, or Automatic System mode across all surfaces.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {MODE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = prefs.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  aria-pressed={active}
                  className={`text-left rounded-2xl p-3.5 space-y-3 border transition-all cursor-pointer ${
                    prefs.reducedMotion ? '' : 'hover:-translate-y-0.5'
                  } ${
                    active
                      ? 'bg-[var(--surface-selected)] border-[var(--accent-primary)] shadow-[0_0_0_1px_var(--glass-gold-border)]'
                      : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-gold-border)]'
                  }`}
                >
                  <ThemeModeMiniPreview mode={opt.id} />
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                        <span className="truncate">{opt.label}</span>
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{opt.caption}</p>
                    </div>
                    {active && (
                      <span className="w-5 h-5 rounded-full aevyra-gold-btn flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </GlassPanel>

        {/* 5 Signature Palette Live Preview Cards */}
        <GlassPanel variant="surface" goldBorder className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Palette className="w-5 h-5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Signature Palette</span>
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Imperial Horizon is the default Aevyra identity; choose any of the 5 Indian
                landscape palettes anytime.
              </p>
            </div>
            <GlassBadge variant="accent">5 Palettes</GlassBadge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(Object.keys(THEME_PALETTES) as PaletteId[]).map((pid) => {
              const pal = THEME_PALETTES[pid];
              const active = prefs.palette === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => setPalette(pid)}
                  aria-pressed={active}
                  className={`group text-left rounded-2xl p-4 space-y-3 border transition-all duration-300 cursor-pointer ${
                    prefs.reducedMotion ? '' : 'hover:-translate-y-0.5'
                  } ${
                    active
                    ? 'bg-[var(--surface-selected)] border-[var(--accent-primary)] shadow-[0_0_0_1px_var(--glass-gold-border)] aevyra-card-glow'
                      : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-gold-border)]'
                  }`}
                >
                  {/* Live mini glass atmosphere preview */}
                  <div
                    className="relative h-12 rounded-xl overflow-hidden border border-white/18 flex items-center justify-between px-3"
                    style={{
                      background: `linear-gradient(135deg, ${pal.swatches[0]} 0%, ${pal.swatches[1]} 52%, ${pal.swatches[2]} 100%)`,
                    }}
                  >
                    <div
                      className="h-5 w-16 rounded-lg bg-white/20 backdrop-blur-md border border-white/28"
                      aria-hidden="true"
                    />
                    <div className="flex items-center gap-1">
                      {pal.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="w-3.5 h-3.5 rounded-full border border-white/35 shadow-sm"
                          style={{backgroundColor: hex}}
                          title={hex}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-[var(--text-primary)]">
                      {pal.name}
                    </span>
                    {active && <GlassBadge variant="accent">Active</GlassBadge>}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">{pal.subtitle}</p>
                </button>
              );
            })}
          </div>
        </GlassPanel>

        {/* Language & Localization */}
        <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-4">
          <div className="space-y-0.5">
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Globe className="w-5 h-5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Language &amp; Localization</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              English is default; Hindi and Telugu localization dictionaries are prepared for core
              UI labels.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                {code: 'en', label: 'English', native: 'Default'},
                {code: 'hi', label: 'हिन्दी', native: 'Hindi'},
                {code: 'te', label: 'తెలుగు', native: 'Telugu'},
              ] as Array<{code: LocaleCode; label: string; native: string}>
            ).map((lang) => (
              <button
                key={lang.code}
                type="button"
                aria-pressed={locale === lang.code}
                onClick={() => setLocale(lang.code)}
                className={`min-h-[48px] py-2.5 px-4 rounded-2xl text-xs font-semibold transition-all cursor-pointer flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                  locale === lang.code
                    ? 'aevyra-gold-btn'
                    : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
                }`}
              >
                <span>{lang.label}</span>
                <span className="text-[11px] opacity-80">{lang.native}</span>
              </button>
            ))}
          </div>
        </GlassPanel>

        {/* Accessibility & Performance */}
        <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] pb-2 flex items-center gap-2">
            <Sliders className="w-5 h-5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Accessibility &amp; Performance</span>
          </h2>

          <div className="py-3 border-b border-[var(--glass-border-subtle)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-sm font-medium block text-[var(--text-primary)]">
                  Motion Quality
                </span>
                <span className="text-xs text-[var(--text-muted)]">
                  Adapt cinematic transitions, parallax, 3D card tilt, and glass blur to your device.
                </span>
              </div>
              <GlassBadge variant="accent" className="capitalize">
                Active: {resolvedMotionTier}
              </GlassBadge>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" role="group" aria-label="Motion quality mode">
              {MOTION_QUALITY_OPTIONS.map((opt) => {
                const selectedQuality: MotionQuality = prefs.reducedMotion
                  ? 'reduced'
                  : prefs.motionQuality ?? 'auto';
                const active = selectedQuality === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMotionQuality(opt.id)}
                    className={`text-left rounded-xl p-3 border transition-colors cursor-pointer min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      active
                    ? 'bg-[var(--surface-selected)] border-[var(--accent-primary)] shadow-[0_0_0_1px_var(--glass-gold-border)]'
                        : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-gold-border)]'
                    }`}
                  >
                    <span className="text-xs font-semibold text-[var(--text-primary)] block">
                      {opt.label}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] leading-snug block mt-0.5">
                      {opt.caption}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 py-3 border-b border-[var(--glass-border-subtle)] cursor-pointer">
            <div>
              <span className="text-sm font-medium block text-[var(--text-primary)]">
                Reduce Motion
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                Disables parallax, 3D hover tilt, route animations, and 3D orbital movement.
              </span>
            </div>
            <input
              type="checkbox"
              checked={prefs.reducedMotion}
              onChange={(e) => setReducedMotion(e.target.checked)}
              className="w-5 h-5 accent-[var(--accent-primary)] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 py-3 border-b border-[var(--glass-border-subtle)] cursor-pointer">
            <div>
              <span className="text-sm font-medium block text-[var(--text-primary)]">
                High Contrast Borders
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                Increases structural glass edge contrast across cards and inputs.
              </span>
            </div>
            <input
              type="checkbox"
              checked={prefs.highContrast}
              onChange={(e) => setHighContrast(e.target.checked)}
              className="w-5 h-5 accent-[var(--accent-primary)] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 py-3 cursor-pointer">
            <div>
              <span className="text-sm font-medium block text-[var(--text-primary)]">
                Interactive 3D Himalayan Landscape
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                Turn off for the static photographic Himalayan backdrop on low-power devices.
              </span>
            </div>
            <input
              type="checkbox"
              checked={prefs.enable3D}
              onChange={(e) => setEnable3D(e.target.checked)}
              className="w-5 h-5 accent-[var(--accent-primary)] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
            />
          </label>
        </GlassPanel>

        {/* Notifications (Local Preferences) */}
        <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <div>
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Bell className="w-5 h-5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Notification Preferences</span>
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                These are browser-local preferences; push and email delivery are unavailable until a notification service is connected.
              </p>
            </div>
            <GlassBadge variant="neutral">Account &amp; preferences</GlassBadge>
          </div>

          {(
            [
              {key: 'itineraryReminders', label: 'Daily itinerary start reminders'},
              {key: 'weatherAlerts', label: 'Weather advisories (preference only)'},
              {key: 'expenseUpdates', label: 'Shared trip expense split updates'},
            ] as const
          ).map((item) => (
            <label
              key={item.key}
                className="flex items-center justify-between gap-4 py-3 border-b border-[var(--glass-border-subtle)] last:border-b-0 cursor-pointer focus-within:ring-2 focus-within:ring-[var(--border-focus)]"
            >
              <span className="text-sm text-[var(--text-primary)]">{item.label}</span>
              <input
                type="checkbox"
                checked={notifications[item.key]}
                onChange={(e) =>
                  setNotifications((prev) => ({...prev, [item.key]: e.target.checked}))
                }
                className="w-5 h-5 accent-[var(--accent-primary)] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              />
            </label>
          ))}
        </GlassPanel>

        {/* Account & Cloud Sync Readiness */}
        <GlassPanel variant="surface" className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl aevyra-glass-inner flex items-center justify-center text-[var(--accent-text)] shrink-0">
              <Cloud className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Local preferences and authenticated sync
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Guest trips, budgets, theme settings, and memories remain in this browser.
                Authenticated accounts can sync supported data through Supabase when configured.
              </p>
            </div>
          </div>
          <Link
            to="/login"
            className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap self-start sm:self-auto inline-flex items-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            Account Preview
          </Link>
        </GlassPanel>
      </div>
    </CinematicBackground>
  );
}
