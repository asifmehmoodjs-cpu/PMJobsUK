import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../../lib/supabase/types';

export const ADMIN_ROLES: UserRole[] = ['support', 'editor', 'admin', 'super_admin'];

export function RequireAuth({
  children,
  skipOnboardingCheck = false,
}: {
  children: React.ReactNode;
  skipOnboardingCheck?: boolean;
}) {
  const { loading, user, profile, passwordRecoveryPending, supabaseConfigured } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-16">
        <div className="h-40 rounded-lg border border-blue-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (!supabaseConfigured) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (passwordRecoveryPending && location.pathname !== '/reset-password') {
    return <Navigate to="/reset-password" replace />;
  }

  if (!skipOnboardingCheck && profile && !profile.onboarding_completed && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { loading, user, profile, supabaseConfigured } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-16">
        <div className="h-40 rounded-lg border border-blue-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (!supabaseConfigured || !user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!profile || !ADMIN_ROLES.includes(profile.role)) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16">
        <div className="overflow-hidden rounded-lg border border-blue-200 bg-white text-center">
          <div className="bg-blue-900 px-6 py-4 text-white">
            <h1 className="text-lg font-bold text-white">Admin Access Required</h1>
          </div>
          <div className="p-8">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-700">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <p className="mt-4 text-sm text-slate-600">
              Your account role (<span className="font-mono text-blue-900">{profile?.role || 'user'}</span>) does not have permission to view the PMJobsUK Admin Console. All admin endpoints verify <span className="font-mono text-blue-900">profiles.role</span> server-side.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
