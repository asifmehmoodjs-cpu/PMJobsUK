import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ADMIN_ROLES, RequireAdmin, RequireAuth } from './components/RouteGuards';
import { FoundationPanel } from './components/FoundationPanel';
import { JobBoardPreview } from './components/JobBoardPreview';
import { SeededToolkitPreview } from './components/SeededToolkitPreview';
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardLayout } from './pages/DashboardLayout';
import { AdminPage } from './pages/AdminPage';

function AppShell() {
  const { user, profile, publicConfig } = useAuth();
  const isAdminStaff = Boolean(profile && ADMIN_ROLES.includes(profile.role));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <Link
            to="/"
            className="whitespace-nowrap shrink-0 font-display text-lg font-bold tracking-tight text-slate-900"
          >
            {publicConfig.site_name}
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                  isActive ? 'text-slate-900 underline decoration-teal-600 decoration-2 underline-offset-8' : ''
                }`
              }
            >
              UK Jobs
            </NavLink>
            <NavLink
              to="/benchmarks"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                  isActive ? 'text-slate-900 underline decoration-teal-600 decoration-2 underline-offset-8' : ''
                }`
              }
            >
              Career Toolkit
            </NavLink>
            <NavLink
              to="/foundation"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                  isActive ? 'text-slate-900 underline decoration-teal-600 decoration-2 underline-offset-8' : ''
                }`
              }
            >
              Setup & RLS
            </NavLink>
            {user && (
              <NavLink
                to="/dashboard"
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                    isActive ? 'text-slate-900 underline decoration-teal-600 decoration-2 underline-offset-8' : ''
                  }`
                }
              >
                Dashboard
              </NavLink>
            )}
            {isAdminStaff && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                    isActive ? 'text-slate-900 underline decoration-teal-600 decoration-2 underline-offset-8' : ''
                  }`
                }
              >
                Admin
              </NavLink>
            )}
          </nav>

          <div className="shrink-0">
            {user ? (
              <Link
                to="/dashboard"
                className="inline-block whitespace-nowrap shrink-0 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800"
              >
                My Dashboard
              </Link>
            ) : (
              <Link
                to="/register"
                className="inline-block whitespace-nowrap shrink-0 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800"
              >
                Create free account
              </Link>
            )}
          </div>
        </div>
      </header>

      <Routes>
        <Route
          path="/"
          element={
            <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
              <div className="mb-8 border-b border-slate-200 pb-6">
                <p className="text-xs font-medium text-teal-700">
                  United Kingdom · Project, Programme & Delivery Management
                </p>
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-balance">
                  UK Project Management roles, built for delivery leaders.
                </h1>
                <p className="mt-2 max-w-2xl text-sm text-slate-600">
                  Search permanent and contract UK openings across London, Manchester, Bristol, Edinburgh, and remote UK teams.
                </p>
              </div>
              <JobBoardPreview />
            </main>
          }
        />
        <Route
          path="/benchmarks"
          element={
            <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
              <div className="mb-8 border-b border-slate-200 pb-6">
                <p className="text-xs font-medium text-teal-700">Free UK Career Toolkit</p>
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  UK Salary Benchmarks, Certifications & Interview Bank
                </h1>
              </div>
              <SeededToolkitPreview />
            </main>
          }
        />
        <Route
          path="/foundation"
          element={
            <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
              <div className="mb-8 border-b border-slate-200 pb-6">
                <p className="text-xs font-medium text-teal-700">Architecture & Security</p>
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Database Schema, RLS & Encryption Readiness
                </h1>
              </div>
              <FoundationPanel />
            </main>
          }
        />

        {/* Auth Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* Protected Candidate Routes */}
        <Route
          path="/onboarding"
          element={
            <RequireAuth skipOnboardingCheck>
              <OnboardingPage />
            </RequireAuth>
          }
        />
        <Route
          path="/dashboard/*"
          element={
            <RequireAuth>
              <DashboardLayout />
            </RequireAuth>
          }
        />

        {/* Protected Admin Route */}
        <Route
          path="/admin"
          element={
            <RequireAdmin>
              <AdminPage />
            </RequireAdmin>
          }
        />
      </Routes>

      <footer className="border-t border-slate-200 bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <span>{publicConfig.site_name} · UK Project Management Careers & Toolkit</span>
          <div className="flex items-center gap-4">
            <Link to="/login" className="hover:text-slate-900">Sign in</Link>
            <Link to="/register" className="hover:text-slate-900">Register</Link>
            <Link to="/foundation" className="hover:text-slate-900">Security & RLS</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
