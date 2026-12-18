import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  callEdgeFunction,
  getSiteUrl,
  getSupabaseBrowserClient,
  isSupabaseClientConfigured,
} from '../../lib/supabase/client';
import type { EmployerMember, Profile, WorkPreference } from '../../lib/supabase/types';

export interface UkTaxRates {
  tax_year: string;
  personal_allowance: number;
  basic_rate_limit: number;
  higher_rate_limit: number;
  basic_rate: number;
  higher_rate: number;
  additional_rate: number;
  employee_ni_main: number;
  employee_ni_upper: number;
  employer_ni_rate: number;
  employer_ni_threshold: number;
  corp_tax_small: number;
  dividend_allowance: number;
  dividend_basic: number;
  dividend_higher: number;
  umbrella_weekly_margin: number;
}

export const DEFAULT_UK_TAX_RATES: UkTaxRates = {
  tax_year: '2025/26 (Estimate)',
  personal_allowance: 12570,
  basic_rate_limit: 50270,
  higher_rate_limit: 125140,
  basic_rate: 0.2,
  higher_rate: 0.4,
  additional_rate: 0.45,
  employee_ni_main: 0.08,
  employee_ni_upper: 0.02,
  employer_ni_rate: 0.15,
  employer_ni_threshold: 5000,
  corp_tax_small: 0.19,
  dividend_allowance: 500,
  dividend_basic: 0.0875,
  dividend_higher: 0.3375,
  umbrella_weekly_margin: 25,
};

export interface PublicSiteConfig {
  site_name: string;
  registration_enabled: boolean;
  maintenance_mode: boolean;
  uk_tax_rates: UkTaxRates;
}

export interface ProfileUpdateInput {
  full_name?: string;
  current_title?: string;
  years_experience?: number | null;
  sectors?: string[];
  methodologies?: string[];
  certifications?: string[];
  location?: string;
  postcode_area?: string;
  search_radius_miles?: number;
  work_preference?: WorkPreference;
  target_salary_min?: number | null;
  target_day_rate_min?: number | null;
  onboarding_completed?: boolean;
}

interface AuthContextValue {
  supabaseConfigured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  employerMember: EmployerMember | null;
  publicConfig: PublicSiteConfig;
  passwordRecoveryPending: boolean;
  suspendedNotice: string | null;
  clearSuspendedNotice: () => void;
  clearPasswordRecovery: () => void;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (fullName: string, email: string, password: string) => Promise<{ error: string | null; needsVerification: boolean }>;
  resendVerification: (email: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  updateProfileDetails: (updates: ProfileUpdateInput) => Promise<{ error: string | null }>;
}

const DEFAULT_CONFIG: PublicSiteConfig = {
  site_name: 'PMJobsUK',
  registration_enabled: true,
  maintenance_mode: false,
  uk_tax_rates: DEFAULT_UK_TAX_RATES,
};

const PROFILE_COLUMNS =
  'id, email, full_name, role, is_suspended, onboarding_completed, current_title, years_experience, sectors, methodologies, certifications, location, postcode_area, search_radius_miles, work_preference, target_salary_min, target_day_rate_min, ai_usage_month, cv_analyses_this_month, created_at, updated_at';

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const supabaseConfigured = isSupabaseClientConfigured();
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [employerMember, setEmployerMember] = useState<EmployerMember | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicSiteConfig>(DEFAULT_CONFIG);
  const [passwordRecoveryPending, setPasswordRecoveryPending] = useState(false);
  const [suspendedNotice, setSuspendedNotice] = useState<string | null>(null);

  const loadPublicConfig = useCallback(async () => {
    if (!supabaseConfigured) return;
    try {
      const { data } = await callEdgeFunction<PublicSiteConfig>('public-config', {
        method: 'GET',
        skipAuth: true,
      });
      if (data) {
        setPublicConfig({
          site_name: data.site_name || 'PMJobsUK',
          registration_enabled: data.registration_enabled !== false,
          maintenance_mode: Boolean(data.maintenance_mode),
          uk_tax_rates: { ...DEFAULT_UK_TAX_RATES, ...(data.uk_tax_rates || {}) },
        });
      }
    } catch {
      // Fall back cleanly to DEFAULT_CONFIG if public-config Edge Function is not deployed yet
    }
  }, [supabaseConfigured]);

  const fetchEmployerMembership = useCallback(
    async (userId: string) => {
      if (!supabaseConfigured) return;
      try {
        const supabase = getSupabaseBrowserClient();
        const { data, error } = await supabase
          .from('employer_members')
          .select('id, employer_id, user_id, member_role, created_at, employers(*)')
          .eq('user_id', userId)
          .maybeSingle();

        if (!error && data) {
          setEmployerMember(data as unknown as EmployerMember);
        } else {
          setEmployerMember(null);
        }
      } catch {
        setEmployerMember(null);
      }
    },
    [supabaseConfigured]
  );

  const fetchProfile = useCallback(
    async (userId: string) => {
      if (!supabaseConfigured) return null;
      try {
        const supabase = getSupabaseBrowserClient();
        const { data, error } = await supabase
          .from('profiles')
          .select(PROFILE_COLUMNS)
          .eq('id', userId)
          .single();

        if (error || !data) return null;
        const loaded = data as Profile;

        if (loaded.is_suspended) {
          setSuspendedNotice('Your account has been suspended by an administrator. Contact support for assistance.');
          await supabase.auth.signOut();
          setSession(null);
          setUser(null);
          setProfile(null);
          setEmployerMember(null);
          return null;
        }

        setProfile(loaded);
        if (loaded.role === 'employer') {
          await fetchEmployerMembership(userId);
        } else {
          setEmployerMember(null);
        }
        return loaded;
      } catch {
        return null;
      }
    },
    [supabaseConfigured, fetchEmployerMembership]
  );

