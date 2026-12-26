import {useEffect, useRef, useState} from 'react';
import {Link, NavLink, useLocation} from 'react-router-dom';
import {ChevronDown, Menu, Monitor, Moon, Sun, X} from 'lucide-react';
import {AevyraLogo} from '../ui/AevyraLogo';
import {GlassDropdown, GlassNavigation} from '../glass';
import {THEME_PALETTES} from '../../themes/palettes';
import {useTheme} from '../../store/themeStore';
import {useLocale} from '../../store/localeStore';
import type {PaletteId, ThemeMode} from '../../types';

export function Navbar() {
  const location = useLocation();
  const isHome = location.pathname === '/';
  const [scrolled, setScrolled] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const {prefs, resolvedDark, setMode, setPalette} = useTheme();
  const {t} = useLocale();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 32);
    onScroll();
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMoreOpen(false);
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const isExplore = location.pathname === '/explore';
  const isHeroFloat = isHome && !scrolled;
  const useDarkHeroText = isHeroFloat && resolvedDark;

  const navLinkClass = ({isActive}: {isActive: boolean}) =>
    `whitespace-nowrap shrink-0 text-sm font-medium transition-colors py-1 border-b ${
      isActive
        ? useDarkHeroText
          ? 'text-[var(--hero-text)] border-[var(--accent-text)]'
          : 'text-[var(--text-primary)] border-[var(--accent-primary)] font-semibold'
        : useDarkHeroText
          ? 'text-[var(--hero-text)]/82 border-transparent hover:text-[var(--hero-text)] hover:border-[var(--accent-text)]/60'
          : 'text-[var(--text-secondary)] border-transparent hover:text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
    }`;

  return (
    <header
      className={`${
        isExplore ? 'relative' : 'fixed'
      } top-[max(0.625rem,env(safe-area-inset-top))] sm:top-4 left-0 right-0 z-40 px-3 sm:px-6 pointer-events-none`}
    >
      <GlassNavigation
        goldBorder={!useDarkHeroText}
        className={`pointer-events-auto max-w-6xl mx-auto h-12 sm:h-14 md:h-[58px] px-3.5 sm:px-6 flex items-center justify-between gap-4 md:gap-8 transition-all duration-300 ${
          useDarkHeroText
            ? 'text-[var(--hero-text)]'
            : 'text-[var(--text-primary)] shadow-[0_14px_38px_-14px_var(--glass-shadow)]'
        }`}
      >
        {/* Zone 1: Single-line metallic gold brand lockup */}
        <Link
          to="/"
          className="focus-visible:outline-none rounded-full shrink-0"
          aria-label="Aevyra Home"
        >
          <AevyraLogo size="md" showWordmark />
        </Link>

        {/* Zone 2: Concise single-line desktop nav links */}
        <nav className="hidden md:flex items-center gap-6 lg:gap-7" aria-label="Primary Navigation">
          <NavLink to="/" end className={navLinkClass}>
            {t.nav.home}
          </NavLink>
          <NavLink to="/explore" className={navLinkClass}>
            {t.nav.explore}
          </NavLink>
          <NavLink to="/plan" className={navLinkClass}>
            {t.nav.planTrip}
          </NavLink>
          <NavLink to="/trips" className={navLinkClass}>
            {t.nav.myTrips}
          </NavLink>

          <div className="relative" ref={moreRef}>
            <button
              type="button"
              onClick={() => setMoreOpen((prev) => !prev)}
              aria-expanded={moreOpen}
              className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 text-sm font-medium py-1 transition-colors cursor-pointer ${
                useDarkHeroText
                  ? 'text-[var(--hero-text)]/82 hover:text-[var(--hero-text)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>{t.nav.more}</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-150 ${moreOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            <GlassDropdown
              open={moreOpen}
              onClose={() => setMoreOpen(false)}
              className="absolute right-0 mt-4 w-64 py-2"
            >
              <Link
                to="/memories"
                role="menuitem"
                className="block px-4 py-2.5 text-sm hover:bg-[var(--glass-light)] transition-colors"
              >
                {t.nav.memories}
              </Link>
              <Link
                to="/expenses"
                role="menuitem"
                className="block px-4 py-2.5 text-sm hover:bg-[var(--glass-light)] transition-colors"
              >
                {t.nav.expenses}
              </Link>
              <Link
                to="/assistant"
                role="menuitem"
                className="block px-4 py-2.5 text-sm hover:bg-[var(--glass-light)] transition-colors"
              >
                {t.nav.assistant}
              </Link>
              <Link
                to="/profile"
                role="menuitem"
                className="block px-4 py-2.5 text-sm hover:bg-[var(--glass-light)] transition-colors"
              >
                {t.nav.profile}
              </Link>
              <Link
                to="/settings"
                role="menuitem"
                className="block px-4 py-2.5 text-sm hover:bg-[var(--glass-light)] transition-colors"
              >
                {t.nav.settings}
              </Link>
              <div className="my-2 border-t border-[var(--glass-border)]" />
              <div className="px-4 py-1.5 space-y-2.5">
                <span className="text-[11px] font-semibold text-[var(--text-muted)] block">
                  Appearance & Theme
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border)]">
                  {(
                    [
                      {id: 'light', label: 'Light', Icon: Sun},
                      {id: 'dark', label: 'Dark', Icon: Moon},
                      {id: 'system', label: 'Auto', Icon: Monitor},
                    ] as Array<{id: ThemeMode; label: string; Icon: typeof Sun}>
                  ).map(({id, label, Icon}) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMode(id)}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        prefs.mode === id
                          ? 'aevyra-gold-btn'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                      aria-pressed={prefs.mode === id}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-xs text-[var(--text-muted)]">Palette</span>
                  <div className="flex items-center gap-1.5" role="group" aria-label="Quick palette switcher">
                    {(Object.keys(THEME_PALETTES) as PaletteId[]).map((pid) => {
                      const pal = THEME_PALETTES[pid];
                      const active = prefs.palette === pid;
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => setPalette(pid)}
                          title={pal.name}
                          aria-label={`Select ${pal.name} palette`}
                          aria-pressed={active}
                          className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                            active
                              ? 'ring-2 ring-[var(--accent-primary)] ring-offset-1 ring-offset-transparent scale-110'
                              : 'border-[var(--glass-border)] hover:scale-105'
                          }`}
                          style={{backgroundColor: pal.swatches[3]}}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            </GlassDropdown>
          </div>
        </nav>

        {/* Zone 3: Single luminous gold-gradient primary action on desktop */}
        <div className="hidden md:flex items-center shrink-0">
          <Link
            to="/login"
            className="aevyra-gold-btn px-5 py-2 rounded-full text-sm font-semibold whitespace-nowrap shrink-0"
          >
            {t.nav.login}
          </Link>
        </div>

        {/* Mobile glass menu trigger */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full cursor-pointer"
          aria-label={mobileMenuOpen ? 'Close menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </GlassNavigation>

      {/* Mobile slide-down transparent glass panel */}
      {mobileMenuOpen && (
        <div className="pointer-events-auto md:hidden mt-2 max-w-6xl mx-auto rounded-2xl aevyra-glass-strong border-[var(--glass-gold-border)] text-[var(--text-primary)] px-4 py-4 space-y-3 shadow-2xl">
          <div className="grid grid-cols-2 gap-1.5 pb-3 border-b border-[var(--glass-border)]">
            <Link to="/memories" className="px-3 py-2.5 rounded-xl text-sm font-medium hover:bg-[var(--glass-light)]">
              {t.nav.memories}
            </Link>
            <Link to="/expenses" className="px-3 py-2.5 rounded-xl text-sm font-medium hover:bg-[var(--glass-light)]">
              {t.nav.expenses}
            </Link>
            <Link to="/assistant" className="px-3 py-2.5 rounded-xl text-sm font-medium hover:bg-[var(--glass-light)]">
              {t.nav.assistant}
            </Link>
            <Link to="/settings" className="px-3 py-2.5 rounded-xl text-sm font-medium hover:bg-[var(--glass-light)]">
              {t.nav.settings}
            </Link>
            <Link to="/login" className="px-3 py-2.5 rounded-xl text-sm font-medium hover:bg-[var(--glass-light)]">
              {t.nav.login}
            </Link>
            <Link to="/register" className="px-3 py-2.5 rounded-xl text-sm font-medium hover:bg-[var(--glass-light)]">
              {t.nav.register}
            </Link>
          </div>
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border)]">
              {(
                [
                  {id: 'light', label: 'Light', Icon: Sun},
                  {id: 'dark', label: 'Dark', Icon: Moon},
                  {id: 'system', label: 'System', Icon: Monitor},
                ] as Array<{id: ThemeMode; label: string; Icon: typeof Sun}>
              ).map(({id, label, Icon}) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMode(id)}
                  aria-pressed={prefs.mode === id}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium cursor-pointer ${
                    prefs.mode === id ? 'aevyra-gold-btn' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-xs text-[var(--text-muted)]">
                Palette: {THEME_PALETTES[prefs.palette].name}
              </span>
              <div className="flex items-center gap-2">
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
                      className={`w-6 h-6 rounded-full border cursor-pointer ${
                        active
                          ? 'ring-2 ring-[var(--accent-primary)] ring-offset-1 ring-offset-transparent'
                          : 'border-[var(--glass-border)]'
                      }`}
                      style={{backgroundColor: pal.swatches[3]}}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
