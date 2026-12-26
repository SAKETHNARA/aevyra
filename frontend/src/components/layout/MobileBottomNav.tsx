import {NavLink} from 'react-router-dom';
import {motion} from 'motion/react';
import {Briefcase, Compass, Home, Map, User} from 'lucide-react';
import {useLocale} from '../../store/localeStore';
import {useMotionTier} from '../../motion';

export function MobileBottomNav() {
  const {t} = useLocale();
  const {isReduced} = useMotionTier();

  const items = [
    {to: '/dashboard', label: 'Dashboard', icon: Home, end: true},
    {to: '/explore', label: t.nav.explore, icon: Compass, end: false},
    {to: '/plan', label: 'Plan', icon: Map, end: false},
    {to: '/trips', label: t.nav.myTrips, icon: Briefcase, end: false},
    {to: '/profile', label: t.nav.profile, icon: User, end: false},
  ];

  return (
    <div className="md:hidden fixed left-3 right-3 bottom-safe-dock z-50 pointer-events-none">
      <nav
        className="pointer-events-auto max-w-md mx-auto rounded-[var(--radius-lg)] aevyra-glass-strong border border-[var(--glass-border-strong)] px-1.5 py-1.5 grid grid-cols-5 items-center shadow-[0_18px_42px_-14px_var(--glass-shadow)]"
        aria-label="Mobile Primary Navigation"
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className="relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-[var(--radius-md)] text-[10px] font-medium transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              {({isActive}) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId={isReduced ? undefined : 'aevyraMobileDockPill'}
                      transition={
                        isReduced
                          ? {duration: 0}
                          : {type: 'spring', stiffness: 400, damping: 32}
                      }
                      className="absolute inset-0.5 rounded-[var(--radius-md)] border"
                      style={{
                        backgroundColor: 'var(--sidebar-active-bg)',
                        borderColor: 'var(--sidebar-active-border)',
                        boxShadow: '0 0 18px -8px var(--gold-glow)',
                      }}
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    className={`relative z-10 w-[19px] h-[19px] transition-all duration-150 ${
                      isActive
                        ? 'text-[var(--accent-text)] scale-105'
                        : 'text-[var(--text-secondary)]'
                    }`}
                    strokeWidth={isActive ? 2.2 : 1.75}
                    aria-hidden="true"
                  />
                  <span
                    className={`relative z-10 truncate max-w-[60px] leading-none transition-colors ${
                      isActive
                        ? 'text-[var(--accent-text)] font-semibold'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {item.label}
                  </span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
