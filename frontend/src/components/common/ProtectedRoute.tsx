import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Role } from '../../types';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: Role[];
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
  const { isAuthenticated, user } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();

  const isForbidden = Boolean(
    isAuthenticated && allowedRoles && user && !allowedRoles.includes(user.role)
  );

  useEffect(() => {
    if (isForbidden) {
      showToast('warning', 'Bạn không có quyền truy cập vào trang này');
    }
  }, [isForbidden, showToast]);

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isForbidden) {
    return <Navigate to="/vehicles" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
