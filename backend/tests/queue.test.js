import { once } from 'node:events';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { estimateCallTime, minutesPerPatient, patientsAhead } from '../src/lib/queue.js';
import { countListeners } from '../src/modules/queue/queue.events.js';
import {
  addBranch,
  addDoctor,
  addPatient,
  addUser,
  addWalkIn,
  logIn,
  PASSWORD,
} from './helpers.js';

const app = createApp();
const as = (user) => logIn(app, user);
const MINUTE = 60_000;

let branch, reception, doctor, session;

const addAppointment = async (slotNumber, status = 'BOOKED', patient) =>
  prisma.appointment.create({
    data: {
      sessionId: session.id,
      patientId: (patient ?? (await addWalkIn())).id,
      slotNumber,
      status,
      calledAt: status === 'IN_CONSULTATION' ? new Date() : null,
    },
  });

const callNext = (currentAppointmentId, extra = {}, agent = doctor) =>
  agent.post(`/api/queue/${session.id}/call-next`).send({ currentAppointmentId, ...extra });
const checkIn = (id, agent = reception) => agent.post(`/api/appointments/${id}/check-in`);
const statusOf = async (id) => (await prisma.appointment.findUnique({ where: { id } })).status;

beforeAll(async () => {
  branch = await addBranch();
  reception = await as(await addUser('RECEPTIONIST', { branchId: branch.id }));
});
beforeEach(async () => {
  const added = await addDoctor();
  doctor = await as(added.user);
  const startsAt = new Date(); // always today
  session = await prisma.doctorSession.create({
    data: {
      doctorId: added.doctor.id,
      branchId: branch.id,
      slotMinutes: 15,
      startsAt,
      endsAt: new Date(+startsAt + 180 * MINUTE),
    },
  });
});
afterAll(() => prisma.$disconnect());

describe('waiting time rules', () => {
  const now = new Date('2030-01-01T06:00:00Z');
  const plan = { slotMinutes: 15, startsAt: new Date('2030-01-01T05:00:00Z') };
  const item = (slotNumber, status, extra = {}) => ({
    id: slotNumber,
    slotNumber,
    status,
    ...extra,
  });

  it('stops counting absent people once the queue has moved past them', () => {
    const mine = item(5, 'CHECKED_IN');
    const absent = item(1, 'BOOKED');
    const inRoom = item(2, 'IN_CONSULTATION', { calledAt: now });
    const others = [item(3, 'CHECKED_IN'), item(4, 'BOOKED'), item(6, 'CHECKED_IN')];
    const ahead = patientsAhead([absent, inRoom, ...others, mine], mine);
    expect(ahead.map(({ slotNumber }) => slotNumber)).toEqual([2, 3, 4]);
  });

  it('subtracts the time already spent with the current patient', () => {
    const mine = item(3, 'CHECKED_IN');
    const inRoom = item(1, 'IN_CONSULTATION', { calledAt: new Date(+now - 10 * MINUTE) });
    const all = [inRoom, item(2, 'CHECKED_IN'), mine];
    expect(estimateCallTime(plan, all, mine, now)).toEqual(new Date(+now + 20 * MINUTE)); // 5 + 15
  });

  it('never asks someone who has not arrived to come before their slot', () => {
    const slotNine = new Date('2030-01-01T07:00:00Z');
    expect(estimateCallTime(plan, [], item(9, 'BOOKED'), now)).toEqual(slotNine);
    expect(estimateCallTime(plan, [], item(9, 'CHECKED_IN'), now)).toEqual(now);
  });

  it("follows the doctor's real pace after three finished visits", () => {
    const done = (slotNumber, minutes) =>
      item(slotNumber, 'COMPLETED', {
        calledAt: now,
        completedAt: new Date(+now + minutes * MINUTE),
      });
    expect(minutesPerPatient(plan, [done(1, 5), done(2, 5)])).toBe(15);
    expect(minutesPerPatient(plan, [done(1, 5), done(2, 6), done(3, 7)])).toBe(6);
  });
});

describe('check-in', () => {
  it('works once per patient and is safe to repeat', async () => {
    const { id } = await addAppointment(1);
    await checkIn(id).expect(200);
    await checkIn(id).expect(200);
    expect(await statusOf(id)).toBe('CHECKED_IN');
    const history = { entityId: id, action: 'APPOINTMENT_CHECKED_IN' };
    expect(await prisma.auditLog.count({ where: history })).toBe(1);
  });

  it('is refused on another day, for cancelled bookings and at other branches', async () => {
    const cancelled = await addAppointment(1, 'CANCELLED');
    expect((await checkIn(cancelled.id).expect(409)).body.error.code).toBe('CANNOT_CHECK_IN');

    const { id } = await addAppointment(2);
    const other = await as(await addUser('RECEPTIONIST', { branchId: (await addBranch()).id }));
    await checkIn(id, other).expect(404);

    const tomorrow = new Date(Date.now() + 24 * 60 * MINUTE);
    await prisma.doctorSession.update({
      where: { id: session.id },
      data: { startsAt: tomorrow, endsAt: new Date(+tomorrow + 60 * MINUTE) },
    });
    expect((await checkIn(id).expect(409)).body.error.code).toBe('NOT_TODAY');
  });
});

