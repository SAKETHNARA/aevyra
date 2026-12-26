import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Link, useLocation, useNavigate} from 'react-router-dom';
import {
  Bell,
  Compass,
  Menu,
  Monitor,
  Moon,
  Palette,
  Play,
  Search,
  Sun,
  User,
  LogOut,
  Vote,
  X,
} from 'lucide-react';
import {AevyraLogo} from '../ui/AevyraLogo';
import {GlassDropdown, GlassNavigation} from '../glass';
import {THEME_PALETTES} from '../../themes/palettes';
import {useTheme} from '../../store/themeStore';
import {useLocale} from '../../store/localeStore';
import {useItineraryStops} from '../../store/itineraryStore';
import {useJourney} from '../../store/journeyStore';
import {useCollaboration} from '../../store/collaborationStore';
import {useAuth} from '../../store/authStore';
import {getAccountInitials} from '../../services/auth/authContracts';
import {evaluatePollResults} from '../../services/supabase/collaborationContracts';
import type {PaletteId, ThemeMode} from '../../types';

const ROUTE_META: Array<{match: (p: string) => boolean; title: string; section: string}> = [
  {match: (p) => p === '/dashboard', title: 'Travel Command Centre', section: 'Aevyra'},
  {match: (p) => p.startsWith('/explore'), title: 'Explore & Nearby Attractions', section: 'Discover'},
  {match: (p) => p.startsWith('/surprise'), title: 'Surprise Me Generator', section: 'Discover'},
  {match: (p) => p.startsWith('/plan'), title: 'Itinerary Builder', section: 'Plan & Travel'},
  {match: (p) => p.includes('/collaborate'), title: 'Trip members', section: 'Plan & Travel'},
  {match: (p) => p.startsWith('/trips'), title: 'My Trips', section: 'Plan & Travel'},
  {match: (p) => p.startsWith('/journey'), title: 'Active Journey Mode', section: 'Plan & Travel'},
  {match: (p) => p.startsWith('/expenses'), title: 'Budget Simulator & Ledger', section: 'Archive & Tools'},
  {match: (p) => p.startsWith('/memories'), title: 'Travel Memories', section: 'Archive & Tools'},
  {match: (p) => p.startsWith('/assistant'), title: 'AI Travel Assistant', section: 'Archive & Tools'},
  {match: (p) => p.startsWith('/profile'), title: 'Explorer Profile', section: 'Account'},
  {match: (p) => p.startsWith('/settings'), title: 'Appearance & Settings', section: 'Account'},
  {match: (p) => p.startsWith('/login'), title: 'Sign In', section: 'Account'},
  {match: (p) => p.startsWith('/register'), title: 'Create Account', section: 'Account'},
];

const INNER_ACTION_BTN =
  'rounded-xl bg-[var(--glass-light)] hover:bg-[var(--glass-hover)] border border-[var(--glass-border-subtle)] hover:border-[var(--glass-border-strong)] active:scale-95 transition-all duration-150 cursor-pointer';

