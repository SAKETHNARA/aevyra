import React, {useEffect, useMemo, useState} from 'react';
import {Link, useLocation, useNavigate} from 'react-router-dom';
import {Compass, Eye, EyeOff, Info, MapPin, ShieldCheck, Wallet} from 'lucide-react';
import {AevyraLogo} from '../components/ui/AevyraLogo';
import {DestinationMedia} from '../components/ui/DestinationMedia';
import {HERO_HIMALAYAS_IMAGE, SAMPLE_DESTINATIONS} from '../data/destinations';
import {getSupabaseStatus} from '../services/supabase/client';
import {getAuthRedirect} from '../services/auth/authContracts';
import {useAuth} from '../store/authStore';
import {CinematicBackground, GLASS_INPUT_CLASS, GlassBadge} from '../components/glass';

const AUTH_HIGHLIGHTS = [
  {
    icon: Compass,
    title: 'Curated India Itineraries',
    desc: 'Build day-by-day mountain, heritage, and coastal routes.',
  },
  {
    icon: Wallet,
    title: 'Intelligent INR Budgets',
    desc: '11-category trip cost simulator with equal group splits.',
  },
  {
    icon: ShieldCheck,
    title: 'Local-First Privacy',
    desc: 'Explore freely, then securely sync your account with Supabase.',
  },
];

