import { useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ADMIN_ROLES } from '../components/RouteGuards';
import { useSiteMenu } from '../hooks/useSiteMenu';

function MenuLinkItem({
  url,
  label,
  openInNewTab,
  onClick,
  className,
}: {
  url: string;
  label: string;
  openInNewTab: boolean;
  onClick?: () => void;
  className: string | ((props: { isActive: boolean }) => string);
}) {
  const isExternal = /^https?:\/\//i.test(url);
  if (isExternal || openInNewTab) {
    return (
      <a
        href={url}
        target={openInNewTab ? '_blank' : undefined}
        rel={openInNewTab ? 'noopener noreferrer' : undefined}
        onClick={onClick}
        className={typeof className === 'function' ? className({ isActive: false }) : className}
      >
        {label}
      </a>
    );
  }
  return (
    <NavLink to={url} end={url === '/'} onClick={onClick} className={className}>
      {label}
    </NavLink>
  );
}

export function PublicLayout({ children }: { children?: ReactNode }) {
  const { user, profile, publicConfig } = useAuth();
  const { headerItems, footerGroups } = useSiteMenu();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isAdminStaff = Boolean(profile && ADMIN_ROLES.includes(profile.role));
  const isEmployer = profile?.role === 'employer';

  const accountHref = isAdminStaff ? '/admin' : isEmployer ? '/employer' : '/dashboard';
  const accountLabel = isAdminStaff ? 'Admin Console' : isEmployer ? 'Employer Portal' : 'My Dashboard';

  return (
    <div className="min-h-screen flex flex-col bg-blue-50/20 text-slate-900">
      {/* 3-Zone Header Bar */}
      <header className="sticky top-0 z-30 border-b border-blue-950 bg-blue-900 text-white shadow-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-4">
          <Link
            to="/"
            className="whitespace-nowrap shrink-0 font-display text-lg font-bold tracking-tight text-white"
          >
            {publicConfig.site_name}
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-blue-100">
            {headerItems.map((item) => (
              <MenuLinkItem
                key={item.id}
                url={item.resolved_url || item.url || '/'}
                label={item.label}
                openInNewTab={item.open_in_new_tab}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                    isActive ? 'text-white font-semibold underline decoration-white decoration-2 underline-offset-8' : ''
                  }`
                }
              />
            ))}
            {user && !isEmployer && !isAdminStaff && (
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
            {isEmployer && (
              <NavLink
                to="/employer"
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                    isActive ? 'text-white font-semibold underline decoration-white decoration-2 underline-offset-8' : ''
                  }`
                }
              >
                Employer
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

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <Link
                to={accountHref}
                className="inline-block whitespace-nowrap shrink-0 rounded-md bg-white px-4 py-2 text-xs font-semibold text-blue-900 transition-colors hover:bg-blue-50"
              >
                {accountLabel}
              </Link>
            ) : (
              <div className="flex items-center gap-2.5">
                <Link
                  to="/login"
                  className="hidden sm:inline-block whitespace-nowrap shrink-0 text-xs font-medium text-blue-100 hover:text-white"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="inline-block whitespace-nowrap shrink-0 rounded-md bg-white px-4 py-2 text-xs font-semibold text-blue-900 transition-colors hover:bg-blue-50"
                >
                  Create free account
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="rounded-md border border-blue-800 p-1.5 text-white hover:bg-blue-800 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="border-t border-blue-800 bg-blue-950 px-6 py-4 space-y-2 md:hidden">
            {headerItems.map((item) => (
              <div key={item.id}>
                <MenuLinkItem
                  url={item.resolved_url || item.url || '/'}
                  label={item.label}
                  openInNewTab={item.open_in_new_tab}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-1.5 text-sm font-medium text-blue-100 hover:text-white"
                />
              </div>
            ))}
            {!user && (
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-1.5 text-sm font-medium text-blue-100 hover:text-white"
              >
                Sign in
              </Link>
            )}
          </nav>
        )}
      </header>

      <div className="flex-1 flex flex-col">{children ?? <Outlet />}</div>

      {/* Footer driven by site_menu_items */}
      <footer className="border-t border-blue-950 bg-blue-950 py-10 text-blue-200">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="font-display text-sm font-bold text-white">{publicConfig.site_name}</p>
              <p className="mt-2 text-xs leading-relaxed text-blue-300">
                UK-only Project Management jobs, salary benchmarks, and career tools for delivery leaders.
              </p>
            </div>

            {Object.entries(footerGroups).map(([groupName, items]) => (
              <div key={groupName}>
                <p className="text-xs font-semibold text-white">{groupName}</p>
                <ul className="mt-2.5 space-y-2 text-xs">
                  {items.map((item) => (
                    <li key={item.id}>
                      <MenuLinkItem
                        url={item.resolved_url || item.url || '/'}
                        label={item.label}
                        openInNewTab={item.open_in_new_tab}
                        className="text-blue-200 transition-colors hover:text-white"
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-8 border-t border-blue-900 pt-6 flex flex-col items-start justify-between gap-2 text-xs text-blue-300 sm:flex-row sm:items-center">
            <span>© {new Date().getFullYear()} {publicConfig.site_name} · United Kingdom</span>
            <span>GBP · UK-only roles</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
