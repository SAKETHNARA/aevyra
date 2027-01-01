import {lazy, Suspense, useEffect, useState} from 'react';
import {BrowserRouter, Link, Route, Routes, useLocation} from 'react-router-dom';
import {ThemeProvider} from './store/themeStore';
import {WorkspaceScope} from './store/workspaceScope';
import {AuthProvider} from './store/authStore';
import {LocaleProvider} from './store/localeStore';
import {SavedProvider} from './store/savedStore';
import {ItineraryProvider} from './store/itineraryStore';
import {JourneyProvider} from './store/journeyStore';
import {CollaborationProvider} from './store/collaborationStore';
import {BudgetProvider} from './store/budgetStore';
import {PlaceInfoProvider} from './store/placeInfoStore';
import {AppShell} from './components/layout/AppShell';
import {
  AddToItineraryModal,
  ItineraryActionToast,
} from './components/itinerary/AddToItineraryModal';
import {CinematicBackground, GlassPanel, GlassSkeleton} from './components/glass';
import {HomePage} from './pages/HomePage';
import {DashboardPage} from './pages/DashboardPage';
import {ErrorBoundary} from './components/ui/ErrorBoundary';
import {GuestMigrationPrompt} from './components/auth/GuestMigrationPrompt';
import {AuthenticatedCloudSync} from './components/auth/AuthenticatedCloudSync';
import {RequireAuth} from './components/auth/RequireAuth';

const ExplorePage = lazy(() =>
  import('./pages/ExplorePage').then((m) => ({default: m.ExplorePage})),
);
const PlanTripPage = lazy(() =>
  import('./pages/PlanTripPage').then((m) => ({default: m.PlanTripPage})),
);
const MyTripsPage = lazy(() =>
  import('./pages/MyTripsPage').then((m) => ({default: m.MyTripsPage})),
);
const MemoriesPage = lazy(() =>
  import('./pages/MemoriesPage').then((m) => ({default: m.MemoriesPage})),
);
const ExpensesPage = lazy(() =>
  import('./pages/ExpensesPage').then((m) => ({default: m.ExpensesPage})),
);
const AssistantPage = lazy(() =>
  import('./pages/AssistantPage').then((m) => ({default: m.AssistantPage})),
);
const PoliciesPage = lazy(() => import('./pages/PoliciesPage'));
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({default: m.ProfilePage})),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({default: m.SettingsPage})),
);
const LoginPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({default: m.LoginPage})),
);
const RegisterPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({default: m.RegisterPage})),
);
const AuthCallbackPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({default: m.AuthCallbackPage})),
);
const PasswordResetPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({default: m.PasswordResetPage})),
);
const ActiveJourneyPage = lazy(() =>
  import('./pages/ActiveJourneyPage').then((m) => ({default: m.ActiveJourneyPage})),
);
const SurpriseMePage = lazy(() =>
  import('./pages/SurpriseMePage').then((m) => ({default: m.SurpriseMePage})),
);
const TripCollaborationPage = lazy(() =>
  import('./pages/TripCollaborationPage').then((m) => ({default: m.TripCollaborationPage})),
);

