import {Link, useLocation} from 'react-router-dom';
import {AevyraLogo} from '../ui/AevyraLogo';
import {useTheme} from '../../store/themeStore';
import {useLocale} from '../../store/localeStore';
import {THEME_PALETTES} from '../../themes/palettes';
import type {LocaleCode, PaletteId, ThemeMode} from '../../types';

export function Footer() {
  const location = useLocation();
  const {prefs, setMode, setPalette} = useTheme();
  const {locale, setLocale, t} = useLocale();

  const isEditorialFullFooter =
    location.pathname === '/' ||
    location.pathname === '/login' ||
    location.pathname === '/register';

  if (!isEditorialFullFooter) {
    return (
      <footer className="relative z-10 border-t border-[var(--glass-border-subtle)] aevyra-glass-surface text-[var(--text-primary)] pb-24 md:pb-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 text-xs">
          {/* Compact Brand & Copyright */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <Link to="/" className="shrink-0 focus-visible:outline-none rounded-lg">
              <AevyraLogo size="sm" showWordmark />
            </Link>
            <span className="text-[var(--text-muted)] hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="text-[var(--text-muted)]">
              © {new Date().getFullYear()} Aevyra · {t.tagline}
            </span>
          </div>

          {/* Streamlined Navigation Links */}
          <nav
            aria-label="Footer quick links"
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[var(--text-secondary)]"
          >
            <Link to="/explore" className="hover:text-[var(--accent-text)] transition-colors">
              {t.nav.explore}
            </Link>
            <Link to="/surprise" className="hover:text-[var(--accent-text)] transition-colors">
              Surprise Me
            </Link>
            <Link to="/plan" className="hover:text-[var(--accent-text)] transition-colors">
              {t.nav.planTrip}
            </Link>
            <Link to="/trips" className="hover:text-[var(--accent-text)] transition-colors">
              {t.nav.myTrips}
            </Link>
            <Link to="/expenses" className="hover:text-[var(--accent-text)] transition-colors">
              {t.nav.expenses}
            </Link>
            <Link to="/memories" className="hover:text-[var(--accent-text)] transition-colors">
              {t.nav.memories}
            </Link>
            <Link to="/settings" className="hover:text-[var(--accent-text)] transition-colors">
              {t.nav.settings}
            </Link>
          </nav>

          {/* Compact Appearance, Palette & Locale Controls */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Footer appearance mode"
              className="inline-flex items-center p-0.5 rounded-full bg-[var(--glass-light)] border border-[var(--glass-border-subtle)]"
            >
              {(['light', 'dark', 'system'] as ThemeMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  aria-pressed={prefs.mode === m}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize transition-all cursor-pointer ${
                    prefs.mode === m
                      ? 'aevyra-gold-btn'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {m === 'system' ? 'Auto' : m}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1" role="group" aria-label="Footer colour palette">
              {(Object.keys(THEME_PALETTES) as PaletteId[]).map((pid) => {
                const pal = THEME_PALETTES[pid];
                const active = prefs.palette === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => setPalette(pid)}
                    aria-label={`Select ${pal.name} palette`}
                    aria-pressed={active}
                    title={pal.name}
                    className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                      active
                        ? 'border-[var(--primary-light)] scale-115 ring-2 ring-[var(--focus-ring)]/40'
                        : 'border-white/25 opacity-75 hover:opacity-100'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${pal.swatches[1]}, ${pal.swatches[2]})`,
                    }}
                  />
                );
              })}
            </div>

            <label htmlFor="footer-compact-locale" className="sr-only">
              Language
            </label>
            <select
              id="footer-compact-locale"
              value={locale}
              onChange={(e) => setLocale(e.target.value as LocaleCode)}
              className="text-[11px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--glass-light)] hover:border-[var(--glass-border-strong)] px-2.5 py-1 text-[var(--text-primary)] [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)] transition-colors"
            >
              <option value="en">EN</option>
              <option value="hi">HI</option>
              <option value="te">TE</option>
            </select>
          </div>
        </div>
        <Link className="inline-flex min-h-11 items-center px-5 text-sm underline" to="/policies">Privacy, terms and data deletion</Link>
    </footer>
    );
  }

  return (
    <footer className="relative z-10 border-t border-[var(--glass-border-subtle)] aevyra-glass-medium text-[var(--text-primary)] pb-28 md:pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-9 sm:py-11 grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-10">
        <div className="md:col-span-5 space-y-3">
          <AevyraLogo size="md" showWordmark />
          <p className="text-sm font-medium text-[var(--accent-text)]">{t.tagline}</p>
          <p className="text-sm text-[var(--text-secondary)] max-w-sm leading-relaxed">
            An India-focused travel planning and discovery foundation crafted for clear itineraries,
            calm pacing, and shared journeys.
          </p>
        </div>

        <div className="md:col-span-3 space-y-3">
          <h2 className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            Platform
          </h2>
          <ul className="grid grid-cols-2 md:grid-cols-1 gap-y-2 gap-x-4 text-sm">
            <li>
              <Link to="/explore" className="hover:text-[var(--accent-text)] transition-colors">
                {t.nav.explore}
              </Link>
            </li>
            <li>
              <Link to="/surprise" className="hover:text-[var(--accent-text)] transition-colors">
                Surprise Me
              </Link>
            </li>
            <li>
              <Link to="/plan" className="hover:text-[var(--accent-text)] transition-colors">
                {t.nav.planTrip}
              </Link>
            </li>
            <li>
              <Link to="/trips" className="hover:text-[var(--accent-text)] transition-colors">
                {t.nav.myTrips}
              </Link>
            </li>
            <li>
              <Link to="/collaborate" className="hover:text-[var(--accent-text)] transition-colors">
                Trip members
              </Link>
            </li>
            <li>
              <Link to="/expenses" className="hover:text-[var(--accent-text)] transition-colors">
                {t.nav.expenses}
              </Link>
            </li>
            <li>
              <Link to="/memories" className="hover:text-[var(--accent-text)] transition-colors">
                {t.nav.memories}
              </Link>
            </li>
            <li>
              <Link to="/assistant" className="hover:text-[var(--accent-text)] transition-colors">
                {t.nav.assistant}
              </Link>
            </li>
          </ul>
        </div>

        <div className="md:col-span-4 space-y-4">
          <h2 className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            Appearance &amp; Language
          </h2>
          <div className="flex flex-wrap gap-2">
            {(['light', 'dark', 'system'] as ThemeMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                aria-pressed={prefs.mode === m}
                className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize border transition-all duration-150 active:scale-95 cursor-pointer ${
                  prefs.mode === m
                    ? 'aevyra-gold-btn border-transparent'
                    : 'border-[var(--glass-border-subtle)] bg-[var(--glass-light)] text-[var(--text-secondary)] hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {(Object.keys(THEME_PALETTES) as PaletteId[]).map((pid) => {
              const pal = THEME_PALETTES[pid];
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => setPalette(pid)}
                  aria-pressed={prefs.palette === pid}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all duration-150 active:scale-95 cursor-pointer ${
                    prefs.palette === pid
                      ? 'border-[var(--sidebar-active-border)] bg-[var(--sidebar-active-bg)] text-[var(--text-primary)] font-semibold'
                      : 'border-[var(--glass-border-subtle)] bg-[var(--glass-light)] text-[var(--text-muted)] hover:bg-[var(--glass-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20"
                    style={{backgroundColor: pal.swatches[2] ?? pal.swatches[1]}}
                    aria-hidden="true"
                  />
                  <span>{pal.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <label htmlFor="footer-locale" className="text-xs text-[var(--text-muted)]">
              Language:
            </label>
            <select
              id="footer-locale"
              value={locale}
              onChange={(e) => setLocale(e.target.value as LocaleCode)}
              className="text-xs rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--glass-light)] hover:border-[var(--glass-border-strong)] px-3 py-1.5 text-[var(--text-primary)] [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)] transition-colors"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="te">తెలుగు (Telugu)</option>
            </select>
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--glass-border-subtle)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span>© {new Date().getFullYear()} Aevyra — The Art of Exploring.</span>
          <span>Local browser workspace · Curated &amp; live-hydrated India travel data</span>
        </div>
      </div>
      <Link className="inline-flex min-h-11 items-center px-5 text-sm underline" to="/policies">Privacy, terms and data deletion</Link>
    </footer>
  );
}
