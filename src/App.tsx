import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './components/ui/Toast';
import { RequireAdmin, RequireAuth, RequireEmployer } from './components/RouteGuards';
import { PublicLayout } from './layouts/PublicLayout';
import { EmployerLayout } from './layouts/EmployerLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { BlogIndexPage, HomePage, JobsPage, NotFoundPage, ToolsHubPage } from './pages/PublicPages';
import { JobDetailPage } from './pages/JobDetailPage';
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardLayout } from './pages/DashboardLayout';
import { EmployerOverviewPage, EmployerRegisterPage, EmployerSectionPage } from './pages/EmployerPages';
import {
  AdminModulePlaceholder,
  AdminOverviewPage,
  AdminSystemHealthPage,
  AdminUsersPage,
} from './pages/AdminPage';
import { AdminSourcesPage } from './pages/AdminSourcesPage';
import type { UserRole } from '../lib/supabase/types';

const ALL_STAFF: UserRole[] = ['support', 'editor', 'admin', 'super_admin'];
const CONTENT_STAFF: UserRole[] = ['editor', 'admin', 'super_admin'];
const ADMIN_ONLY: UserRole[] = ['admin', 'super_admin'];

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Routes>
          {/* Public & Auth Shell */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/jobs" element={<JobsPage />} />
            <Route path="/jobs/:slug" element={<JobDetailPage />} />
            <Route path="/tools" element={<ToolsHubPage />} />
            <Route path="/blog" element={<BlogIndexPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/employers/register" element={<EmployerRegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route
              path="/onboarding"
              element={
                <RequireAuth skipOnboardingCheck>
                  <OnboardingPage />
                </RequireAuth>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Candidate Dashboard Shell */}
          <Route
            path="/dashboard/*"
            element={
              <RequireAuth>
                <DashboardLayout />
              </RequireAuth>
            }
          />

          {/* Employer Dashboard Shell */}
          <Route
            path="/employer"
            element={
              <RequireEmployer>
                <EmployerLayout />
              </RequireEmployer>
            }
          >
            <Route index element={<EmployerOverviewPage />} />
            <Route
              path="jobs"
              element={
                <EmployerSectionPage
                  title="Manage Jobs"
                  description="Draft, submit, pause, and close UK PM job postings."
                />
              }
            />
            <Route
              path="applicants"
              element={
                <EmployerSectionPage
                  title="Applicants Pipeline"
                  description="Review candidate applications, screening answers, and CVs."
                />
              }
            />
            <Route
              path="profile"
              element={
                <EmployerSectionPage
                  title="Company Profile"
                  description="Manage your UK organisation details and logo."
                />
              }
            />
            <Route
              path="team"
              element={
                <EmployerSectionPage
                  title="Team Members"
                  description="Employer account owner and recruiter access."
                />
              }
            />
            <Route
              path="settings"
              element={
                <EmployerSectionPage
                  title="Employer Settings"
                  description="Notification preferences and quota overview."
                />
              }
            />
          </Route>

          {/* Admin Console Shell */}
          <Route
            path="/admin"
            element={
              <RequireAdmin allowedRoles={ALL_STAFF}>
                <AdminLayout />
              </RequireAdmin>
            }
          >
            <Route index element={<AdminOverviewPage />} />
            <Route
              path="sources"
              element={
                <RequireAdmin allowedRoles={ADMIN_ONLY}>
                  <AdminSourcesPage />
                </RequireAdmin>
              }
            />
            <Route
              path="jobs"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminModulePlaceholder title="Jobs & Moderation" phase="Phase 5" />
                </RequireAdmin>
              }
            />
            <Route path="employers" element={<AdminModulePlaceholder title="Employer Management" phase="Phase 5" />} />
            <Route path="candidates" element={<AdminModulePlaceholder title="Candidates & Bulk CV Upload" phase="Phase 5" />} />
            <Route path="applications" element={<AdminModulePlaceholder title="Applications" phase="Phase 5" />} />
            <Route
              path="pages"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminModulePlaceholder title="Pages & Menus" phase="Phase 6" />
                </RequireAdmin>
              }
            />
            <Route
              path="blog"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminModulePlaceholder title="Blog Posts" phase="Phase 6" />
                </RequireAdmin>
              }
            />
            <Route
              path="media"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminModulePlaceholder title="Media Library" phase="Phase 6" />
                </RequireAdmin>
              }
            />
            <Route
              path="tools"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminModulePlaceholder title="Tools Registry" phase="Phase 6" />
                </RequireAdmin>
              }
            />
            <Route
              path="keywords"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminModulePlaceholder title="Keyword Rules" phase="Phase 5" />
                </RequireAdmin>
              }
            />
            <Route path="users" element={<AdminUsersPage />} />
            <Route
              path="email"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminModulePlaceholder title="Email & Templates" phase="Phase 5" />
                </RequireAdmin>
              }
            />
            <Route
              path="ai"
              element={
                <RequireAdmin allowedRoles={ADMIN_ONLY}>
                  <AdminModulePlaceholder title="AI Settings" phase="Phase 5" />
                </RequireAdmin>
              }
            />
            <Route
              path="settings"
              element={
                <RequireAdmin allowedRoles={ADMIN_ONLY}>
                  <AdminModulePlaceholder title="Platform Settings" phase="Phase 5" />
                </RequireAdmin>
              }
            />
            <Route
              path="health"
              element={
                <RequireAdmin allowedRoles={ADMIN_ONLY}>
                  <AdminSystemHealthPage />
                </RequireAdmin>
              }
            />
            <Route path="logs" element={<AdminModulePlaceholder title="Audit Log" phase="Phase 5" />} />
          </Route>
        </Routes>
      </AuthProvider>
    </ToastProvider>
  );
}