export function Navbar({
  sidebarCollapsed = false,
  mobileDrawerOpen = false,
  onOpenMobileDrawer,
}: {
  sidebarCollapsed?: boolean;
  mobileDrawerOpen?: boolean;
  onOpenMobileDrawer?: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const isHome = location.pathname === '/';
  const isExplore = location.pathname === '/explore';
  const isProfile = location.pathname.startsWith('/profile');

  const [scrolled, setScrolled] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [themeOpen, setThemeOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const themeRef = useRef<HTMLDivElement>(null);
  const alertsRef = useRef<HTMLDivElement>(null);

  const {prefs, resolvedDark, setMode, setPalette} = useTheme();
  const {t} = useLocale();
  const {trips} = useItineraryStops();
  const {activeJourneySession} = useJourney();
  const {getWorkspace} = useCollaboration();
  const {loading: authLoading, user, displayName, signOut} = useAuth();
  const accountInitials = getAccountInitials(displayName, user?.email);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setThemeOpen(false);
    setAlertsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setThemeOpen(false);
      }
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setThemeOpen(false);
        setAlertsOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const routeInfo = useMemo(
    () =>
      ROUTE_META.find((r) => r.match(location.pathname)) ?? {
        title: 'Aevyra',
        section: 'Explore India',
      },
    [location.pathname],
  );

  // Real workspace notifications from persisted stores (zero fabricated telemetry)
  const notifications = useMemo(() => {
    const items: Array<{id: string; title: string; subtitle: string; to: string; kind: 'journey' | 'poll'}> = [];
    if (activeJourneySession) {
      const trip = trips.find((tr) => tr.id === activeJourneySession.tripId);
      if (trip) {
        items.push({
          id: `journey-${trip.id}`,
          title:
            activeJourneySession.state === 'paused'
              ? `Paused Journey · ${trip.title}`
              : `Active Journey · ${trip.title}`,
          subtitle: `Day ${activeJourneySession.currentDayNumber} ready to resume`,
          to: `/journey/${encodeURIComponent(trip.id)}`,
          kind: 'journey',
        });
      }
    }
    for (const trip of trips) {
      if (import.meta.env.VITE_ADVANCED_COLLABORATION !== 'true') break;
      const ws = getWorkspace(trip.id);
      const openPolls = ws.polls.filter(
        (p) => evaluatePollResults(p, ws.members.length).effectiveStatus === 'open',
      );
      if (openPolls.length > 0) {
        items.push({
          id: `polls-${trip.id}`,
          title: `${openPolls.length} open ${openPolls.length === 1 ? 'poll' : 'polls'} · ${trip.title}`,
          subtitle: openPolls[0].question,
          to: `/trips/${encodeURIComponent(trip.id)}/collaborate?tab=voting`,
          kind: 'poll',
        });
      }
    }
    return items.slice(0, 5);
  }, [activeJourneySession, trips, getWorkspace]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchTerm.trim();
    if (!cleaned) {
      navigate('/explore');
      return;
    }
    navigate(`/explore?q=${encodeURIComponent(cleaned)}`);
    setSearchTerm('');
  };

  const activePalette = THEME_PALETTES[prefs.palette];
  const isHeroFloat = isHome && !scrolled && resolvedDark;
  void sidebarCollapsed;
  void isExplore;

  return (
    <header className="sticky top-0 z-50 isolate bg-[var(--bg-canvas)]/82 backdrop-blur-xl pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-5 px-4 sm:px-6 lg:px-8 pointer-events-none">
      <GlassNavigation
        goldBorder={!isHeroFloat}
        className={`pointer-events-auto max-w-7xl mx-auto h-14 sm:h-[60px] px-3 sm:px-4 rounded-[var(--radius-xl)] flex items-center justify-between gap-2.5 sm:gap-4 transition-all duration-300 ${
          isHeroFloat
            ? 'text-white shadow-[0_14px_34px_-16px_var(--glass-shadow)]'
            : 'text-[var(--text-primary)] shadow-[0_18px_44px_-16px_var(--glass-shadow)]'
        }`}
      >
        {/* Left: Mobile drawer trigger + Brand (mobile) OR Contextual Route Title (tablet/desktop) */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Open navigation menu"
            aria-expanded={mobileDrawerOpen}
            aria-controls="aevyra-mobile-drawer"
            className={`md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 text-[var(--text-primary)] ${INNER_ACTION_BTN}`}
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>

          <Link
            to="/"
            className="md:hidden focus-visible:outline-none rounded-xl shrink-0"
            aria-label="Aevyra Home"
          >
            <AevyraLogo size="sm" showWordmark />
          </Link>

          <div className="hidden md:flex flex-col min-w-0">
            <span className="text-[11px] font-medium text-[var(--accent-text)] leading-none truncate">
              {routeInfo.section}
            </span>
            <span className="text-sm font-semibold text-[var(--text-primary)] leading-tight truncate mt-0.5 max-w-[180px] xl:max-w-[260px]">
              {routeInfo.title}
            </span>
          </div>
        </div>

        {/* Center: Translucent Quick Destination Search */}
        <form
          onSubmit={handleSearchSubmit}
          role="search"
          aria-label="Quick destination search"
          className="hidden sm:flex items-center gap-2 flex-1 max-w-md rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] hover:border-[var(--glass-border)] focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)]/25 px-3 h-10 transition-all duration-150"
        >
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Jaipur, Ladakh, Munnar, Hyderabad..."
            aria-label="Search Indian destinations"
            className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {searchTerm.length > 0 && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search query"
              className="w-5 h-5 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-hover)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </form>

        {/* Right: Notifications, Theme & Palette Controls, Account */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Quick Explore button on xs screens */}
          <Link
            to="/explore"
            aria-label="Search destinations"
            className={`sm:hidden min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] ${INNER_ACTION_BTN}`}
          >
            <Compass className="w-4 h-4" aria-hidden="true" />
          </Link>

          {/* Activity & Reminders Dropdown */}
          <div className="relative" ref={alertsRef}>
            <button
              type="button"
              onClick={() => {
                setAlertsOpen((prev) => !prev);
                setThemeOpen(false);
              }}
              aria-expanded={alertsOpen}
              aria-haspopup="menu"
              aria-label="Trip reminders"
              className={`relative min-h-[44px] min-w-[44px] md:min-h-[40px] md:min-w-[40px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] ${INNER_ACTION_BTN} ${
                alertsOpen ? 'border-[var(--sidebar-active-border)] bg-[var(--sidebar-active-bg)] text-[var(--text-primary)]' : ''
              }`}
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {notifications.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full aevyra-gold-btn text-[10px] font-mono-tabular font-bold flex items-center justify-center">
                  {notifications.length}
                </span>
              )}
            </button>

            <GlassDropdown
              open={alertsOpen}
              onClose={() => setAlertsOpen(false)}
              className="absolute right-0 mt-3 w-80 max-w-[calc(100vw-2rem)] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between px-1">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Trip Activity
                </p>
                <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                  {notifications.length} active
                </span>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] px-1 py-3">
                  No recent trip activity.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {notifications.map((item) => (
                    <Link
                      key={item.id}
                      to={item.to}
                      onClick={() => setAlertsOpen(false)}
                      className="flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-[var(--glass-hover)] border border-transparent hover:border-[var(--glass-border-subtle)] transition-colors"
                    >
                      <span className="w-7 h-7 rounded-lg bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] flex items-center justify-center text-[var(--accent-text)] shrink-0 mt-0.5">
                        {item.kind === 'journey' ? (
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Vote className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-[var(--text-primary)] truncate">
                          {item.title}
                        </span>
                        <span className="block text-[11px] text-[var(--text-muted)] line-clamp-1">
                          {item.subtitle}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </GlassDropdown>
          </div>

          {/* Theme & Palette Switcher Dropdown */}
          <div className="relative" ref={themeRef}>
            <button
              type="button"
              onClick={() => {
                setThemeOpen((prev) => !prev);
                setAlertsOpen(false);
              }}
              aria-expanded={themeOpen}
              aria-haspopup="menu"
              aria-label="Theme mode and colour palette"
              className={`min-h-[44px] md:min-h-[40px] px-2.5 sm:px-3 inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] ${INNER_ACTION_BTN} ${
                themeOpen ? 'border-[var(--sidebar-active-border)] bg-[var(--sidebar-active-bg)] text-[var(--text-primary)]' : ''
              }`}
            >
              <Palette className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                style={{backgroundColor: activePalette.swatches[2] ?? activePalette.swatches[1]}}
                aria-hidden="true"
              />
              <span className="hidden xl:inline truncate max-w-[116px]">
                {activePalette.name}
              </span>
            </button>

            <GlassDropdown
              open={themeOpen}
              onClose={() => setThemeOpen(false)}
              className="absolute right-0 mt-3 w-72 max-w-[calc(100vw-2rem)] p-3.5 space-y-3"
            >
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-[var(--text-muted)] block">
                  Appearance Mode
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border-subtle)]">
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
                      aria-pressed={prefs.mode === id}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer active:scale-95 ${
                        prefs.mode === id
                          ? 'aevyra-gold-btn'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-hover)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-[var(--text-muted)] block">
                  Colour Palette
                </span>
                <div className="space-y-1">
                  {(Object.keys(THEME_PALETTES) as PaletteId[]).map((pid) => {
                    const pal = THEME_PALETTES[pid];
                    const active = prefs.palette === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setPalette(pid)}
                        aria-pressed={active}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-all duration-150 cursor-pointer active:scale-[0.99] ${
                          active
                            ? 'bg-[var(--sidebar-active-bg)] border border-[var(--sidebar-active-border)] font-semibold text-[var(--text-primary)]'
                            : 'border border-transparent hover:bg-[var(--glass-hover)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className="truncate">{pal.name}</span>
                        <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                          {pal.swatches.slice(1, 4).map((hex) => (
                            <span
                              key={hex}
                              className="w-3 h-3 rounded-full border border-white/25"
                              style={{backgroundColor: hex}}
                            />
                          ))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </GlassDropdown>
          </div>

          {/* Profile Quick Link */}
          <Link
            to="/profile"
            aria-label="Explorer Profile"
            aria-current={isProfile ? 'page' : undefined}
            className={`hidden sm:inline-flex min-h-[40px] min-w-[40px] items-center justify-center ${INNER_ACTION_BTN} ${
              isProfile
                ? 'border-[var(--sidebar-active-border)] bg-[var(--sidebar-active-bg)] text-[var(--accent-text)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--accent-text)]'
            }`}
          >
            {authLoading ? <User className="w-4 h-4 animate-pulse" aria-hidden="true" /> : user ? <span className="text-xs font-semibold" aria-hidden="true">{accountInitials}</span> : <User className="w-4 h-4" aria-hidden="true" />}
          </Link>

          {/* Primary account action */}
          {user ? (
            <button type="button" onClick={() => void signOut()} className="hidden md:inline-flex aevyra-gold-btn min-h-[40px] items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-transform duration-150">
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          ) : (
            <Link to="/login" className="hidden md:inline-flex aevyra-gold-btn min-h-[40px] items-center px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-transform duration-150">
              {authLoading ? 'Checking…' : t.nav.login}
            </Link>
          )}
        </div>
      </GlassNavigation>
    </header>
  );
}
