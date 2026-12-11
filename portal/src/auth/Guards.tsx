import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { Role } from '@shared/types';
import { useAuth } from './AuthContext';
import AccessRefusedPage from '../pages/AccessRefusedPage';

export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="auth-page">
        <p className="muted">Loading portal...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }

  return <Outlet />;
}

export function RequireRole({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) {
    return <AccessRefusedPage />;
  }
  return <Outlet />;
}
