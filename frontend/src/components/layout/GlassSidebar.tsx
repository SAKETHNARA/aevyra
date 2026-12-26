import {useEffect, useMemo} from 'react';
import {Link, NavLink, useLocation} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Compass,
  CreditCard,
  Home,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Map,
  Monitor,
  Moon,
  Navigation,
  Play,
  Settings,
  Shuffle,
  Sparkles,
  Sun,
  User,
  Vote,
  X,
} from 'lucide-react';
import {AevyraLogo} from '../ui/AevyraLogo';
import {GlassTooltip} from '../glass';
import {THEME_PALETTES} from '../../themes/palettes';
import {useTheme} from '../../store/themeStore';
import {useLocale} from '../../store/localeStore';
import {useJourney} from '../../store/journeyStore';
import {useItineraryStops} from '../../store/itineraryStore';
import {useCollaboration} from '../../store/collaborationStore';
import {useAuth} from '../../store/authStore';
import {evaluatePollResults} from '../../services/supabase/collaborationContracts';
import {MOTION_SPRING, modalBackdrop, useMotionTier} from '../../motion';
import type {PaletteId, ThemeMode} from '../../types';

interface SidebarNavItem {
  to: string;
  label: string;
  icon: typeof Home;
  end?: boolean;
  matchPrefix?: string;
  badgeCount?: number;
}

interface SidebarSection {
  title: string;
  items: SidebarNavItem[];
}

function useSidebarSections(): SidebarSection[] {
  const {t} = useLocale();
  const {trips} = useItineraryStops();
  const {getWorkspace} = useCollaboration();
  const {activeJourneySession} = useJourney();

  const openPollsTotal = useMemo(
    () =>
      import.meta.env.VITE_ADVANCED_COLLABORATION !== 'true' ? 0 : trips.reduce((acc, trip) => {
        const ws = getWorkspace(trip.id);
        return (
          acc +
          ws.polls.filter(
            (p) => evaluatePollResults(p, ws.members.length).effectiveStatus === 'open',
          ).length
        );
      }, 0),
    [trips, getWorkspace],
  );

  return useMemo(
    () => [
      {
        title: 'Discover',
        items: [
          {to: '/dashboard', label: 'Dashboard', icon: Home, end: true},
          {to: '/explore', label: t.nav.explore, icon: Compass},
          {to: '/surprise', label: 'Surprise Me', icon: Shuffle},
        ],
      },
      {
        title: 'Plan & Travel',
        items: [
          {to: '/plan', label: t.nav.planTrip, icon: Map},
          {to: '/trips', label: t.nav.myTrips, icon: Briefcase, badgeCount: trips.filter(t => !t.isSampleDemo && !t.isArchived).length},
          {
            to: activeJourneySession
              ? `/journey/${encodeURIComponent(activeJourneySession.tripId)}`
              : '/journey',
            label: 'Active Journey',
            icon: Navigation,
            matchPrefix: '/journey',
          },
          {
            to: '/collaborate',
            label: 'Trip members',
            icon: Vote,
            matchPrefix: '/collaborate',
            badgeCount: import.meta.env.VITE_ADVANCED_COLLABORATION === 'true' && openPollsTotal > 0 ? openPollsTotal : undefined,
          },
        ],
      },
      {
        title: 'Archive & Tools',
        items: [
          {to: '/expenses', label: t.nav.expenses, icon: CreditCard},
          {to: '/memories', label: t.nav.memories, icon: ImageIcon},
          {to: '/assistant', label: t.nav.assistant, icon: Sparkles},
        ],
      },
      {
        title: 'Account',
        items: [
          {to: '/profile', label: t.nav.profile, icon: User},
          {to: '/settings', label: t.nav.settings, icon: Settings},
        ],
      },
    ],
    [t, trips, activeJourneySession, openPollsTotal],
  );
}

