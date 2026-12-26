import {CinematicBackground} from '../components/glass';
import {TravelCommandBento} from '../components/dashboard/TravelCommandBento';
import {useLocale} from '../store/localeStore';

/** The unchanged Version 3 Travel Command Centre, separated from the public homepage. */
export function DashboardPage() {
  const {t} = useLocale();

  return (
    <CinematicBackground variant="home">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-12 space-y-7 sm:space-y-8 text-[var(--text-primary)]">
        <TravelCommandBento />

        <div className="rounded-[var(--radius-glass)] aevyra-glass-surface px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span>{t.sections.demoBanner}</span>
          <span className="text-[var(--accent-text)] font-semibold">
            Local Browser Workspace · Instant Theme &amp; Palette Sync Active
          </span>
        </div>
      </div>
    </CinematicBackground>
  );
}
