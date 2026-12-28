import { config } from '../config.js';
import { AppError } from '../lib/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Browsers always send Origin on cross-site writes. This stops another website
// from using a logged-in visitor's cookie to change data. The API's own address
// is allowed for its documentation page.
export function sameOrigin(req, res, next) {
  const origin = req.get('origin');
  const known = [config.FRONTEND_URL, `${req.protocol}://${req.get('host')}`];
  if (!SAFE_METHODS.has(req.method) && origin && !known.includes(origin)) {
    throw new AppError(403, 'WRONG_ORIGIN', 'This request came from an unknown website.');
  }
  next();
}
