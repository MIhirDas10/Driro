import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { addBranch, addDoctor, addPatient, addUser, addWalkIn, logIn } from './helpers.js';

const app = createApp();
const as = (user) => logIn(app, user);
const HOUR = 3_600_000;

let branch, reception, receptionAgent, session;

// A new doctor each time, so sessions at the same hour never clash.
// The default session has 12 slots of 15 minutes and starts tomorrow.
async function addSession({ startsIn = 24 * HOUR, ...extra } = {}) {
  const { doctor } = await addDoctor();
  const startsAt = new Date(Date.now() + startsIn);
  return prisma.doctorSession.create({
    data: {
      doctorId: doctor.id,
      branchId: branch.id,
      slotMinutes: 15,
      startsAt,
      endsAt: new Date(+startsAt + 3 * HOUR),
      ...extra,
    },
  });
}

const book = (agent, slotNumber, extra = {}) =>
  agent.post('/api/appointments').send({ sessionId: session.id, slotNumber, ...extra });

const activeCount = () =>
  prisma.appointment.count({ where: { sessionId: session.id, status: { not: 'CANCELLED' } } });

beforeAll(async () => {
  branch = await addBranch();
  reception = await addUser('RECEPTIONIST', { branchId: branch.id });
  receptionAgent = await as(reception);
});
beforeEach(async () => {
  session = await addSession();
});
afterAll(() => prisma.$disconnect());

