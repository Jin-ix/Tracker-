import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

interface ProtectedRouteProps {
  allowedRoles?: string[];
  redirectPath?: string;
}

/** Where each role lands after signing in. */
export const homeFor = (role: string): string => {
  if (role === 'operator' || role === 'staff') return '/operations';
  if (role === 'viewer') return '/viewer/dashboard';
  return '/admin/dashboard';
};

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  allowedRoles,
  redirectPath = '/login'
}) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={redirectPath} replace />;
  }

  if (user.account_status === 'suspended' || user.active === false) {
    return <Navigate to="/account-suspended" replace />;
  }

  // A mandatory password change is enforced by the server on every other endpoint; keep the
  // user on the password screen instead of showing failing pages.
  if (user.must_change_password && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <Outlet />;
};
