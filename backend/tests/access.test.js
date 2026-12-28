import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { operations } from '../src/docs/operations.js';
import { prisma } from '../src/lib/db.js';
import {
  addBranch,
  addDoctor,
  addPatient,
  addUser,
  logIn,
  PASSWORD,
  uniquePhone,
} from './helpers.js';

const app = createApp();
const as = (user) => logIn(app, user);

let branchA,
  branchB,
  receptionA,
  labA,
  labB,
  admin,
  doctorOne,
  doctorTwo,
  patientOne,
  patientTwo,
  pending,
  released;

beforeAll(async () => {
  [branchA, branchB] = [await addBranch(), await addBranch()];
  receptionA = await addUser('RECEPTIONIST', { branchId: branchA.id });
  labA = await addUser('LAB_TECHNICIAN', { branchId: branchA.id });
  labB = await addUser('LAB_TECHNICIAN', { branchId: branchB.id });
  admin = await addUser('ADMIN');
  [doctorOne, doctorTwo] = [await addDoctor(), await addDoctor()];
  [patientOne, patientTwo] = [await addPatient(), await addPatient()];

  const order = {
    patientId: patientOne.patient.id,
    branchId: branchA.id,
    orderedByDoctorId: doctorOne.doctor.id,
    testName: 'CBC',
    result: 'Secret result',
    resultEnteredById: labA.id,
  };
  pending = await prisma.labOrder.create({ data: { ...order, status: 'AWAITING_APPROVAL' } });
  released = await prisma.labOrder.create({
    data: { ...order, status: 'RELEASED', approvedById: doctorOne.user.id, releasedAt: new Date() },
  });
});

afterAll(() => prisma.$disconnect());

describe('login', () => {
  it('sets a cookie scripts cannot read, and never returns the password hash', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: admin.email.toUpperCase(), password: PASSWORD })
      .expect(200);
    expect(response.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    expect(response.headers['set-cookie'][0]).toMatch(/SameSite=Lax/);
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|\$2/);
  });

  it('stores only a hash of the cookie', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: admin.email, password: PASSWORD });
    const token = response.headers['set-cookie'][0].split(';')[0].split('=')[1];
    expect(await prisma.loginSession.count({ where: { tokenHash: token } })).toBe(0);
  });

  it('gives the same answer for a wrong password, unknown email and deactivated account', async () => {
    const inactive = await addUser('ADMIN', { isActive: false });
    const attempts = [
      { email: admin.email, password: 'wrong' },
      { email: 'nobody@clinic.test', password: PASSWORD },
      { email: inactive.email, password: PASSWORD },
    ];
    for (const attempt of attempts) {
      const response = await request(app).post('/api/auth/login').send(attempt).expect(401);
      expect(response.body.error.code).toBe('WRONG_LOGIN');
    }
  });

  it('ends the session on the server when logging out', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: admin.email, password: PASSWORD });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);
    await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(204);
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
  });

  it('locks out a deactivated account and an expired session at once', async () => {
    const [deactivated, expired] = [await addUser('ADMIN'), await addUser('ADMIN')];
    const [deactivatedAgent, expiredAgent] = [await as(deactivated), await as(expired)];
    await prisma.user.update({ where: { id: deactivated.id }, data: { isActive: false } });
    await prisma.loginSession.updateMany({
      where: { userId: expired.id },
      data: { expiresAt: new Date(0) },
    });
    await deactivatedAgent.get('/api/auth/me').expect(401);
    await expiredAgent.get('/api/auth/me').expect(401);
  });

  it('blocks repeated guesses for one account without locking other people out', async () => {
    const freshApp = createApp();
    const guess = (email, password) =>
      request(freshApp).post('/api/auth/login').send({ email, password });
    for (let i = 0; i < 10; i += 1) await guess(labA.email, 'wrong').expect(401);
    await guess(labA.email, PASSWORD).expect(429);
    await guess(labB.email, PASSWORD).expect(200);
  });

  it('rejects changes sent from another website', async () => {
    await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://other-site.example')
      .send({ email: admin.email, password: PASSWORD })
      .expect(403);
  });
});

