import { readFileSync } from 'node:fs';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { operations } from '../src/docs/operations.js';
import { prisma } from '../src/lib/db.js';
import { addBranch, addDoctor, addPatient, addUser, logIn, PASSWORD } from './helpers.js';

const app = createApp();
const HOUR = 3_600_000;
const STREAM = 'GET /api/queue/{id}/events'; // never ends, and is tested with the queue

afterAll(() => prisma.$disconnect());

describe('the API documentation', () => {
  let openApi;
  beforeAll(async () => {
    openApi = (await request(app).get('/api/openapi.json').expect(200)).body;
  });
  const documented = () =>
    Object.entries(openApi.paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
    );

  it('covers every endpoint, and describes none that is gone', () => {
    expect(documented().sort()).toEqual(Object.keys(operations).sort());
  });

  it('takes login, roles and input rules from the routes', () => {
    const book = openApi.paths['/api/appointments'].post;
    expect(book.security).toEqual([{ session: [] }]);
    expect(book.description).toContain('PATIENT, RECEPTIONIST');
    expect(book.requestBody.content['application/json'].schema.required).toEqual([
      'sessionId',
      'slotNumber',
    ]);
    expect(openApi.paths['/api/sessions'].get.security).toEqual([]);
  });

  it('has a page that works without loading anything from another website', async () => {
    const page = await request(app).get('/api/docs').expect(200);
    const files = [...page.text.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
    expect(files).toHaveLength(4);
    for (const file of files) await request(app).get(file).expect(200);
  });

  it('opens from the bare address of the API', () =>
    request(app).get('/').expect(302).expect('Location', '/api/docs'));

  it('allows requests from its own page, and still refuses other websites', async () => {
    const logOutFrom = (origin) =>
      request(app).post('/api/auth/logout').set('Host', 'api.test').set('Origin', origin);
    await logOutFrom('http://api.test').expect(204);
    await logOutFrom('http://evil.test').expect(403);
    await logOutFrom('null').expect(403);
  });

  // Walks through the whole product once and compares each answer with its model.
  it('describes exactly what every endpoint sends', async () => {
    const seen = new Set();
    async function call(agent, key, ids = {}, input) {
      const [method, template] = key.split(' ');
      const path = template.replace(/\{(\w+)\}/g, (match, name) => ids[name]);
      const pending = agent[method.toLowerCase()](path);
      const { status, body } = await (method === 'GET'
        ? pending.query(input)
        : pending.send(input));
      const { responses } = operations[key];
      expect(Object.keys(responses), `${key} answered ${JSON.stringify(body)}`).toContain(
        String(status),
      );
      const checked = responses[status]?.safeParse(body);
      expect(checked?.error?.issues ?? [], key).toEqual([]);
      seen.add(key);
      return body;
    }

    const branch = await addBranch();
    const { user: doctorUser, doctor } = await addDoctor();
    const patient = await addPatient();
    const logInAs = (user) => logIn(app, user);
    const reception = await logInAs(await addUser('RECEPTIONIST', { branchId: branch.id }));
    const lab = await logInAs(await addUser('LAB_TECHNICIAN', { branchId: branch.id }));
    const [doctorAgent, patientAgent] = [await logInAs(doctorUser), await logInAs(patient.user)];
    const visitor = request.agent(app);
    const addSession = (startsIn) => {
      const startsAt = new Date(Date.now() + startsIn);
      const endsAt = new Date(+startsAt + HOUR);
      return prisma.doctorSession.create({
        data: { doctorId: doctor.id, branchId: branch.id, slotMinutes: 15, startsAt, endsAt },
      });
    };
    const today = await addSession(0);
    const tomorrow = await addSession(24 * HOUR);
    const later = await addSession(48 * HOUR);

    await call(visitor, 'GET /api/health');
    await call(visitor, 'GET /api/branches');
    await call(visitor, 'GET /api/sessions', {}, { branchId: branch.id });
    await call(visitor, 'GET /api/sessions/{id}', { id: later.id });
    const person = { fullName: 'New Person', dateOfBirth: '1990-01-01', gender: 'OTHER' };
    const account = { email: `docs-${branch.id}@clinic.test`, password: PASSWORD };
    const register = { ...person, ...account, phone: '01712345678' };
    await call(visitor, 'POST /api/auth/register', {}, register);
    await call(visitor, 'POST /api/auth/login', {}, account);
    await call(visitor, 'GET /api/auth/me');
    await call(visitor, 'POST /api/auth/logout');

    const walkIn = await call(
      reception,
      'POST /api/patients',
      {},
      { ...person, phone: '01812345678' },
    );
    await call(reception, 'GET /api/patients');
    await call(reception, 'GET /api/patients/{id}', { id: walkIn.patient.id });

    const book = (agent, session, slotNumber, extra) =>
      call(agent, 'POST /api/appointments', {}, { sessionId: session.id, slotNumber, ...extra });
    const visit = (await book(patientAgent, today, 2)).appointment;
    await call(patientAgent, 'GET /api/appointments');
    await call(patientAgent, 'GET /api/queue/{id}', { id: today.id });
    await call(reception, 'POST /api/appointments/{id}/check-in', { id: visit.id });
    await call(reception, 'GET /api/queue');
    await call(
      doctorAgent,
      'POST /api/queue/{id}/call-next',
      { id: today.id },
      { currentAppointmentId: null },
    );
    await call(doctorAgent, 'GET /api/queue/{id}', { id: today.id });

    const labStep = (agent, name, id, version, extra) =>
      call(agent, `POST /api/lab-orders/{id}/${name}`, { id }, { version, ...extra });
    const order = await call(
      doctorAgent,
      'POST /api/lab-orders',
      {},
      { appointmentId: visit.id, testName: 'Test' },
    );
    const { id } = order.labOrder;
    await labStep(lab, 'collect', id, 1);
    await labStep(lab, 'start', id, 2);
    await labStep(lab, 'submit', id, 3, { result: 'First' });
    await labStep(doctorAgent, 'return', id, 4, { reason: 'Check again' });
    await call(lab, 'GET /api/lab-orders');
    await labStep(lab, 'submit', id, 5, { result: 'Second' });
    await labStep(doctorAgent, 'release', id, 6);
    await call(patientAgent, 'GET /api/lab-orders/{id}', { id });

    await call(
      doctorAgent,
      'POST /api/queue/{id}/call-next',
      { id: today.id },
      { currentAppointmentId: visit.id },
    );
    await call(doctorAgent, 'POST /api/queue/{id}/finish', { id: today.id });

    const lost = (await book(patientAgent, tomorrow, 1)).appointment;
    const lostWalkIn = (await book(reception, tomorrow, 2, { patientId: walkIn.patient.id }))
      .appointment;
    await call(
      doctorAgent,
      'POST /api/sessions/{id}/cancel',
      { id: tomorrow.id },
      { reason: 'Unwell' },
    );
    await call(reception, 'GET /api/follow-ups');
    await call(
      reception,
      'POST /api/follow-ups/{id}/close',
      { id: lostWalkIn.id },
      { note: 'Called' },
    );
    const { offers } = await call(patientAgent, 'GET /api/appointments/{id}/new-times', {
      id: lost.id,
    });
    expect(offers[0].sessionId).toBe(later.id); // the same doctor comes first
    const moved = await book(patientAgent, later, offers[0].serial, { rescheduledFromId: lost.id });
    await call(patientAgent, 'POST /api/appointments/{id}/cancel', { id: moved.appointment.id });

    const { notifications } = await call(patientAgent, 'GET /api/notifications');
    await call(patientAgent, 'POST /api/notifications/read', {}, { ids: [notifications[0].id] });

    expect(documented().filter((key) => !seen.has(key))).toEqual([STREAM]);
  });
});

describe('the database diagram', () => {
  it('shows every table and column', () => {
    const page = readFileSync(new URL('../../docs/database.md', import.meta.url), 'utf8');
    for (const { dbName, fields } of Prisma.dmmf.datamodel.models) {
      const columns = page.match(new RegExp(`^  ${dbName} \\{\\n([\\s\\S]*?)^  \\}`, 'm'))?.[1];
      const drawn = columns
        ?.trim()
        .split('\n')
        .map((line) => line.trim().split(' ')[1]);
      const real = fields
        .filter((field) => field.kind !== 'object')
        .map((field) => field.dbName ?? field.name);
      expect(drawn, dbName).toEqual(real);
    }
  });
});
