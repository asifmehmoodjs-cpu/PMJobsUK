import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { StatusBadge } from '../components/ui/StatusBadge';

const EMPLOYER_NAV = [
  { to: '/employer', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/employer/jobs', label: 'Jobs', icon: Briefcase, end: false },
  { to: '/employer/applicants', label: 'Applicants', icon: UserCheck, end: false },
  { to: '/employer/profile', label: 'Company Profile', icon: Building2, end: false },
  { to: '/employer/team', label: 'Team', icon: Users, end: false },
  { to: '/employer/settings', label: 'Settings', icon: Settings, end: false },
];

export function EmployerLayout() {
  const { profile, employerMember, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const employer = employerMember?.employers;
  const statusTone =
    employer?.status === 'approved'
      ? 'success'
      : employer?.status === 'suspended' || employer?.status === 'rejected'
      ? 'danger'
      : 'warning';

  async function handleSignOut() {
    await signOut();
    navigate('/', { replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col bg-blue-50/20 text-slate-900 md:flex-row">
      {/* Mobile Header */}
      <div className="flex items-center justify-between border-b border-blue-950 bg-blue-950 px-6 py-3 text-white md:hidden">
        <span className="text-xs font-semibold text-white">Employer Portal</span>
        <button
          type="button"
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
          className="rounded-md border border-blue-800 p-1.5 text-white hover:bg-blue-900"
        >
          {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`${
          mobileNavOpen ? 'block' : 'hidden'
        } w-full shrink-0 border-b border-blue-950 bg-blue-950 p-4 text-white md:block md:w-64 md:border-r md:border-b-0`}
      >
        <div className="mb-4 border-b border-blue-800 pb-4">
          <Link to="/" className="font-display text-sm font-bold text-white">
            PMJobsUK
          </Link>
          <p className="mt-2 truncate text-sm font-semibold text-white">
            {employer?.name || profile?.full_name || 'Employer Account'}
          </p>
          <p className="truncate text-xs text-blue-200">{profile?.email}</p>
          {employer && (
            <div className="mt-2">
              <StatusBadge label={`Status: ${employer.status}`} tone={statusTone} />
            </div>
          )}
        </div>

        <nav className="space-y-1">
          {EMPLOYER_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-white text-blue-950 font-semibold shadow-xs'
                      : 'text-blue-100 hover:bg-blue-900 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="mt-6 space-y-1 border-t border-blue-800 pt-4">
          <Link
            to="/jobs"
            className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-blue-100 hover:bg-blue-900 hover:text-white"
          >
            <Briefcase className="h-4 w-4 shrink-0" />
            <span>Public Job Board</span>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium text-blue-100 hover:bg-blue-900 hover:text-white"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-6 lg:p-8">
        <Outlet />
      </main>
    </div>
  );
}
