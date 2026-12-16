import { Link, Navigate, useLocation } from 'react-router-dom';
import { Building2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../../lib/supabase/types';

export const ADMIN_ROLES: UserRole[] = ['support', 'editor', 'admin', 'super_admin'];

function LoadingGuardFrame() {
  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <div className="h-40 rounded-lg border border-blue-200 bg-white animate-pulse" />
    </div>
  );
}

export function RequireAuth({
  children,
  skipOnboardingCheck = false,
}: {
  children: React.ReactNode;
  skipOnboardingCheck?: boolean;
}) {
  const { loading, user, profile, passwordRecoveryPending, supabaseConfigured } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingGuardFrame />;

  if (!supabaseConfigured || !user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (passwordRecoveryPending && location.pathname !== '/reset-password') {
    return <Navigate to="/reset-password" replace />;
  }

  if (profile?.role === 'employer' && location.pathname.startsWith('/dashboard')) {
    return <Navigate to="/employer" replace />;
  }

  if (
    !skipOnboardingCheck &&
    profile &&
    profile.role === 'user' &&
    !profile.onboarding_completed &&
    location.pathname !== '/onboarding'
  ) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

export function RequireEmployer({
  children,
  requireApproved = false,
}: {
  children: React.ReactNode;
  requireApproved?: boolean;
}) {
  const { loading, user, profile, employerMember, supabaseConfigured } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingGuardFrame />;

  if (!supabaseConfigured || !user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  const isStaff = Boolean(profile && ADMIN_ROLES.includes(profile.role));
  if (profile?.role !== 'employer' && !isStaff) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16">
        <div className="overflow-hidden rounded-lg border border-blue-200 bg-white text-center">
          <div className="bg-blue-900 px-6 py-4 text-white">
            <h1 className="text-lg font-bold text-white">Employer Account Required</h1>
          </div>
          <div className="p-8">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-900">
              <Building2 className="h-5 w-5" />
            </div>
            <p className="mt-4 text-sm text-slate-600">
              This portal is reserved for registered UK employers. Register an employer account or sign in with your company email.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                to="/employers/register"
                className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
              >
                Register as Employer
              </Link>
              <Link
                to="/dashboard"
                className="rounded-md border border-blue-300 px-4 py-2 text-xs font-medium text-blue-900 hover:bg-blue-50"
              >
                Candidate Dashboard
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (requireApproved && !isStaff && employerMember?.employers?.status !== 'approved') {
    return (
      <div className="mx-auto max-w-lg px-6 py-16">
        <div className="overflow-hidden rounded-lg border border-blue-200 bg-white text-center">
          <div className="bg-blue-900 px-6 py-4 text-white">
            <h1 className="text-lg font-bold text-white">Employer Approval Pending</h1>
          </div>
          <div className="p-8 text-sm text-slate-600">
            Your company profile is currently <span className="font-semibold text-blue-900">{employerMember?.employers?.status || 'pending'}</span>. You can edit your company profile while our UK team completes verification.
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export function RequireAdmin({
  children,
  allowedRoles = ADMIN_ROLES,
}: {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}) {
  const { loading, user, profile, supabaseConfigured } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingGuardFrame />;

  if (!supabaseConfigured || !user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!profile || !allowedRoles.includes(profile.role)) {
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
              Your account role (<span className="font-mono text-blue-900">{profile?.role || 'user'}</span>) does not have permission to view this area. All admin endpoints verify <span className="font-mono text-blue-900">profiles.role</span> server-side.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
