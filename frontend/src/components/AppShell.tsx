import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { Brand } from './Brand';
import { useAuth } from '../context/AuthContext';

function initials(name: string | undefined): string {
  if (!name) return 'SS';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="container app-header-inner">
          <Brand to="/app" />

          <nav className="app-nav" aria-label="Primary">
            <NavLink to="/app" end className="app-nav-link">
              Overview
            </NavLink>
            <NavLink to="/app/rooms" className="app-nav-link">
              Rooms &amp; labs
            </NavLink>
            <NavLink to="/app/bookings" className="app-nav-link">
              My bookings
            </NavLink>
            <span className="app-nav-link is-disabled" aria-disabled="true">
              Learning <span className="app-nav-soon">Soon</span>
            </span>
            <span className="app-nav-link is-disabled" aria-disabled="true">
              Equipment <span className="app-nav-soon">Soon</span>
            </span>
            {user?.role === 'admin' && (
              <span className="app-nav-link is-disabled" aria-disabled="true">
                Admin <span className="app-nav-soon">Soon</span>
              </span>
            )}
          </nav>

          <div className="app-user">
            <span className="avatar" aria-hidden="true">
              {initials(user?.fullName)}
            </span>
            <span className="app-user-name">{user?.fullName}</span>            <button
              type="button"
              className="icon-button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">
        <div className="container">
          <Outlet />
        </div>
      </main>

      <footer className="app-footer">
        <div className="container app-footer-inner">
          <span>SeatSync · IIITDM Kurnool</span>
          <span>PostgreSQL 16 · React · Node.js</span>
        </div>
      </footer>
    </div>
  );
}
