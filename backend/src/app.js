import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { prisma } from './lib/db.js';
import { requireLogin } from './middleware/auth.js';
import { errorHandler, unknownRoute } from './middleware/errors.js';
import { sameOrigin } from './middleware/same-origin.js';
import { appointmentRoutes } from './modules/appointments/appointments.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { labOrderRoutes } from './modules/lab-orders/lab-orders.routes.js';
import { patientRoutes } from './modules/patients/patients.routes.js';
import { queueRoutes } from './modules/queue/queue.routes.js';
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

  app.get('/api/health', async (req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRoutes());
  app.use('/api', sessionRoutes);

  // Everything below needs a login.
  app.use('/api/appointments', requireLogin, appointmentRoutes);
  app.use('/api/patients', requireLogin, patientRoutes);
  app.use('/api/queue', requireLogin, queueRoutes);
  app.use('/api/lab-orders', requireLogin, labOrderRoutes);

  app.use(unknownRoute);
  app.use(errorHandler);
  return app;
}
