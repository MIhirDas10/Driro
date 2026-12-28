import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { patientDetails } from '../../lib/schemas.js';
import { requireLogin } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { COOKIE_NAME, SESSION_HOURS, login, logout, registerPatient } from './auth.service.js';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

const loginBody = z.object({ email, password: z.string().min(1).max(200) });

const registerBody = patientDetails.extend({
  email,
  password: z
    .string()
    .min(10, 'Use at least 10 characters.')
    // bcrypt ignores everything after 72 bytes.
    .refine((value) => Buffer.byteLength(value) <= 72, 'This password is too long.'),
});

const cookieOptions = {
  httpOnly: true, // page scripts cannot read it
  secure: config.isProduction,
  sameSite: 'lax',
  path: '/',
};

const limit = (options) =>
  rateLimit({
    windowMs: 15 * 60_000,
    standardHeaders: true,
    legacyHeaders: false,
    handler: () => {
      throw new AppError(
        429,
        'TOO_MANY_ATTEMPTS',
        'Too many attempts. Please wait 15 minutes and try again.',
      );
    },
    ...options,
  });

// Built per app, so counts are not shared between tests.
export function authRoutes() {
  const router = Router();

  // Counted per visitor and account, so one person cannot lock out another.
  const loginLimit = limit({
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${req.valid.body.email}`,
  });
  const registerLimit = limit({ limit: 20 });

  const sendUser = (res, status, { token, user }) =>
    res
      .status(status)
      .cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: SESSION_HOURS * 3_600_000 })
      .json({ user });

  router.post('/login', validate('body', loginBody), loginLimit, async (req, res) => {
    sendUser(res, 200, await login(req.valid.body));
  });

  router.post('/register', registerLimit, validate('body', registerBody), async (req, res) => {
    sendUser(res, 201, await registerPatient(req.valid.body));
  });

  router.post('/logout', async (req, res) => {
    await logout(req.cookies[COOKIE_NAME]);
    res.clearCookie(COOKIE_NAME, cookieOptions).status(204).end();
  });

  router.get('/me', requireLogin, (req, res) => {
    const { branchId, ...user } = req.user;
    res.json({ user });
  });

  return router;
}
