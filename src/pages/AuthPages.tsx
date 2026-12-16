import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

function SupabaseEnvBanner() {
  return (
    <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
      <p className="font-semibold">Supabase client keys not detected in this preview environment</p>
      <p className="mt-1 leading-relaxed text-amber-800">
        Set <span className="font-mono">VITE_SUPABASE_URL</span> and{' '}
        <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> in your environment (or Vercel Project Settings) to enable live sign-up, email verification, and password resets.
      </p>
    </div>
  );
}

export function LoginPage() {
  const { signIn, supabaseConfigured, suspendedNotice, clearSuspendedNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearSuspendedNotice();
    setError(null);
    setSubmitting(true);
    const res = await signIn(email, password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    navigate(redirectTo, { replace: true });
  }

  return (
    <div className="mx-auto max-w-md px-6 py-12">
      {!supabaseConfigured && <SupabaseEnvBanner />}

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="bg-blue-700 px-8 py-5 text-white">
          <h1 className="text-xl font-bold text-white">Sign in to PMJobsUK</h1>
          <p className="mt-1 text-xs text-blue-100">
            Access saved UK PM jobs, alerts, CV optimisation, and your career tracker.
          </p>
        </div>

        <div className="p-8">
          {(suspendedNotice || error) && (
            <div className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{suspendedNotice || error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-slate-700">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                placeholder="name@company.co.uk"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs font-medium text-blue-700 hover:underline">
                  Forgot password?
                </Link>
              </div>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !supabaseConfigured}
              className="w-full rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-600">
            New to PMJobsUK?{' '}
            <Link to="/register" className="font-semibold text-blue-700 hover:underline">
              Create free account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { signUp, resendVerification, publicConfig, supabaseConfigured } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resentStatus, setResentStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    const res = await signUp(fullName, email, password);
    setSubmitting(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    if (res.needsVerification) {
      setVerificationSent(true);
    } else {
      navigate('/onboarding', { replace: true });
    }
  }

  async function handleResend() {
    setResentStatus(null);
    const res = await resendVerification(email);
    if (res.error) {
      setResentStatus(res.error);
    } else {
      setResentStatus('Verification email re-sent. Please check your inbox and spam folder.');
    }
  }

  return (
    <div className="mx-auto max-w-md px-6 py-12">
      {!supabaseConfigured && <SupabaseEnvBanner />}

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        {!publicConfig.registration_enabled ? (
          <>
            <div className="bg-blue-700 px-8 py-5 text-white text-center">
              <h1 className="text-xl font-bold text-white">Registration Temporarily Paused</h1>
            </div>
            <div className="space-y-4 p-8 text-center">
              <p className="text-sm text-slate-600">
                New candidate registrations are currently switched off by the administrator. Existing members can still sign in.
              </p>
              <Link
                to="/login"
                className="inline-block rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                Return to sign in
              </Link>
            </div>
          </>
        ) : verificationSent ? (
          <>
            <div className="bg-blue-700 px-8 py-5 text-white text-center">
              <h1 className="text-xl font-bold text-white">Check your inbox</h1>
            </div>
            <div className="space-y-4 p-8 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                <Mail className="h-5 w-5" />
              </div>
              <p className="text-sm text-slate-600">
                We sent a verification link to <span className="font-medium text-slate-900">{email}</span>. Click the link to activate your account and launch your UK PM onboarding.
              </p>
              {resentStatus && (
                <p className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-900">{resentStatus}</p>
              )}
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleResend}
                  className="rounded-md border border-blue-300 px-4 py-2 text-xs font-medium text-blue-800 hover:bg-blue-50"
                >
                  Resend verification email
                </button>
                <Link to="/login" className="text-xs font-semibold text-blue-700 hover:underline">
                  Back to sign in
                </Link>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-blue-700 px-8 py-5 text-white">
              <h1 className="text-xl font-bold text-white">Create your free PMJobsUK account</h1>
              <p className="mt-1 text-xs text-blue-100">
                Built for UK Project Managers, Programme Managers, PMO Analysts & Delivery Leads.
              </p>
            </div>

            <div className="p-8">
              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700">
                    Full name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                    placeholder="Alex Taylor"
                  />
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700">
                    Email address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                    placeholder="name@company.co.uk"
                  />
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700">
                    Password (minimum 8 characters)
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || !supabaseConfigured}
                  className="w-full rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
                >
                  {submitting ? 'Creating account...' : 'Create free account'}
                </button>
              </form>

              <p className="mt-6 text-center text-xs text-slate-600">
                Already have an account?{' '}
                <Link to="/login" className="font-semibold text-blue-700 hover:underline">
                  Sign in
                </Link>
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { requestPasswordReset, supabaseConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await requestPasswordReset(email);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
    } else {
      setSent(true);
    }
  }

  return (
    <div className="mx-auto max-w-md px-6 py-12">
      {!supabaseConfigured && <SupabaseEnvBanner />}
      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="bg-blue-700 px-8 py-5 text-white">
          <h1 className="text-xl font-bold text-white">Reset your password</h1>
          <p className="mt-1 text-xs text-blue-100">
            Enter your registered email and we will send a secure reset link.
          </p>
        </div>

        <div className="p-8">
          {sent ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>If an account exists for {email}, a reset link has been sent.</span>
              </div>
              <Link to="/login" className="block text-center text-xs font-semibold text-blue-700 hover:underline">
                Return to sign in
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>
              )}
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-medium text-slate-700">
                  Email address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  placeholder="name@company.co.uk"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !supabaseConfigured}
                className="w-full rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? 'Sending link...' : 'Send reset link'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function ResetPasswordPage() {
  const { updatePassword, supabaseConfigured } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const res = await updatePassword(password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    navigate('/dashboard', { replace: true });
  }

  return (
    <div className="mx-auto max-w-md px-6 py-12">
      {!supabaseConfigured && <SupabaseEnvBanner />}
      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="bg-blue-700 px-8 py-5 text-white">
          <h1 className="text-xl font-bold text-white">Choose a new password</h1>
          <p className="mt-1 text-xs text-blue-100">
            Enter a new password for your PMJobsUK account.
          </p>
        </div>

        <div className="p-8">
          {error && (
            <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="new-pw" className="block text-xs font-medium text-slate-700">
                New password
              </label>
              <input
                id="new-pw"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="confirm-pw" className="block text-xs font-medium text-slate-700">
                Confirm new password
              </label>
              <input
                id="confirm-pw"
                type="password"
                required
                minLength={8}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !supabaseConfigured}
              className="w-full rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Updating password...' : 'Update password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
