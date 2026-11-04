import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { FullPageLoader } from './RequireAuth';

export function RequireAdmin() {
  const { user, status } = useAuth();

  if (status === 'loading') return <FullPageLoader label="Verifying administrator credentials…" />;
  if (status === 'anonymous' || !user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== 'admin') {
    return <Navigate to="/app" replace />;
  }

  return <Outlet />;
}

