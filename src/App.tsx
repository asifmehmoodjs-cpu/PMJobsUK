import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './components/ui/Toast';
import { RequireAdmin, RequireAuth, RequireEmployer } from './components/RouteGuards';
import { PublicLayout } from './layouts/PublicLayout';
import { EmployerLayout } from './layouts/EmployerLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { HomePage, JobsPage, NotFoundPage } from './pages/PublicPages';
import {
  BlogIndexPage,
  BlogPostPage,
  CmsPageView,
  ToolDetailPage,
  ToolsHubPage,
} from './pages/CmsPublicPages';
import { JobDetailPage } from './pages/JobDetailPage';
import {
  CertificationDetailSeoPage,
  CitySalaryPage,
  RoleCityJobsPage,
} from './pages/ProgrammaticSeoPages';
import { AlertUnsubscribePage } from './pages/AlertUnsubscribePage';
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardLayout } from './pages/DashboardLayout';
import {
  EmployerOverviewPage,
  EmployerRegisterPage,
  EmployerSettingsPage,
  EmployerTeamPage,
} from './pages/EmployerPages';
import { EmployerJobsView } from './components/employer/EmployerJobsView';
import { EmployerApplicantsView } from './components/employer/EmployerApplicantsView';
import { EmployerProfileView } from './components/employer/EmployerProfileView';
import {
  AdminOverviewPage,
  AdminSystemHealthPage,
  AdminUsersPage,
} from './pages/AdminPage';
import { AdminSourcesPage } from './pages/AdminSourcesPage';
import { AdminJobsView } from './components/admin/AdminJobsView';
import { AdminEmployersView } from './components/admin/AdminEmployersView';
import { AdminCandidatesView } from './components/admin/AdminCandidatesView';
import { AdminDataProtectionPage } from './components/admin/AdminDataProtectionPage';
import { AdminApplicationsView } from './components/admin/AdminApplicationsView';
import { AdminKeywordRulesView } from './components/admin/AdminKeywordRulesView';
import { AdminEmailView } from './components/admin/AdminEmailView';
import { AdminAiSettingsView } from './components/admin/AdminAiSettingsView';
import { AdminSettingsView } from './components/admin/AdminSettingsView';
import { AdminLogsView } from './components/admin/AdminLogsView';
import { AdminPagesMenusView } from './components/admin/AdminPagesMenusView';
import { AdminBlogView } from './components/admin/AdminBlogView';
import { AdminMediaView } from './components/admin/AdminMediaView';
import { AdminToolsView } from './components/admin/AdminToolsView';
import type { UserRole } from '../lib/supabase/types';

const ALL_STAFF: UserRole[] = ['support', 'editor', 'admin', 'super_admin'];
const CONTENT_STAFF: UserRole[] = ['editor', 'admin', 'super_admin'];
const SUPPORT_ADMIN: UserRole[] = ['support', 'admin', 'super_admin'];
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
            <Route path="/jobs/:role/:city" element={<RoleCityJobsPage />} />
            <Route path="/jobs/:slug" element={<JobDetailPage />} />
            <Route path="/project-manager-salary/:city" element={<CitySalaryPage />} />
            <Route path="/pm-certifications/:slug" element={<CertificationDetailSeoPage />} />
            <Route path="/tools" element={<ToolsHubPage />} />
            <Route path="/tools/:slug" element={<ToolDetailPage />} />
            <Route path="/blog" element={<BlogIndexPage />} />
            <Route path="/blog/tag/:tag" element={<BlogIndexPage />} />
            <Route path="/blog/:slug" element={<BlogPostPage />} />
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
            <Route path="/alert-unsubscribe" element={<AlertUnsubscribePage />} />
            <Route path="/p/:slug" element={<CmsPageView />} />
            <Route path="/:slug" element={<CmsPageView />} />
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
                <RequireEmployer requireApproved>
                  <EmployerJobsView />
                </RequireEmployer>
              }
            />
            <Route
              path="applicants"
              element={
                <RequireEmployer requireApproved>
                  <EmployerApplicantsView />
                </RequireEmployer>
              }
            />
            <Route path="profile" element={<EmployerProfileView />} />
            <Route path="team" element={<EmployerTeamPage />} />
            <Route path="settings" element={<EmployerSettingsPage />} />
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
                <RequireAdmin allowedRoles={ALL_STAFF}>
                  <AdminJobsView />
                </RequireAdmin>
              }
            />
            <Route
              path="employers"
              element={
                <RequireAdmin allowedRoles={SUPPORT_ADMIN}>
                  <AdminEmployersView />
                </RequireAdmin>
              }
            />
            <Route
              path="candidates"
              element={
                <RequireAdmin allowedRoles={SUPPORT_ADMIN}>
                  <AdminCandidatesView />
                </RequireAdmin>
              }
            />
            <Route
              path="applications"
              element={
                <RequireAdmin allowedRoles={SUPPORT_ADMIN}>
                  <AdminApplicationsView />
                </RequireAdmin>
              }
            />
            <Route
              path="data-protection"
              element={
                <RequireAdmin allowedRoles={ADMIN_ONLY}>
                  <AdminDataProtectionPage />
                </RequireAdmin>
              }
            />
            <Route
              path="pages"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminPagesMenusView />
                </RequireAdmin>
              }
            />
            <Route
              path="blog"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminBlogView />
                </RequireAdmin>
              }
            />
            <Route
              path="media"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminMediaView />
                </RequireAdmin>
              }
            />
            <Route
              path="tools"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminToolsView />
                </RequireAdmin>
              }
            />
            <Route
              path="keywords"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminKeywordRulesView />
                </RequireAdmin>
              }
            />
            <Route
              path="users"
              element={
                <RequireAdmin allowedRoles={SUPPORT_ADMIN}>
                  <AdminUsersPage />
                </RequireAdmin>
              }
            />
            <Route
              path="email"
              element={
                <RequireAdmin allowedRoles={CONTENT_STAFF}>
                  <AdminEmailView />
                </RequireAdmin>
              }
            />
            <Route
              path="ai"
              element={
                <RequireAdmin allowedRoles={ADMIN_ONLY}>
                  <AdminAiSettingsView />
                </RequireAdmin>
              }
            />
            <Route
              path="settings"
              element={
                <RequireAdmin allowedRoles={ADMIN_ONLY}>
                  <AdminSettingsView />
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
            <Route
              path="logs"
              element={
                <RequireAdmin allowedRoles={ALL_STAFF}>
                  <AdminLogsView />
                </RequireAdmin>
              }
            />
          </Route>
        </Routes>
      </AuthProvider>
    </ToastProvider>
  );
}