describe('a visitor without an account', () => {
  const PUBLIC = [
    'GET /api/branches',
    'GET /api/health',
    'GET /api/sessions',
    'GET /api/sessions/{id}',
    'POST /api/auth/login',
    'POST /api/auth/logout',
    'POST /api/auth/register',
  ];

  // docs.test.js makes sure that this list of endpoints is complete.
  it('is asked to log in everywhere except on the public pages', async () => {
    const open = [];
    for (const key of Object.keys(operations)) {
      const [method, template] = key.split(' ');
      const path = template.replace(/\{\w+\}/g, randomUUID());
      const { status } = await request(app)[method.toLowerCase()](path);
      if (status !== 401) open.push(key);
    }
    // Logging in without details is refused as well, but because of the missing details.
    expect(open.sort()).toEqual(PUBLIC);
  });
});

describe('patient sign-up', () => {
  const details = () => ({
    email: `${randomUUID()}@clinic.test`,
    password: PASSWORD,
    fullName: 'New  Person',
    phone: uniquePhone(),
    dateOfBirth: '1995-05-05',
    gender: 'FEMALE',
  });

  it('always creates a patient, even if the request asks for another role', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...details(), role: 'ADMIN' })
      .expect(201);
    expect(response.body.user).toMatchObject({ role: 'PATIENT', fullName: 'New Person' });
  });

  it('does not hand over an existing walk-in record, and leaves no half-made account', async () => {
    const person = details();
    const reception = await as(receptionA);
    await reception.post('/api/patients').send(person).expect(201);
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...person, phone: `+88${person.phone}` })
      .expect(409);
    expect(response.body.error.code).toBe('CANNOT_REGISTER');
    expect(await prisma.user.count({ where: { email: person.email } })).toBe(0);
  });

  it('explains which fields are wrong', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...details(), phone: '123', password: 'short', dateOfBirth: '2999-01-01' })
      .expect(400);
    expect(Object.keys(response.body.error.fields).sort()).toEqual([
      'dateOfBirth',
      'password',
      'phone',
    ]);
  });
});

describe('patient records', () => {
  const path = () => `/api/patients/${patientOne.patient.id}`;

  it('need a login', () => request(app).get(path()).expect(401));

  it('open for the patient, but not for another patient', async () => {
    await (await as(patientOne.user)).get(path()).expect(200);
    await (await as(patientTwo.user)).get(path()).expect(404);
  });

  it('open only for a doctor who treats the patient', async () => {
    await (await as(doctorOne.user)).get(path()).expect(200);
    await (await as(doctorTwo.user)).get(path()).expect(404);
  });

  it('are closed to lab staff', async () => {
    const agent = await as(labA);
    await agent.get(path()).expect(404);
    await agent.get('/api/patients').expect(403);
  });

  it('cannot be listed or created by a patient', async () => {
    const agent = await as(patientOne.user);
    await agent.get('/api/patients').expect(403);
    await agent.post('/api/patients').send({}).expect(403);
  });

  it('record which staff member opened them', async () => {
    await (await as(receptionA)).get(path()).expect(200);
    const views = await prisma.auditLog.count({
      where: { action: 'PATIENT_VIEWED', actorId: receptionA.id, entityId: patientOne.patient.id },
    });
    expect(views).toBe(1);
  });

  it('reject an address that is not a real id', async () => {
    await (await as(admin)).get('/api/patients/not-an-id').expect(400);
  });
});

describe('lab orders', () => {
  const open = async (user, order) => (await as(user)).get(`/api/lab-orders/${order.id}`);

  it('show a patient the result only after release', async () => {
    const before = await open(patientOne.user, pending);
    expect(before.body.labOrder).toMatchObject({ status: 'AWAITING_APPROVAL', result: null });
    const after = await open(patientOne.user, released);
    expect(after.body.labOrder.result).toBe('Secret result');
    expect((await open(patientTwo.user, released)).status).toBe(404);
  });

  it("are limited to the lab technician's own branch", async () => {
    expect((await open(labA, pending)).body.labOrder.result).toBe('Secret result');
    expect((await open(labB, pending)).status).toBe(404);
    const list = await (await as(labB)).get('/api/lab-orders').expect(200);
    expect(list.body.labOrders).toEqual([]);
  });

  it('never show medical results to reception or admin', async () => {
    for (const user of [receptionA, admin]) {
      const response = await open(user, released);
      expect(response.status).toBe(200);
      expect(JSON.stringify(response.body)).not.toContain('Secret result');
    }
  });
});

describe('errors', () => {
  it('handle broken JSON and unknown addresses cleanly', async () => {
    await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{invalid')
      .expect(400);
    const response = await request(app).get('/api/nothing').expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