describe('call next', () => {
  it('calls the lowest serial that has arrived, and completes the current visit', async () => {
    const absent = await addAppointment(1);
    const second = await addAppointment(2, 'CHECKED_IN');
    const third = await addAppointment(3, 'CHECKED_IN');

    const first = await callNext(null).expect(200);
    expect(first.body.queue).toMatchObject({ nowServing: 2, currentAppointmentId: second.id });
    expect(first.body.queue.session.status).toBe('RUNNING');

    await callNext(second.id).expect(200);
    expect(await statusOf(second.id)).toBe('COMPLETED');
    expect(await statusOf(third.id)).toBe('IN_CONSULTATION');
    expect(await statusOf(absent.id)).toBe('BOOKED');
  });

  it('never skips a patient when the button is clicked five times', async () => {
    const waiting = [await addAppointment(1, 'CHECKED_IN'), await addAppointment(2, 'CHECKED_IN')];
    const responses = await Promise.all(Array.from({ length: 5 }, () => callNext(null)));
    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(responses.filter((response) => response.body.moved)).toHaveLength(1);
    expect(await statusOf(waiting[0].id)).toBe('IN_CONSULTATION');
    expect(await statusOf(waiting[1].id)).toBe('CHECKED_IN');
  });

  it('lets someone who was away rejoin with the same serial', async () => {
    const away = await addAppointment(1, 'IN_CONSULTATION');
    const second = await addAppointment(2, 'CHECKED_IN');
    await addAppointment(3, 'CHECKED_IN');

    await callNext(away.id, { outcome: 'NO_SHOW' }).expect(200);
    expect(await statusOf(away.id)).toBe('NO_SHOW');
    await checkIn(away.id).expect(200);
    const response = await callNext(second.id).expect(200);
    expect(response.body.queue.nowServing).toBe(1);
  });

  it("belongs to the session's own doctor", async () => {
    await addAppointment(1, 'CHECKED_IN');
    await callNext(null, {}, await as((await addDoctor()).user)).expect(404);
    await callNext(null, {}, reception).expect(403);
  });
});

describe('finishing', () => {
  it('waits for everyone who has arrived, then marks the absent', async () => {
    const present = await addAppointment(1, 'CHECKED_IN');
    const absent = await addAppointment(2);
    const finish = () => doctor.post(`/api/queue/${session.id}/finish`);
    expect((await finish().expect(409)).body.error.code).toBe('PATIENTS_WAITING');

    await callNext(null).expect(200);
    await callNext(present.id).expect(200);
    expect((await finish().expect(200)).body.queue.session.status).toBe('FINISHED');
    await finish().expect(200);
    expect(await statusOf(absent.id)).toBe('NO_SHOW');
    expect((await checkIn(absent.id).expect(409)).body.error.code).toBe('SESSION_CLOSED');
  });
});

describe('what each person sees', () => {
  it('gives a patient their place, and nothing about other patients', async () => {
    const other = await addWalkIn();
    await addAppointment(1, 'IN_CONSULTATION', other);
    const { user, patient } = await addPatient();
    await addAppointment(2, 'CHECKED_IN', patient);

    const { body } = await (await as(user)).get(`/api/queue/${session.id}`).expect(200);
    expect(body.queue).toMatchObject({ nowServing: 1, mine: { serial: 2, patientsAhead: 1 } });
    expect(body.queue.patients).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain(other.fullName);
    expect(JSON.stringify(body)).not.toContain(other.id);
  });

  it('is closed to patients without a booking, lab staff and other doctors', async () => {
    const lab = await addUser('LAB_TECHNICIAN', { branchId: branch.id });
    for (const user of [(await addPatient()).user, lab, (await addDoctor()).user]) {
      const agent = await as(user);
      await agent.get(`/api/queue/${session.id}`).expect(404);
      await agent.get(`/api/queue/${session.id}/events`).expect(404);
    }
  });
});

describe('live updates', () => {
  let server, baseUrl;
  beforeAll(async () => {
    server = app.listen(0);
    await once(server, 'listening');
    baseUrl = `http://localhost:${server.address().port}/api`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  async function follow(user) {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: PASSWORD });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const stop = new AbortController();
    const response = await fetch(`${baseUrl}/queue/${session.id}/events`, {
      headers: { cookie },
      signal: stop.signal,
    });
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    const waitForMessages = async (total) => {
      while (text.split('event: queue').length - 1 < total) text += (await reader.read()).value;
      return text;
    };
    return { response, waitForMessages, stop: () => stop.abort() };
  }

  it('arrive after a change, carry no patient data, and resume after a lost connection', async () => {
    const { user, patient } = await addPatient();
    const { id } = await addAppointment(1, 'BOOKED', patient);

    const stream = await follow(user);
    expect(stream.response.headers.get('content-type')).toContain('text/event-stream');
    await stream.waitForMessages(1); // sent on connecting
    await checkIn(id).expect(200);
    const text = await stream.waitForMessages(2);
    expect(text).not.toContain(patient.fullName);
    expect(text).not.toContain(patient.id);

    stream.stop();
    await expect.poll(() => countListeners(session.id)).toBe(0); // nothing left behind
    await callNext(null).expect(200); // happens while the patient is offline

    const again = await follow(user);
    await again.waitForMessages(1); // tells the screen to refresh at once
    again.stop();
  });

  it('are not sent when a repeated click changes nothing', async () => {
    const current = await addAppointment(1, 'IN_CONSULTATION');
    const { user, patient } = await addPatient();
    await addAppointment(2, 'CHECKED_IN', patient);
    const stream = await follow(user);
    await stream.waitForMessages(1);
    await callNext(null).expect(200); // out of date: serial 1 is already inside
    await callNext(current.id).expect(200);
    const text = await stream.waitForMessages(2);
    expect(text.split('event: queue')).toHaveLength(3);
    stream.stop();
  });
});
