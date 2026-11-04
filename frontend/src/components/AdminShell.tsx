import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Calendar,
  Database,
  Grid,
  Layers,
  LogOut,
  Users,
  Wrench,
} from 'lucide-react';
import { Brand } from './Brand';
import { useAuth } from '../context/AuthContext';

export function AdminShell() {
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
          <Brand to="/admin" />

          <nav className="app-nav" aria-label="Admin Navigation">
            <NavLink to="/admin" end className="app-nav-link">
              <Activity size={14} style={{ display: 'inline', marginRight: 4 }} /> Overview
            </NavLink>
            <NavLink to="/admin/resources" className="app-nav-link">
              <Grid size={14} style={{ display: 'inline', marginRight: 4 }} /> Resources
            </NavLink>
            <NavLink to="/admin/bookings" className="app-nav-link">
              <Calendar size={14} style={{ display: 'inline', marginRight: 4 }} /> Bookings
            </NavLink>
            <NavLink to="/admin/maintenance" className="app-nav-link">
              <Wrench size={14} style={{ display: 'inline', marginRight: 4 }} /> Maintenance
            </NavLink>
            <NavLink to="/admin/equipment" className="app-nav-link">
              <Layers size={14} style={{ display: 'inline', marginRight: 4 }} /> Equipment
            </NavLink>
            <NavLink to="/admin/users" className="app-nav-link">
              <Users size={14} style={{ display: 'inline', marginRight: 4 }} /> Users
            </NavLink>
            <NavLink
              to="/admin/lab"
              className="app-nav-link"
              style={{ fontWeight: 600, color: 'var(--forest)' }}
            >
              <Database size={14} style={{ display: 'inline', marginRight: 4 }} /> DBMS Lab
            </NavLink>
          </nav>

          <div className="app-user">
            <NavLink
              to="/app"
              className="btn btn-outline btn-small"
              style={{ padding: '4px 10px', fontSize: '12px' }}
              title="Return to student app"
            >
              <ArrowLeft size={13} /> Student App
            </NavLink>
            <span className="mono-label" style={{ color: 'var(--clay)' }}>
              ADMIN
            </span>
            <button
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
          <span>SeatSync Administrator Portal · IIITDM Kurnool</span>
          <span>PostgreSQL 16 · B-Tree · GiST · GIN · ACID Triggers</span>
        </div>
      </footer>
    </div>
  );
}

