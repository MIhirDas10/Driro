import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { docsRoutes } from './docs/docs.routes.js';
import { requireLogin } from './middleware/auth.js';
import { errorHandler, unknownRoute } from './middleware/errors.js';
import { sameOrigin } from './middleware/same-origin.js';
import { appointmentRoutes } from './modules/appointments/appointments.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { labOrderRoutes } from './modules/lab-orders/lab-orders.routes.js';
import { notificationRoutes } from './modules/notifications/notifications.routes.js';
import { patientRoutes } from './modules/patients/patients.routes.js';
import { queueRoutes } from './modules/queue/queue.routes.js';
import { followUpRoutes } from './modules/rescheduling/rescheduling.routes.js';
import { sessionRoutes } from './modules/sessions/sessions.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.TRUST_PROXY);

  app.use((req, res, next) => {
    req.id = randomUUID();
    res.set('X-Request-Id', req.id);
    res.set('Cache-Control', 'no-store'); // never keep medical data in a shared cache
    next();
  });
  app.use(helmet());
  app.use(sameOrigin);
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());

  const modules = [
    { path: '/api/health', router: healthRoutes },
    { path: '/api/auth', router: authRoutes() },
    { path: '/api', router: sessionRoutes },
    { path: '/api/appointments', router: appointmentRoutes, needsLogin: true },
    { path: '/api/patients', router: patientRoutes, needsLogin: true },
    { path: '/api/queue', router: queueRoutes, needsLogin: true },
    { path: '/api/follow-ups', router: followUpRoutes, needsLogin: true },
    { path: '/api/notifications', router: notificationRoutes, needsLogin: true },
    { path: '/api/lab-orders', router: labOrderRoutes, needsLogin: true },
  ];
  for (const { path, router, needsLogin } of modules) {
    app.use(path, ...(needsLogin ? [requireLogin] : []), router);
  }
  app.use('/api', docsRoutes(modules)); // reads the same list, so nothing is left out

  // The API has no home page, so its bare address leads to the documentation.
  app.get('/', (req, res) => res.redirect('/api/docs'));

  app.use(unknownRoute);
  app.use(errorHandler);
  return app;
}