function ScrollToTop() {
  const {pathname} = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function GlassRouteFallback() {
  return (
    <CinematicBackground variant="home">
      <div
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-20 space-y-6"
        aria-busy="true"
        aria-label="Loading page"
      >
        <div className="space-y-3 max-w-md">
          <GlassSkeleton className="h-4 w-40" />
          <GlassSkeleton className="h-9 w-72" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <GlassSkeleton className="h-64 w-full" />
          <GlassSkeleton className="h-64 w-full" />
          <GlassSkeleton className="h-64 w-full hidden lg:block" />
        </div>
      </div>
    </CinematicBackground>
  );
}

function NotFoundPage() {
  return (
    <CinematicBackground variant="explore">
      <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center px-4 pt-6 pb-12">
        <GlassPanel
          variant="medium"
          goldBorder
          className="max-w-lg w-full rounded-3xl p-8 text-center space-y-4"
        >
          <p className="text-xs font-medium tracking-[0.16em] uppercase text-[var(--accent-text)]">
            404 · Uncharted Route
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]">
            Trail Not Found
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            The route you requested is not mapped yet. Return to Aevyra Home or Explore Indian
            destinations.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              to="/"
              className="aevyra-gold-btn min-h-[44px] inline-flex items-center px-5 py-2.5 rounded-full text-xs font-semibold"
            >
              Back to Home
            </Link>
            <Link
              to="/explore"
              className="min-h-[44px] inline-flex items-center px-5 py-2.5 rounded-full aevyra-glass-light hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-primary)] transition-colors"
            >
              Explore India
            </Link>
          </div>
        </GlassPanel>
      </div>
    </CinematicBackground>
  );
}

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <AuthProvider>
      <ThemeProvider>
        <LocaleProvider>
        <WorkspaceScope>
        <SavedProvider>
          <ItineraryProvider>
            <JourneyProvider>
              <CollaborationProvider>
                <BudgetProvider>
                  <BrowserRouter>
                  <PlaceInfoProvider>
                    <ScrollToTop />
                    {quotaExceeded && (
                      <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
                        <span>
                          Live map service is temporarily unavailable. Aevyra is using its curated Vector Map instead.
                        </span>
                      </div>
                    )}
                    <AppShell>
                      <ErrorBoundary fallback={<GlassRouteFallback />}>
                        <Suspense fallback={<GlassRouteFallback />}>
                          <Routes>
                          {/* Public routes */}
                          <Route path="/" element={<HomePage />} />
                          <Route path="/policies" element={<PoliciesPage />} />
                          <Route path="/login" element={<LoginPage />} />
                          <Route path="/register" element={<RegisterPage />} />
                          <Route path="/auth/callback" element={<AuthCallbackPage />} />
                          <Route path="/reset-password" element={<PasswordResetPage />} />

                          {/* Account-only protected platform routes */}
                          <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
                          <Route path="/explore" element={<RequireAuth><ExplorePage /></RequireAuth>} />
                          <Route path="/surprise" element={<RequireAuth><SurpriseMePage /></RequireAuth>} />
                          <Route path="/plan" element={<RequireAuth><PlanTripPage /></RequireAuth>} />
                          <Route path="/trips" element={<RequireAuth><MyTripsPage /></RequireAuth>} />
                          <Route path="/trips/:tripId/collaborate" element={<RequireAuth><TripCollaborationPage /></RequireAuth>} />
                          <Route path="/collaborate" element={<RequireAuth><TripCollaborationPage /></RequireAuth>} />
                          <Route path="/journey" element={<RequireAuth><ActiveJourneyPage /></RequireAuth>} />
                          <Route path="/journey/:tripId" element={<RequireAuth><ActiveJourneyPage /></RequireAuth>} />
                          <Route path="/memories" element={<RequireAuth><MemoriesPage /></RequireAuth>} />
                          <Route path="/expenses" element={<RequireAuth><ExpensesPage /></RequireAuth>} />
                          <Route path="/assistant" element={<RequireAuth><AssistantPage /></RequireAuth>} />
                          <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
                          <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
                          <Route path="*" element={<NotFoundPage />} />
                          </Routes>
                        </Suspense>
                      </ErrorBoundary>
                    </AppShell>
                    <GuestMigrationPrompt />
                    <AuthenticatedCloudSync />
                    <AddToItineraryModal />
                    <ItineraryActionToast />
                  </PlaceInfoProvider>
                  </BrowserRouter>
                </BudgetProvider>
              </CollaborationProvider>
            </JourneyProvider>
          </ItineraryProvider>
        </SavedProvider>
        </WorkspaceScope>
        </LocaleProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
