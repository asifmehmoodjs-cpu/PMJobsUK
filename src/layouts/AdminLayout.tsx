import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bot,
  Briefcase,
  Building2,
  ClipboardCheck,
  Database,
  FileText,
  Filter,
  Image,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Newspaper,
  ScrollText,
  Search,
  Settings,
  ShieldAlert,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../../lib/supabase/types';

interface AdminNavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  roles: UserRole[];
}

interface AdminNavGroup {
  heading: string;
  items: AdminNavItem[];
}

const ALL_STAFF: UserRole[] = ['support', 'editor', 'admin', 'super_admin'];
const CONTENT_STAFF: UserRole[] = ['editor', 'admin', 'super_admin'];
const ADMIN_ONLY: UserRole[] = ['admin', 'super_admin'];
const SUPPORT_ADMIN: UserRole[] = ['support', 'admin', 'super_admin'];

const ADMIN_GROUPS: AdminNavGroup[] = [
  {
    heading: 'Overview',
    items: [
      { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ALL_STAFF },
    ],
  },
  {
    heading: 'Recruitment',
    items: [
      { to: '/admin/sources', label: 'Job Sources', icon: Database, roles: ADMIN_ONLY },
      { to: '/admin/jobs', label: 'Jobs & Reports', icon: Briefcase, roles: ALL_STAFF },
      { to: '/admin/employers', label: 'Employers', icon: Building2, roles: SUPPORT_ADMIN },
      { to: '/admin/candidates', label: 'Candidates', icon: UserCheck, roles: SUPPORT_ADMIN },
      { to: '/admin/applications', label: 'Applications', icon: ClipboardCheck, roles: SUPPORT_ADMIN },
      { to: '/admin/data-protection', label: 'Data Protection', icon: ShieldAlert, roles: ADMIN_ONLY },
    ],
  },
  {
    heading: 'Content & Tools',
    items: [
      { to: '/admin/pages', label: 'Pages & Menus', icon: FileText, roles: CONTENT_STAFF },
      { to: '/admin/blog', label: 'Blog', icon: Newspaper, roles: CONTENT_STAFF },
      { to: '/admin/media', label: 'Media', icon: Image, roles: CONTENT_STAFF },
      { to: '/admin/tools', label: 'Tools', icon: Wrench, roles: CONTENT_STAFF },
      { to: '/admin/keywords', label: 'Keyword Rules', icon: Filter, roles: CONTENT_STAFF },
    ],
  },
  {
    heading: 'System & Governance',
    items: [
      { to: '/admin/users', label: 'Users', icon: Users, roles: SUPPORT_ADMIN },
      { to: '/admin/email', label: 'Email & SMTP', icon: Mail, roles: CONTENT_STAFF },
      { to: '/admin/ai', label: 'AI Settings', icon: Bot, roles: ADMIN_ONLY },
      { to: '/admin/settings', label: 'Settings', icon: Settings, roles: ADMIN_ONLY },
      { to: '/admin/health', label: 'System Health', icon: Activity, roles: ADMIN_ONLY },
      { to: '/admin/logs', label: 'Audit Log', icon: ScrollText, roles: ALL_STAFF },
    ],
  },
];

export function AdminLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [quickFilter, setQuickFilter] = useState('');

  const role: UserRole = profile?.role || 'user';

  const breadcrumb = location.pathname
    .replace(/^\/admin\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' / ');

  async function handleSignOut() {
    await signOut();
    navigate('/', { replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col bg-blue-50/20 text-slate-900 md:flex-row">
      {/* Mobile Bar */}
      <div className="flex items-center justify-between border-b border-blue-950 bg-blue-950 px-6 py-3 text-white md:hidden">
        <span className="text-xs font-semibold text-white">PMJobsUK Admin</span>
        <button
          type="button"
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
          className="rounded-md border border-blue-800 p-1.5 text-white hover:bg-blue-900"
        >
          {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {/* Grouped Admin Sidebar */}
      <aside
        className={`${
          mobileNavOpen ? 'block' : 'hidden'
        } w-full shrink-0 border-b border-blue-950 bg-blue-950 p-4 text-white md:block md:w-64 md:border-r md:border-b-0`}
      >
        <div className="mb-4 border-b border-blue-800 pb-4">
          <Link to="/" className="font-display text-sm font-bold text-white">
            PMJobsUK Admin
          </Link>
          <p className="mt-1 truncate text-xs text-blue-200">{profile?.email}</p>
          <p className="mt-0.5 font-mono text-xs text-teal-300">Role: {role}</p>
        </div>

        <div className="space-y-5">
          {ADMIN_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => item.roles.includes(role));
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.heading}>
                <p className="px-3 text-[11px] font-semibold text-blue-300">{group.heading}</p>
                <nav className="mt-1.5 space-y-0.5">
                  {visibleItems.map((item) => {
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
              </div>
            );
          })}
        </div>

        <div className="mt-6 space-y-1 border-t border-blue-800 pt-4">
          <Link
            to="/jobs"
            className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-blue-100 hover:bg-blue-900 hover:text-white"
          >
            <Briefcase className="h-4 w-4 shrink-0" />
            <span>View Public Site</span>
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

      {/* Main Content with Top Bar */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-blue-950 bg-blue-900 px-6 py-3.5 text-white">
          <div className="text-xs text-blue-200">
            <Link to="/admin" className="font-medium text-white hover:underline">
              Admin
            </Link>
            {breadcrumb && <span className="ml-2 text-blue-200">/ {breadcrumb}</span>}
          </div>

          <div className="flex items-center gap-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (quickFilter.trim()) {
                  navigate(`/admin/users?q=${encodeURIComponent(quickFilter.trim())}`);
                }
              }}
              className="relative hidden sm:block"
            >
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-blue-200" />
              <input
                type="search"
                value={quickFilter}
                onChange={(e) => setQuickFilter(e.target.value)}
                placeholder="Quick search users..."
                className="w-52 rounded-md border border-blue-800 bg-blue-950/70 py-1.5 pr-3 pl-8 text-xs text-white placeholder:text-blue-300 focus:border-white focus:outline-none"
              />
            </form>
            <span className="hidden text-xs text-blue-100 lg:inline">
              {profile?.full_name || profile?.email}
            </span>
          </div>
        </header>

        <main className="min-w-0 flex-1 p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