describe('free slots', () => {
  it('are public, and never reveal who booked', async () => {
    const { patient } = await addPatient();
    await book(receptionAgent, 3, { patientId: patient.id }).expect(201);

    const response = await request(app).get(`/api/sessions/${session.id}`).expect(200);
    const numbers = response.body.session.freeSlots.map((slot) => slot.slotNumber);
    expect(numbers).toEqual([1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(JSON.stringify(response.body)).not.toContain(patient.fullName);
    expect(JSON.stringify(response.body)).not.toContain(patient.id);
  });

  it('leave out times that have passed and cancelled sessions', async () => {
    const running = await addSession({ startsIn: -HOUR, status: 'RUNNING' });
    const response = await request(app).get(`/api/sessions/${running.id}`).expect(200);
    expect(response.body.session.freeSlots[0].slotNumber).toBe(6); // slots 1 to 5 have started

    const cancelled = await addSession({ status: 'CANCELLED', cancelReason: 'Emergency' });
    const list = await request(app).get('/api/sessions').query({ branchId: branch.id }).expect(200);
    const ids = list.body.sessions.map((item) => item.id);
    expect(ids).toContain(running.id);
    expect(ids).not.toContain(cancelled.id);
  });

  it('show the next free time, and none when every slot is taken', async () => {
    const { patient } = await addPatient();
    await book(receptionAgent, 1, { patientId: patient.id }).expect(201);
    const { body } = await request(app).get(`/api/sessions/${session.id}`).expect(200);
    expect(body.session.nextFreeAt).toBe(body.session.freeSlots[0].startsAt);
    expect(body.session.freeSlots[0].slotNumber).toBe(2);

    const over = await addSession({ startsIn: -3 * HOUR, status: 'RUNNING' });
    const full = await request(app).get(`/api/sessions/${over.id}`).expect(200);
    expect(full.body.session).toMatchObject({ freeSlotCount: 0, nextFreeAt: null });
  });

  it('use the Dhaka calendar day when filtering by date', async () => {
    const other = await addBranch();
    // 1:00 AM on 2 January in Dhaka is still 1 January in UTC.
    const early = await addSession({
      branchId: other.id,
      startsAt: new Date('2035-01-01T19:00:00Z'),
      endsAt: new Date('2035-01-01T21:00:00Z'),
    });
    const on = async (date) =>
      (
        await request(app).get('/api/sessions').query({ branchId: other.id, date }).expect(200)
      ).body.sessions.map((item) => item.id);
    expect(await on('2035-01-02')).toEqual([early.id]);
    expect(await on('2035-01-01')).toEqual([]);
  });
});

describe('booking', () => {
  it('gives one slot to exactly one of 20 patients who press Book together', async () => {
    const people = await Promise.all(Array.from({ length: 20 }, () => addPatient()));
    const agents = await Promise.all(people.map(({ user }) => as(user)));

    const responses = await Promise.all(agents.map((agent) => book(agent, 1)));

    const winners = responses.filter((response) => response.status === 201);
    const others = responses.filter((response) => response.status !== 201);
    expect(winners).toHaveLength(1);
    expect(others).toHaveLength(19);
    for (const response of others) {
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('SLOT_TAKEN');
      expect(response.body.error.details.freeSlots).toHaveLength(11); // offered straight away
    }

    expect(await activeCount()).toBe(1);
    const { id, serial } = winners[0].body.appointment;
    expect(serial).toBe(1);
    // History and messages exist for the winner only.
    const userIds = people.map(({ user }) => user.id);
    expect(await prisma.notification.count({ where: { userId: { in: userIds } } })).toBe(1);
    const history = await prisma.auditLog.findMany({
      where: { action: 'APPOINTMENT_BOOKED', actorId: { in: userIds } },
    });
    expect(history.map((entry) => entry.entityId)).toEqual([id]);
  });

  it('turns five quick clicks by one patient into one booking', async () => {
    const agent = await as((await addPatient()).user);
    const responses = await Promise.all(Array.from({ length: 5 }, () => book(agent, 2)));
    expect(responses.map((response) => response.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(responses.map((response) => response.body.appointment.id)).size).toBe(1);
    expect(await activeCount()).toBe(1);
  });

  it('keeps one slot per patient, even when two are requested together', async () => {
    const agent = await as((await addPatient()).user);
    const responses = await Promise.all([book(agent, 1), book(agent, 2)]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(await activeCount()).toBe(1);
  });

  it('is refused when the doctor cancels at the same moment', async () => {
    const agent = await as((await addPatient()).user);
    let booking;
    await prisma.$transaction(async (tx) => {
      await tx.doctorSession.update({
        where: { id: session.id },
        data: { status: 'CANCELLED', cancelReason: 'Emergency' },
      });
      booking = book(agent, 1).then((response) => response); // starts while the cancellation is unsaved
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    const response = await booking;
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_CLOSED');
    expect(await activeCount()).toBe(0);
  });

  it('refuses slots that have passed or do not exist', async () => {
    const agent = await as((await addPatient()).user);
    await book(agent, 13).expect(400);
    session = await addSession({ startsIn: -HOUR, status: 'RUNNING' });
    expect((await book(agent, 1).expect(409)).body.error.code).toBe('SLOT_PASSED');
  });

  it('refuses two doctors at the same time, and more than five upcoming bookings', async () => {
    const agent = await as((await addPatient()).user);
    await book(agent, 1).expect(201);
    session = await addSession();
    expect((await book(agent, 1).expect(409)).body.error.code).toBe('TIME_CONFLICT');

    for (let day = 2; day <= 5; day += 1) {
      session = await addSession({ startsIn: day * 24 * HOUR });
      await book(agent, 1).expect(201);
    }
    session = await addSession({ startsIn: 6 * 24 * HOUR });
    expect((await book(agent, 1).expect(409)).body.error.code).toBe('TOO_MANY_BOOKINGS');
  });
});

describe('who can book', () => {
  it('needs a login, and only patients and reception may do it', async () => {
    await book(request(app), 1).expect(401);
    for (const user of [await addUser('ADMIN'), (await addDoctor()).user])
      await book(await as(user), 1).expect(403);
  });

  it("stops a patient booking in someone else's name", async () => {
    const [one, two] = [await addPatient(), await addPatient()];
    await book(await as(one.user), 1, { patientId: two.patient.id }).expect(403);
  });

  it('lets reception book a walk-in patient, but only at its own branch', async () => {
    const walkIn = await addWalkIn();
    await book(receptionAgent, 1).expect(400); // no patient chosen
    await book(receptionAgent, 1, { patientId: walkIn.id }).expect(201);
    session = await addSession({ branchId: (await addBranch()).id });
    await book(receptionAgent, 1, { patientId: walkIn.id }).expect(403);
  });
});

describe('cancelling', () => {
  const cancel = (agent, id, body = {}) => agent.post(`/api/appointments/${id}/cancel`).send(body);

  it('frees the slot for someone else, and is safe to repeat', async () => {
    const [first, second] = [
      await as((await addPatient()).user),
      await as((await addPatient()).user),
    ];
    const { id } = (await book(first, 1).expect(201)).body.appointment;
    await cancel(first, id).expect(200);
    expect((await cancel(first, id).expect(200)).body.appointment.status).toBe('CANCELLED');
    await book(second, 1).expect(201);
    expect(
      await prisma.auditLog.count({ where: { entityId: id, action: 'APPOINTMENT_CANCELLED' } }),
    ).toBe(1);
  });

  it('is hidden from other patients and other branches', async () => {
    const owner = await as((await addPatient()).user);
    const { id } = (await book(owner, 1)).body.appointment;
    await cancel(await as((await addPatient()).user), id).expect(404);
    const elsewhere = await addUser('RECEPTIONIST', { branchId: (await addBranch()).id });
    await cancel(await as(elsewhere), id, { reason: 'Not my branch' }).expect(404);
  });

  it('by reception needs a reason, and tells the patient', async () => {
    const { user, patient } = await addPatient();
    const { id } = (await book(receptionAgent, 1, { patientId: patient.id })).body.appointment;
    await cancel(receptionAgent, id).expect(400);
    await cancel(receptionAgent, id, { reason: 'Patient phoned us' }).expect(200);
    const message = await prisma.notification.findFirst({
      where: { userId: user.id, type: 'APPOINTMENT_CANCELLED' },
    });
    expect(message.body).toContain('Patient phoned us');
  });

  it('is refused once the consultation has begun', async () => {
    const agent = await as((await addPatient()).user);
    const { id } = (await book(agent, 1)).body.appointment;
    await prisma.appointment.update({ where: { id }, data: { status: 'IN_CONSULTATION' } });
    expect((await cancel(agent, id).expect(409)).body.error.code).toBe('CANNOT_CANCEL');
  });
});