function AuthSplitShell({
  mode,
  heroImageUrl,
  heroAlt,
  heroLocationLabel,
  heroHeadline,
  heroSubline,
  children,
}: {
  mode: 'login' | 'register';
  heroImageUrl: string;
  heroAlt: string;
  heroLocationLabel: string;
  heroHeadline: string;
  heroSubline: string;
  children: React.ReactNode;
}) {
  return (
    <CinematicBackground variant="auth">
      <div className="min-h-[calc(100vh-7.5rem)] flex items-center justify-center px-4 sm:px-6 pt-4 pb-16 lg:pb-12">
        <div className="w-full max-w-5xl rounded-[var(--radius-xl)] overflow-hidden aevyra-glass-surface aevyra-card-glow border border-[var(--glass-gold-border)] grid grid-cols-1 lg:grid-cols-12 shadow-2xl">
          {/* Cinematic Indian Travel Photography Panel */}
          <div className="lg:col-span-6 relative min-h-[210px] sm:min-h-[250px] lg:min-h-[580px] flex flex-col justify-between p-6 sm:p-8 bg-slate-950 overflow-hidden">
            <div className="absolute inset-0">
              <DestinationMedia
                imageUrl={heroImageUrl}
                illustrationVariant={mode === 'login' ? 'rishikesh' : 'udaipur'}
                alt={heroAlt}
                className="w-full h-full object-cover"
              />
            </div>
            <div
              className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/42 to-slate-950/45 pointer-events-none"
              aria-hidden="true"
            />
            <div
              className="absolute inset-0 bg-gradient-to-r from-slate-950/45 via-transparent to-transparent pointer-events-none"
              aria-hidden="true"
            />

            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/50 backdrop-blur-md border border-white/20 text-[11px] font-medium text-white/95">
                <MapPin className="w-3.5 h-3.5 text-[var(--accent-earth)]" aria-hidden="true" />
                <span>{heroLocationLabel}</span>
              </span>
              <span className="text-[11px] font-medium tracking-[0.14em] uppercase text-[var(--hero-text)]/80">
                The Art of Exploring.
              </span>
            </div>

            <div className="relative z-10 space-y-5 mt-8 lg:mt-0">
              <div className="space-y-2">
                <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-[var(--hero-text)] leading-tight drop-shadow-[0_2px_12px_rgba(2,10,18,0.65)]">
                  {heroHeadline}
                </h2>
                <p className="text-xs sm:text-sm text-[var(--hero-text)]/85 leading-relaxed max-w-md">
                  {heroSubline}
                </p>
              </div>

              <div className="hidden lg:grid grid-cols-1 gap-2.5 pt-2">
                {AUTH_HIGHLIGHTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="rounded-2xl bg-slate-950/48 backdrop-blur-md border border-white/16 p-3 flex items-start gap-3 text-[var(--hero-text)]"
                    >
                      <span className="w-8 h-8 rounded-xl bg-white/12 border border-white/18 flex items-center justify-center text-[var(--primary-light)] shrink-0">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--hero-text)]">{item.title}</p>
                        <p className="text-[11px] text-[var(--hero-text)]/75 leading-snug">{item.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Crystal-Frosted Form Panel */}
          <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
            {children}
          </div>
        </div>
      </div>
    </CinematicBackground>
  );
}

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [feedback, setFeedback] = useState<{tone: 'error' | 'info'; text: string} | null>(null);
  const supabaseStatus = useMemo(() => getSupabaseStatus(), []);
  const location = useLocation();
  const navigate = useNavigate();
  const {loading, user, signIn, signInWithGoogle, requestPasswordReset} = useAuth();

  useEffect(() => {
    if (!loading && user) {
      const requested = new URLSearchParams(location.search).get('redirect');
      const destination = getAuthRedirect(requested);
      navigate(destination, {replace: true});
    }
  }, [loading, location.search, navigate, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !password.trim()) {
      setFeedback({
        tone: 'error',
        text: 'Please enter both email and password.',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFeedback({
        tone: 'error',
        text: 'Please enter a valid email address.',
      });
      return;
    }
    const result = await signIn(cleanEmail, password);
    setFeedback({tone: result.ok ? 'info' : 'error', text: result.message});
    if (result.ok) {
      setPassword('');
      const requested = new URLSearchParams(location.search).get('redirect');
      const destination = getAuthRedirect(requested);
      navigate(destination, {replace: true});
    }
  };

  return (
    <AuthSplitShell
      mode="login"
      heroImageUrl={HERO_HIMALAYAS_IMAGE}
      heroAlt="Himalayan peaks at golden hour"
      heroLocationLabel="Himalayan Horizon · India"
      heroHeadline="Return to your journeys across India."
      heroSubline="Continue crafting itineraries, comparing group budgets, and archiving road-trip memories."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Link to="/" aria-label="Return to Aevyra homepage" className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">
              <AevyraLogo size="md" showWordmark />
            </Link>
            <GlassBadge variant="neutral">Supabase Auth</GlassBadge>
          </div>
          <h1 className="font-display text-3xl font-semibold pt-2 text-[var(--text-primary)]">
            Sign in to Aevyra
          </h1>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            {supabaseStatus.phaseNote}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="text-xs font-semibold block text-[var(--text-secondary)]"
            >
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="explorer@example.com"
              required
              aria-required="true"
              className={`${GLASS_INPUT_CLASS} min-h-[44px]`}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="text-xs font-semibold block text-[var(--text-secondary)]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                aria-required="true"
                className={`${GLASS_INPUT_CLASS} min-h-[44px] pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="aevyra-gold-btn w-full min-h-[46px] py-2.5 px-4 rounded-full text-sm font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            {loading ? 'Checking session…' : 'Sign In'}
          </button>
        </form>

        <button type="button" onClick={async () => { const result = await requestPasswordReset(email.trim()); setFeedback({tone: result.ok ? 'info' : 'error', text: result.message}); }} className="text-left text-[11px] text-[var(--accent-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]" disabled={!email.trim()}>
          Forgot password? Send a recovery email
        </button>

        <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
          <span className="border-t border-[var(--glass-border-subtle)] flex-1" />
          <span className="shrink-0">or</span>
          <span className="border-t border-[var(--glass-border-subtle)] flex-1" />
        </div>

        <button
          type="button"
          disabled={googleLoading}
          onClick={async () => {
            setGoogleLoading(true);
            const requested = new URLSearchParams(location.search).get('redirect');
            const result = await signInWithGoogle(requested);
            setFeedback({tone: result.ok ? 'info' : 'error', text: result.message});
            if (!result.ok) setGoogleLoading(false);
          }}
          className="w-full min-h-[44px] py-2.5 px-4 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-gold-border)] text-sm font-medium text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
        >
          {googleLoading ? 'Connecting to Google…' : 'Continue with Google'}
        </button>

        {feedback && (
          <div
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`rounded-xl p-3.5 flex items-start gap-2.5 text-xs border ${
              feedback.tone === 'error'
                ? 'border-red-400/50 bg-red-500/10 text-red-700 dark:text-red-300'
                : 'border-[var(--glass-gold-border)] aevyra-glass-gold text-[var(--text-primary)]'
            }`}
          >
            <Info
              className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border-subtle)] text-xs text-[var(--text-muted)]">
          <span>
            New to Aevyra?{' '}
            <Link to="/register" className="font-semibold text-[var(--accent-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">
              Create an account
            </Link>
          </span>
          <Link to="/" className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">
            Continue as Guest →
          </Link>
        </div>
      </div>
    </AuthSplitShell>
  );
}

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [feedback, setFeedback] = useState<{tone: 'error' | 'info'; text: string} | null>(null);
  const navigate = useNavigate();
  const {signUp, signInWithGoogle, user, loading} = useAuth();

  useEffect(() => {
    if (!loading && user) navigate('/dashboard', {replace: true});
  }, [loading, navigate, user]);

  const registerHero = useMemo(
    () => SAMPLE_DESTINATIONS.find((d) => d.id === 'ladakh')?.imageUrl ?? HERO_HIMALAYAS_IMAGE,
    [],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!name.trim() || !cleanEmail || password.length < 6) {
      setFeedback({
        tone: 'error',
        text: 'Enter your name, email, and a password of at least 6 characters.',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFeedback({
        tone: 'error',
        text: 'Please enter a valid email address.',
      });
      return;
    }
    const result = await signUp(name, cleanEmail, password);
    setFeedback({tone: result.ok ? 'info' : 'error', text: result.message});
  };

  return (
    <AuthSplitShell
      mode="register"
      heroImageUrl={registerHero}
      heroAlt="Pangong Tso glacial lake in Ladakh"
      heroLocationLabel="Pangong Tso · Ladakh"
      heroHeadline="Begin your next Indian expedition."
      heroSubline="Plan solo escapes or collaborative group adventures with transparent INR budgeting and offline-ready guides."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Link to="/" aria-label="Return to Aevyra homepage" className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">
              <AevyraLogo size="md" showWordmark />
            </Link>
            <GlassBadge variant="neutral">Supabase Auth</GlassBadge>
          </div>
          <h1 className="font-display text-3xl font-semibold pt-2 text-[var(--text-primary)]">
            Create Explorer Account
          </h1>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Create a secure account with email confirmation and cloud sync.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="reg-name"
              className="text-xs font-semibold block text-[var(--text-secondary)]"
            >
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ananya Sharma"
              required
              aria-required="true"
              className={`${GLASS_INPUT_CLASS} min-h-[44px]`}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-email"
              className="text-xs font-semibold block text-[var(--text-secondary)]"
            >
              Email Address
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="explorer@example.com"
              required
              aria-required="true"
              className={`${GLASS_INPUT_CLASS} min-h-[44px]`}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-password"
              className="text-xs font-semibold block text-[var(--text-secondary)]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                required
                aria-required="true"
                minLength={6}
                className={`${GLASS_INPUT_CLASS} min-h-[44px] pr-12`}
              />
          <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="aevyra-gold-btn w-full min-h-[46px] py-2.5 px-4 rounded-full text-sm font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            Create Account
          </button>
        </form>

        <button
          type="button"
          disabled={googleLoading}
          onClick={async () => {
            setGoogleLoading(true);
            const result = await signInWithGoogle('/dashboard');
            setFeedback({tone: result.ok ? 'info' : 'error', text: result.message});
            if (!result.ok) setGoogleLoading(false);
          }}
          className="w-full min-h-[44px] py-2.5 px-4 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-gold-border)] text-sm font-medium text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
        >
          {googleLoading ? 'Connecting to Google…' : 'Continue with Google'}
        </button>

        {feedback && (
          <div
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`rounded-xl p-3.5 flex items-start gap-2.5 text-xs border ${
              feedback.tone === 'error'
                ? 'border-red-400/50 bg-red-500/10 text-red-700 dark:text-red-300'
                : 'border-[var(--glass-gold-border)] aevyra-glass-gold text-[var(--text-primary)]'
            }`}
          >
            <Info
              className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border-subtle)] text-xs text-[var(--text-muted)]">
          <span>
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-[var(--accent-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">
              Sign in
            </Link>
          </span>
          <Link to="/" className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">
            Continue as Guest →
          </Link>
        </div>
      </div>
    </AuthSplitShell>
  );
}

export function AuthCallbackPage() {
  const {loading, user} = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const oauthError = new URLSearchParams(location.search).get('error_description') ?? new URLSearchParams(location.search).get('error');
  useEffect(() => {
    if (!loading && user) {
      const requested = new URLSearchParams(location.search).get('redirect');
      navigate(getAuthRedirect(requested), {replace: true});
    }
  }, [loading, location.search, navigate, user]);
  return (
    <AuthSplitShell mode="login" heroImageUrl={HERO_HIMALAYAS_IMAGE} heroAlt="Himalayan peaks" heroLocationLabel="Aevyra Auth" heroHeadline="Confirming your account." heroSubline="Your secure Supabase session is being restored.">
      <div className="space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{loading ? 'Signing you in…' : user ? 'Account confirmed' : 'Google sign-in could not be completed'}</h1>
        <p className="text-sm text-[var(--text-secondary)]">{user ? 'Your account is ready. Continue exploring Aevyra.' : oauthError ?? 'The authentication response did not contain an active session. Please try again.'}</p>
        <Link to={user ? '/dashboard' : '/login'} className="aevyra-gold-btn min-h-[44px] inline-flex items-center justify-center px-5 rounded-full text-sm font-semibold">{user ? 'Open Dashboard' : 'Return to Sign In'}</Link>
      </div>
    </AuthSplitShell>
  );
}

export function PasswordResetPage() {
  const {updatePassword} = useAuth();
  const [password, setPassword] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  return (
    <AuthSplitShell mode="login" heroImageUrl={HERO_HIMALAYAS_IMAGE} heroAlt="Himalayan peaks" heroLocationLabel="Aevyra Recovery" heroHeadline="Set a new password." heroSubline="Use a private password for your Aevyra account.">
      <form className="space-y-4" onSubmit={async (event) => { event.preventDefault(); if (password.length < 6) { setFeedback('Use at least 6 characters.'); return; } const result = await updatePassword(password); setFeedback(result.message); if (result.ok) setPassword(''); }}>
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">Reset password</h1>
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={6} required placeholder="New password" className={`${GLASS_INPUT_CLASS} min-h-[44px]`} />
        <button type="submit" className="aevyra-gold-btn w-full min-h-[46px] rounded-full text-sm font-semibold">Update password</button>
        {feedback && <p className="text-xs text-[var(--accent-text)]" role="status">{feedback}</p>}
      </form>
    </AuthSplitShell>
  );
}
