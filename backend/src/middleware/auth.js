import { forbidden, unauthenticated } from '../lib/errors.js';
import { COOKIE_NAME, findUserByToken } from '../modules/auth/auth.service.js';

// Reads the user from the database on every request, so logging out or
// deactivating an account takes effect immediately.
export async function requireLogin(req, res, next) {
  const user = await findUserByToken(req.cookies[COOKIE_NAME]);
  if (!user) throw unauthenticated();
  req.user = user;
  next();
}

export function requireRole(...roles) {
  const handler = (req, res, next) => {
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
  handler.roles = roles; // read by the API documentation
  return handler;
}
