import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { prisma } from '../src/lib/db.js';

export const PASSWORD = 'test-password-only';
const passwordHash = bcrypt.hashSync(PASSWORD, 4); // cheap hash keeps tests fast

export const uniquePhone = () => `01${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;

export const addBranch = () =>
  prisma.branch.create({ data: { code: randomUUID(), name: 'Test', address: 'Test', phone: '0' } });

export const addUser = (role, extra = {}) =>
  prisma.user.create({
    data: { email: `${randomUUID()}@clinic.test`, passwordHash, fullName: 'Test', role, ...extra },
  });

export const addWalkIn = (extra = {}) =>
  prisma.patient.create({
    data: {
      fullName: `P ${randomUUID()}`,
      phone: uniquePhone(),
      dateOfBirth: new Date('1990-01-01'),
      gender: 'OTHER',
      ...extra,
    },
  });

export async function addPatient() {
  const user = await addUser('PATIENT');
  return { user, patient: await addWalkIn({ userId: user.id }) };
}

export async function addDoctor() {
  const user = await addUser('DOCTOR');
  const doctor = await prisma.doctor.create({
    data: { userId: user.id, speciality: 'Medicine', qualifications: 'MBBS' },
  });
  return { user, doctor };
}

// Logs in through the real endpoint and keeps the cookie.
export async function logIn(app, user) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: user.email, password: PASSWORD }).expect(200);
  return agent;
}
