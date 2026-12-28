import { Navigate, useLocation } from 'react-router';
import { homeFor, useMe } from '../lib/auth.js';
import { ErrorNotice, Loading } from './Feedback.jsx';

export function RequireUser({ roles, children }) {
  const { data: user, isPending, error, refetch } = useMe();
  const location = useLocation();

  if (isPending) return <Loading />;
  if (error) return <ErrorNotice error={error} onRetry={refetch} />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles.length > 0 && !roles.includes(user.role))
    return <Navigate to={homeFor(user)} replace />;
  return children;
}
