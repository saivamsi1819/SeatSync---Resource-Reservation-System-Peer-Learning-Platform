import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Brand } from './Brand';

export function FullPageLoader({ label = 'Opening SeatSync…' }: { label?: string }) {
  return (
    <div className="full-page-state">
      <Brand />
      <div className="loading-line" role="status" aria-live="polite">
        <span className="loading-dot" />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageLoader label="Checking your session…" />;
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
