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
    <div className="min-h-screen bg-blue-50/20 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-blue-950 bg-blue-900 text-white shadow-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <Link
            to="/"
            className="whitespace-nowrap shrink-0 font-display text-lg font-bold tracking-tight text-white"
          >
            {publicConfig.site_name}
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-blue-100">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                  isActive ? 'text-white font-semibold underline decoration-white decoration-2 underline-offset-8' : ''
                }`
              }
            >
              UK Jobs
            </NavLink>
            <NavLink
              to="/benchmarks"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                  isActive ? 'text-white font-semibold underline decoration-white decoration-2 underline-offset-8' : ''
                }`
              }
            >
              Career Toolkit
            </NavLink>
            <NavLink
              to="/foundation"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                  isActive ? 'text-white font-semibold underline decoration-white decoration-2 underline-offset-8' : ''
                }`
              }
            >
              Setup & RLS
            </NavLink>
            {user && (
              <NavLink
                to="/dashboard"
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                    isActive ? 'text-white font-semibold underline decoration-white decoration-2 underline-offset-8' : ''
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
                  `whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                    isActive ? 'text-white font-semibold underline decoration-white decoration-2 underline-offset-8' : ''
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
                className="inline-block whitespace-nowrap shrink-0 rounded-md bg-white px-4 py-2 text-xs font-semibold text-blue-900 transition-colors hover:bg-blue-50"
              >
                My Dashboard
              </Link>
            ) : (
              <Link
                to="/register"
                className="inline-block whitespace-nowrap shrink-0 rounded-md bg-white px-4 py-2 text-xs font-semibold text-blue-900 transition-colors hover:bg-blue-50"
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
            <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
              <div className="mb-8 rounded-lg bg-blue-900 px-6 py-6 text-white">
                <p className="text-xs font-medium text-blue-200">
                  United Kingdom · Project, Programme & Delivery Management
                </p>
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl text-balance">
                  UK Project Management roles, built for delivery leaders.
                </h1>
                <p className="mt-2 max-w-2xl text-sm text-blue-100">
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
            <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
              <div className="mb-8 rounded-lg bg-blue-900 px-6 py-6 text-white">
                <p className="text-xs font-medium text-blue-200">Free UK Career Toolkit</p>
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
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
            <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
              <div className="mb-8 rounded-lg bg-blue-900 px-6 py-6 text-white">
                <p className="text-xs font-medium text-blue-200">Architecture & Security</p>
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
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

      <footer className="border-t border-blue-950 bg-blue-950 py-6 text-blue-200">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-6 text-xs sm:flex-row sm:items-center">
          <span>{publicConfig.site_name} · UK Project Management Careers & Toolkit</span>
          <div className="flex items-center gap-4">
            <Link to="/login" className="hover:text-white">Sign in</Link>
            <Link to="/register" className="hover:text-white">Register</Link>
            <Link to="/foundation" className="hover:text-white">Security & RLS</Link>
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