function isSidebarItemActive(pathname: string, item: SidebarNavItem): boolean {
  if (item.end) return pathname === item.to;
  if (item.matchPrefix === '/collaborate') {
    return pathname === '/collaborate' || pathname.includes('/collaborate');
  }
  if (item.to === '/trips' && pathname.includes('/collaborate')) {
    return false;
  }
  if (item.matchPrefix) {
    return pathname.startsWith(item.matchPrefix);
  }
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

export interface GlassSidebarProps {
  collapsed: boolean;
  isCompactViewport?: boolean;
  onToggleCollapse: () => void;
}

export function GlassSidebar({
  collapsed,
  isCompactViewport = false,
  onToggleCollapse,
}: GlassSidebarProps) {
  const location = useLocation();
  const {prefs, resolvedDark, setMode} = useTheme();
  const {isReduced} = useMotionTier();
  const {activeJourneySession} = useJourney();
  const {trips} = useItineraryStops();
  const sections = useSidebarSections();

  // On tablet viewports (md..lg), render the compact icon rail cleanly
  const isCompact = isCompactViewport || collapsed;

  const activeJourneyTrip = activeJourneySession
    ? trips.find((t) => t.id === activeJourneySession.tripId) ?? null
    : null;

  return (
    <aside
      id="aevyra-primary-sidebar"
      aria-label="Primary Workspace Navigation"
      className={`hidden md:flex fixed top-5 bottom-5 left-5 z-50 flex-col rounded-[var(--radius-xl)] aevyra-glass-sidebar text-[var(--text-primary)] transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[width] ${
        isCompact ? 'w-[76px]' : 'w-[252px]'
      }`}
    >
      {/* Top Brand Header & Desktop Collapse Toggle */}
      <div
        className={`flex items-center ${
          isCompact ? 'justify-center px-2.5' : 'justify-between px-4'
        } h-[66px] border-b border-[var(--glass-border-subtle)] shrink-0`}
      >
        <Link
          to="/"
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-xl shrink-0 py-1"
          aria-label="Aevyra Home"
        >
          <AevyraLogo size="sm" showWordmark={!isCompact} />
        </Link>

        {!isCompact && (
          <GlassTooltip label="Collapse sidebar" side="right" fullWidth={false}>
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded={!collapsed}
              aria-controls="aevyra-primary-sidebar"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="hidden lg:inline-flex min-h-[34px] min-w-[34px] rounded-[var(--radius-md)] bg-[var(--glass-light)] hover:bg-[var(--glass-hover)] border border-[var(--glass-border-subtle)] hover:border-[var(--glass-border-strong)] items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:scale-95 transition-all duration-150 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
          </GlassTooltip>
        )}
      </div>

      {/* Expand trigger on desktop when collapsed */}
      {collapsed && !isCompactViewport && (
        <div className="hidden lg:flex px-3 pt-3 justify-center shrink-0">
          <GlassTooltip label="Expand sidebar" side="right">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded={false}
              aria-controls="aevyra-primary-sidebar"
              aria-label="Expand sidebar"
              className="w-full min-h-[34px] rounded-[var(--radius-md)] bg-[var(--glass-light)] hover:bg-[var(--glass-hover)] border border-[var(--glass-border-subtle)] hover:border-[var(--glass-border-strong)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:scale-95 transition-all duration-150 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </GlassTooltip>
        </div>
      )}

      {/* Navigation Sections */}
      <nav
        aria-label="Workspace Sections"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain aevyra-no-scrollbar px-3 py-4 space-y-5"
      >
        {sections.map((section, sectionIdx) => (
          <div key={section.title} className="space-y-1.5">
            {!isCompact ? (
              <p className="px-3 pb-0.5 text-[11px] font-semibold tracking-wider uppercase text-[var(--text-muted)] select-none">
                {section.title}
              </p>
            ) : sectionIdx > 0 ? (
              <div
                className="mx-3 my-2.5 border-t border-[var(--glass-border-subtle)]"
                aria-hidden="true"
              />
            ) : null}

            <ul className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isSidebarItemActive(location.pathname, item);

                return (
                  <li key={item.to}>
                    <GlassTooltip label={item.label} side="right">
                      <NavLink
                        to={item.to}
                        end={item.end}
                        aria-current={active ? 'page' : undefined}
                        className={`relative group flex items-center ${
                          isCompact ? 'justify-center px-0' : 'justify-between px-3.5'
                        } min-h-[44px] w-full rounded-[var(--radius-md)] text-[13px] font-medium transition-all duration-200 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                          active
                            ? 'text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-light)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId={isReduced ? undefined : 'aevyraSidebarActivePill'}
                            transition={
                              isReduced ? {duration: 0} : MOTION_SPRING.sidebarPill
                            }
                            className="absolute inset-0 rounded-[var(--radius-md)] border"
                            style={{
                              backgroundColor: 'var(--sidebar-active-bg)',
                              borderColor: 'var(--sidebar-active-border)',
                              boxShadow:
                                '0 0 22px -10px var(--gold-glow), inset 0 1px 0 var(--glass-highlight)',
                            }}
                            aria-hidden="true"
                          >
                            <span
                              className="absolute left-1 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-full"
                              style={{
                                backgroundColor: 'var(--primary)',
                                boxShadow: '0 0 10px var(--gold-glow)',
                              }}
                            />
                          </motion.span>
                        )}

                        <span className="relative z-10 flex items-center gap-3 min-w-0">
                          <Icon
                            className={`w-[18px] h-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                              active
                                ? 'text-[var(--accent-text)]'
                                : 'text-[var(--text-muted)] group-hover:text-[var(--accent-text)]'
                            }`}
                            strokeWidth={active ? 2.15 : 1.75}
                            aria-hidden="true"
                          />
                          {!isCompact && (
                            <span className="truncate transition-opacity duration-200">
                              {item.label}
                            </span>
                          )}
                        </span>

                        {!isCompact && typeof item.badgeCount === 'number' && (
                          <span className="relative z-10 text-[11px] font-mono-tabular font-semibold text-[var(--accent-text)] shrink-0">
                            {item.badgeCount}
                          </span>
                        )}
                      </NavLink>
                    </GlassTooltip>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Bottom Active Journey Shortcut + Compact Appearance Controls */}
      <div className="p-2.5 border-t border-[var(--glass-border-subtle)] space-y-2 shrink-0">
        {activeJourneySession && activeJourneyTrip && (
          <GlassTooltip
            label={`Resume: ${activeJourneyTrip.title}`}
            side="right"
            enabled={isCompact}
          >
            <Link
              to={`/journey/${encodeURIComponent(activeJourneyTrip.id)}`}
              className={`w-full rounded-[var(--radius-md)] border border-[var(--sidebar-active-border)] bg-[var(--sidebar-active-bg)] hover:bg-[var(--glass-hover)] flex items-center ${
                isCompact ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
              } text-xs transition-all duration-150 active:scale-[0.98]`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Play className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                {!isCompact && (
                  <span className="truncate font-semibold text-[var(--text-primary)]">
                    {activeJourneyTrip.title}
                  </span>
                )}
              </span>
              {!isCompact && (
                <span className="text-[11px] font-mono-tabular text-[var(--accent-text)] shrink-0">
                  D{activeJourneySession.currentDayNumber}
                </span>
              )}
            </Link>
          </GlassTooltip>
        )}

        {!isCompact ? (
          <div
            role="group"
            aria-label="Appearance mode"
            className="grid grid-cols-3 gap-1 p-1 rounded-[var(--radius-md)] bg-[var(--glass-light)] border border-[var(--glass-border-subtle)]"
          >
            {(
              [
                {id: 'light', label: 'Light', Icon: Sun},
                {id: 'dark', label: 'Dark', Icon: Moon},
                {id: 'system', label: 'Auto', Icon: Monitor},
              ] as Array<{id: ThemeMode; label: string; Icon: typeof Sun}>
            ).map(({id, label, Icon}) => (
              <GlassTooltip key={id} label={`${label} appearance`} side="right">
                <button
                  type="button"
                  onClick={() => setMode(id)}
                  aria-pressed={prefs.mode === id}
                  className={`min-h-[32px] inline-flex items-center justify-center gap-1 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-all duration-150 active:scale-95 cursor-pointer ${
                    prefs.mode === id
                      ? 'aevyra-gold-btn'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              </GlassTooltip>
            ))}
          </div>
        ) : (
          <GlassTooltip
            label={`Switch to ${resolvedDark ? 'Light' : 'Dark'} mode`}
            side="right"
          >
            <button
              type="button"
              onClick={() => setMode(resolvedDark ? 'light' : 'dark')}
              aria-label={`Switch to ${resolvedDark ? 'Light' : 'Dark'} mode`}
              className="w-full min-h-[38px] rounded-[var(--radius-md)] bg-[var(--glass-light)] hover:bg-[var(--glass-hover)] border border-[var(--glass-border-subtle)] hover:border-[var(--glass-border-strong)] flex items-center justify-center text-[var(--accent-text)] active:scale-95 transition-all duration-150 cursor-pointer"
            >
              {prefs.mode === 'system' ? (
                <Monitor className="w-4 h-4" aria-hidden="true" />
              ) : resolvedDark ? (
                <Moon className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Sun className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </GlassTooltip>
        )}
      </div>
    </aside>
  );
}

export function MobileGlassDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const location = useLocation();
  const {prefs, setMode, setPalette} = useTheme();
  const {t} = useLocale();
  const {isReduced, transition} = useMotionTier();
  const {user, loading: authLoading, signOut} = useAuth();
  const sections = useSidebarSections();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={isReduced ? undefined : modalBackdrop}
          initial={isReduced ? false : 'hidden'}
          animate="visible"
          exit={isReduced ? undefined : 'exit'}
          className="fixed inset-0 z-[60] md:hidden bg-[var(--background)]/60 backdrop-blur-md flex"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Aevyra Navigation Drawer"
        >
          <motion.aside
            id="aevyra-mobile-drawer"
            initial={isReduced ? false : {x: -300}}
            animate={{x: 0}}
            exit={isReduced ? undefined : {x: -300}}
            transition={transition('layout')}
            onClick={(e) => e.stopPropagation()}
            className="w-[292px] max-w-[86vw] m-3 rounded-[var(--radius-lg)] aevyra-glass-strong border border-[var(--glass-border-strong)] text-[var(--text-primary)] flex flex-col overflow-hidden pb-safe"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 h-15 border-b border-[var(--glass-border-subtle)] shrink-0">
              <Link to="/" onClick={onClose} aria-label="Aevyra Home">
                <AevyraLogo size="sm" showWordmark />
              </Link>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close navigation drawer"
                className="min-h-[44px] min-w-[44px] rounded-[var(--radius-md)] bg-[var(--glass-light)] hover:bg-[var(--glass-hover)] border border-[var(--glass-border-subtle)] flex items-center justify-center active:scale-95 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* All 12 Navigation Routes */}
            <nav
              aria-label="Mobile Navigation Menu"
              className="flex-1 overflow-y-auto px-3 py-3 space-y-4"
            >
              {sections.map((section) => (
                <div key={section.title} className="space-y-1">
                  <p className="px-3 text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
                    {section.title}
                  </p>
                  <ul className="space-y-0.5">
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const active = isSidebarItemActive(location.pathname, item);
                      return (
                        <li key={item.to}>
                          <NavLink
                            to={item.to}
                            end={item.end}
                            onClick={onClose}
                            aria-current={active ? 'page' : undefined}
                            className={`flex items-center justify-between px-3 min-h-[44px] rounded-[var(--radius-md)] text-sm font-medium transition-colors ${
                              active
                                ? 'bg-[var(--sidebar-active-bg)] border border-[var(--sidebar-active-border)] text-[var(--text-primary)] font-semibold'
                                : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--glass-light)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <Icon
                                className={`w-4 h-4 shrink-0 ${
                                  active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {typeof item.badgeCount === 'number' && (
                              <span className="text-xs font-mono-tabular font-semibold text-[var(--accent-text)]">
                                {item.badgeCount}
                              </span>
                            )}
                          </NavLink>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>

            {/* Footer Appearance Mode + Quick Palette Swatches + Sign In */}
            <div className="p-3 border-t border-[var(--glass-border-subtle)] space-y-2.5 shrink-0">
              <div
                role="group"
                aria-label="Appearance mode"
                className="grid grid-cols-3 gap-1 p-1 rounded-[var(--radius-md)] bg-[var(--glass-light)] border border-[var(--glass-border-subtle)]"
              >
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
                    className={`min-h-[38px] inline-flex items-center justify-center gap-1 rounded-[var(--radius-sm)] text-xs font-semibold cursor-pointer transition-all ${
                      prefs.mode === id
                        ? 'aevyra-gold-btn'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-1.5 px-1">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">Palette</span>
                <div className="flex items-center gap-1.5" role="group" aria-label="Colour palette">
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
                        className={`w-8 h-8 rounded-full border-2 transition-transform active:scale-90 cursor-pointer ${
                          active
                            ? 'border-[var(--primary-light)] scale-110'
                            : 'border-white/25 opacity-80 hover:opacity-100'
                        }`}
                        style={{
                          background: `linear-gradient(135deg, ${pal.swatches[1]}, ${pal.swatches[2]})`,
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              {user ? (
                <button type="button" onClick={() => void signOut()} className="aevyra-gold-btn w-full min-h-[44px] rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2">
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              ) : (
                <Link to="/login" onClick={onClose} className="aevyra-gold-btn w-full min-h-[44px] rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2">
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{authLoading ? 'Checking…' : t.nav.login}</span>
                </Link>
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