  useEffect(() => {
    loadPublicConfig();

    if (!supabaseConfigured) {
      setLoading(false);
      return;
    }

    const supabase = getSupabaseBrowserClient();
    let mounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        const activeSession = data.session ?? null;
        setSession(activeSession);
        setUser(activeSession?.user ?? null);
        if (activeSession?.user) {
          await fetchProfile(activeSession.user.id);
        }
        if (mounted) setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryPending(true);
      }
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        await fetchProfile(nextSession.user.id);
      } else {
        setProfile(null);
        setEmployerMember(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [supabaseConfigured, fetchProfile, loadPublicConfig]);

  const refreshProfile = useCallback(async () => {
    if (user?.id) {
      await fetchProfile(user.id);
    }
  }, [user?.id, fetchProfile]);

  const signIn = async (email: string, password: string) => {
    if (!supabaseConfigured) {
      return { error: 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to sign in.' };
    }
    setSuspendedNotice(null);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) return { error: error.message };
    if (data.user) {
      const loaded = await fetchProfile(data.user.id);
      if (!loaded) {
        return { error: 'Account is suspended or profile unavailable.' };
      }
    }
    return { error: null };
  };

  const signUp = async (fullName: string, email: string, password: string) => {
    if (!supabaseConfigured) {
      return { error: 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to register.', needsVerification: false };
    }
    if (!publicConfig.registration_enabled) {
      return { error: 'New registrations are currently disabled by the site administrator.', needsVerification: false };
    }
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        emailRedirectTo: `${getSiteUrl()}/login`,
        data: {
          full_name: fullName.trim(),
        },
      },
    });
    if (error) return { error: error.message, needsVerification: false };
    const needsVerification = Boolean(data.user && !data.session);
    return { error: null, needsVerification };
  };

  const resendVerification = async (email: string) => {
    if (!supabaseConfigured) {
      return { error: 'Supabase is not configured.' };
    }
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: {
        emailRedirectTo: `${getSiteUrl()}/login`,
      },
    });
    return { error: error ? error.message : null };
  };

  const signOut = async () => {
    if (!supabaseConfigured) return;
    const supabase = getSupabaseBrowserClient();
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
    setEmployerMember(null);
    setPasswordRecoveryPending(false);
  };

  const requestPasswordReset = async (email: string) => {
    if (!supabaseConfigured) {
      return { error: 'Supabase is not configured.' };
    }
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${getSiteUrl()}/reset-password`,
    });
    return { error: error ? error.message : null };
  };

  const updatePassword = async (newPassword: string) => {
    if (!supabaseConfigured) {
      return { error: 'Supabase is not configured.' };
    }
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (!error) {
      setPasswordRecoveryPending(false);
    }
    return { error: error ? error.message : null };
  };

  const updateProfileDetails = async (updates: ProfileUpdateInput) => {
    if (!supabaseConfigured || !user) {
      return { error: 'You must be signed in to update your profile.' };
    }

    const allowedPayload: Record<string, unknown> = {};
    if (updates.full_name !== undefined) allowedPayload.full_name = updates.full_name.trim();
    if (updates.current_title !== undefined) allowedPayload.current_title = updates.current_title.trim();
    if (updates.years_experience !== undefined) allowedPayload.years_experience = updates.years_experience;
    if (updates.sectors !== undefined) allowedPayload.sectors = updates.sectors;
    if (updates.methodologies !== undefined) allowedPayload.methodologies = updates.methodologies;
    if (updates.certifications !== undefined) allowedPayload.certifications = updates.certifications;
    if (updates.location !== undefined) allowedPayload.location = updates.location.trim();
    if (updates.postcode_area !== undefined) allowedPayload.postcode_area = updates.postcode_area.trim().toUpperCase();
    if (updates.search_radius_miles !== undefined) allowedPayload.search_radius_miles = updates.search_radius_miles;
    if (updates.work_preference !== undefined) allowedPayload.work_preference = updates.work_preference;
    if (updates.target_salary_min !== undefined) allowedPayload.target_salary_min = updates.target_salary_min;
    if (updates.target_day_rate_min !== undefined) allowedPayload.target_day_rate_min = updates.target_day_rate_min;
    if (updates.onboarding_completed !== undefined) allowedPayload.onboarding_completed = updates.onboarding_completed;

    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase
      .from('profiles')
      .update(allowedPayload)
      .eq('id', user.id);

    if (error) return { error: error.message };
    await fetchProfile(user.id);
    return { error: null };
  };

  return (
    <AuthContext.Provider
      value={{
        supabaseConfigured,
        loading,
        session,
        user,
        profile,
        employerMember,
        publicConfig,
        passwordRecoveryPending,
        suspendedNotice,
        clearSuspendedNotice: () => setSuspendedNotice(null),
        clearPasswordRecovery: () => setPasswordRecoveryPending(false),
        refreshProfile,
        signIn,
        signUp,
        resendVerification,
        signOut,
        requestPasswordReset,
        updatePassword,
        updateProfileDetails,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
