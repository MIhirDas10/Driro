import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { addBranch, addDoctor, addPatient, addUser, addWalkIn, logIn } from './helpers.js';

const app = createApp();
const as = (user) => logIn(app, user);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const REASON = 'The doctor is unwell.';

let branch, reception, doctor, doctorAgent, session, speciality;

// Twelve slots of 15 minutes. Starts tomorrow unless told otherwise.
const addSession = (doctorId, startsIn = DAY, extra = {}) => {
  const startsAt = new Date(Date.now() + startsIn);
  const endsAt = new Date(+startsAt + 3 * HOUR);
  return prisma.doctorSession.create({
    data: { doctorId, branchId: branch.id, slotMinutes: 15, startsAt, endsAt, ...extra },
  });
};
const addAppointment = (patient, slotNumber, status = 'BOOKED') =>
  prisma.appointment.create({
    data: { sessionId: session.id, patientId: patient.id, slotNumber, status },
  });
const cancel = (agent = doctorAgent, reason = REASON) =>
  agent.post(`/api/sessions/${session.id}/cancel`).send({ reason });
const newTimes = async (agent, id) =>
  (await agent.get(`/api/appointments/${id}/new-times`).expect(200)).body.offers;
const move = (agent, id, { sessionId, serial }, extra = {}) =>
  agent
    .post('/api/appointments')
    .send({ sessionId, slotNumber: serial, rescheduledFromId: id, ...extra });
const followUps = async (agent = reception) =>
  (await agent.get('/api/follow-ups').expect(200)).body.followUps;

beforeAll(async () => {
  branch = await addBranch();
  reception = await as(await addUser('RECEPTIONIST', { branchId: branch.id }));
});
beforeEach(async () => {
  const added = await addDoctor();
  doctor = added.doctor;
  speciality = `Speciality ${doctor.id}`; // keeps other tests out of the suggestions
  await prisma.doctor.update({ where: { id: doctor.id }, data: { speciality } });
  doctorAgent = await as(added.user);
  session = await addSession(doctor.id);
});
afterAll(() => prisma.$disconnect());

describe('cancelling a session', () => {
  it('cancels every open booking, tells each patient and lists walk-ins to call', async () => {
    const online = await addPatient();
    const arrived = await addPatient();
    const seen = await addPatient();
    const left = await addPatient();
    const walkIn = await addWalkIn();
    await addAppointment(seen.patient, 1, 'COMPLETED');
    await addAppointment(arrived.patient, 2, 'CHECKED_IN');
    await addAppointment(online.patient, 3);
    await addAppointment(walkIn, 4);
    await addAppointment(left.patient, 5, 'CANCELLED');

    const { body } = await cancel().expect(200);
    expect(body.session).toMatchObject({ affectedCount: 3, notifiedCount: 2, toCallCount: 1 });

    const told = await prisma.notification.findMany({ where: { type: 'SESSION_CANCELLED' } });
    const toldIds = told.map((item) => item.userId);
    expect(toldIds).toEqual(expect.arrayContaining([online.user.id, arrived.user.id]));
    expect(toldIds).not.toContain(seen.user.id); // already seen by the doctor
    expect(toldIds).not.toContain(left.user.id); // had cancelled earlier
    expect(told.find((item) => item.userId === online.user.id).body).toContain(REASON);

    const list = await followUps();
    expect(list.map((item) => item.serial)).toEqual([4, 2, 3]); // the walk-in comes first
    expect(list[0]).toMatchObject({ hasAccount: false, patient: { phone: walkIn.phone } });
  });

  it('changes nothing when clicked twice at the same moment', async () => {
    const { user, patient } = await addPatient();
    await addAppointment(patient, 1);
    const answers = await Promise.all([cancel(), cancel(reception), cancel()]);
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
    expect(answers.map((answer) => answer.body.session.affectedCount)).toEqual([1, 1, 1]);
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { action: 'SESSION_CANCELLED', entityId: session.id },
      }),
    ).toBe(1);
  });

  it('leaves nobody behind when patients book while it is being cancelled', async () => {
    const people = await Promise.all(Array.from({ length: 12 }, addPatient));
    const agents = await Promise.all(people.map(({ user }) => as(user)));
    const book = (agent, index) =>
      agent.post('/api/appointments').send({ sessionId: session.id, slotNumber: index + 1 });

    const half = agents.slice(0, 6).map((agent, index) => book(agent, index));
    const cancelling = cancel();
    const rest = agents.slice(6).map((agent, index) => book(agent, index + 6));
    const answers = await Promise.all([...half, ...rest]);
    await cancelling.expect(200);

    // Each patient was either refused, or booked and then told about it.
    for (const [index, answer] of answers.entries()) {
      expect([201, 409]).toContain(answer.status);
      const notices = await prisma.notification.count({
        where: { userId: people[index].user.id, type: 'SESSION_CANCELLED' },
      });
      expect(notices).toBe(answer.status === 201 ? 1 : 0);
    }
    const stillBooked = { sessionId: session.id, status: { not: 'CANCELLED' } };
    expect(await prisma.appointment.count({ where: stillBooked })).toBe(0);
  });

  // The next two hold one side open, so the order does not depend on luck.
  const pause = () => new Promise((resolve) => setTimeout(resolve, 300));

  it('waits for a booking that is still being saved, and includes it', async () => {
    const { user, patient } = await addPatient();
    let cancelling;
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "doctor_sessions" WHERE "id" = ${session.id}::uuid FOR SHARE`;
      cancelling = cancel().then((answer) => answer);
      await pause();
      await tx.appointment.create({
        data: { sessionId: session.id, patientId: patient.id, slotNumber: 1 },
      });
    });
    expect((await cancelling).body.session.affectedCount).toBe(1);
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(1);
  });

  it('makes a booking wait for a cancellation that is still being saved', async () => {
    const patient = await as((await addPatient()).user);
    let booking;
    await prisma.$transaction(async (tx) => {
      await tx.doctorSession.update({
        where: { id: session.id },
        data: { status: 'CANCELLED', cancelReason: REASON },
      });
      booking = patient
        .post('/api/appointments')
        .send({ sessionId: session.id, slotNumber: 1 })
        .then((answer) => answer);
      await pause();
    });
    const answer = await booking;
    expect(answer.status).toBe(409);
    expect(answer.body.error.code).toBe('SESSION_CLOSED');
  });

  it('needs a reason and the right person', async () => {
    const other = await as((await addDoctor()).user);
    const otherBranch = await addBranch();
    const elsewhere = await as(await addUser('RECEPTIONIST', { branchId: otherBranch.id }));
    const patient = await as((await addPatient()).user);
    await cancel(doctorAgent, ' ').expect(400);
    await cancel(other).expect(404);
    await cancel(elsewhere).expect(404);
    await cancel(patient).expect(403);
    expect((await prisma.doctorSession.findUnique({ where: { id: session.id } })).status).toBe(
      'OPEN',
    );
  });

  it('refuses a session that has already ended', async () => {
    session = await addSession(doctor.id, -4 * HOUR);
    const { body } = await cancel().expect(409);
    expect(body.error.code).toBe('SESSION_CLOSED');
  });

  it('still explains itself to a patient whose queue page is open', async () => {
    const { user, patient } = await addPatient();
    await addAppointment(patient, 1);
    await cancel().expect(200);
    const { body } = await (await as(user)).get(`/api/queue/${session.id}`).expect(200);
    expect(body.queue.session).toMatchObject({ status: 'CANCELLED', cancelReason: REASON });
    expect(body.queue.mine.status).toBe('CANCELLED');
  });
});

describe('choosing a new time', () => {
  it('offers the same doctor first, then the same speciality', async () => {
    const colleague = (await addDoctor()).doctor;
    await prisma.doctor.update({ where: { id: colleague.id }, data: { speciality } });
    const sooner = await addSession(colleague.id, DAY);
    const later = await addSession(doctor.id, 3 * DAY);
    await addSession((await addDoctor()).doctor.id, DAY); // another speciality
    const { user, patient } = await addPatient();
    const lost = await addAppointment(patient, 5);
    await cancel().expect(200);

    const offers = await newTimes(await as(user), lost.id);
    expect(offers.map((offer) => offer.sessionId)).toEqual([later.id, sooner.id]);
    expect(offers.map((offer) => offer.isSameDoctor)).toEqual([true, false]);
  });

  it('gives each patient the slot closest to their old serial', async () => {
    const next = await addSession(doctor.id, 2 * DAY);
    const people = await Promise.all(Array.from({ length: 6 }, addPatient));
    const lost = [];
    for (const [index, { patient }] of people.entries()) {
      lost.push(await addAppointment(patient, index + 1));
    }
    await cancel().expect(200);

    // All six accept their first offer together, and nobody loses out.
    const agents = await Promise.all(people.map(({ user }) => as(user)));
    const answers = await Promise.all(
      agents.map(async (agent, index) => {
        const [offer] = await newTimes(agent, lost[index].id);
        return move(agent, lost[index].id, offer);
      }),
    );
    expect(answers.map((answer) => answer.status)).toEqual(Array(6).fill(201));
    const moved = await prisma.appointment.findMany({
      where: { sessionId: next.id },
      orderBy: { slotNumber: 'asc' },
    });
    expect(moved.map((item) => item.rescheduledFromId)).toEqual(lost.map((item) => item.id));
    expect((await followUps()).filter((item) => item.doctor.id === doctor.id)).toEqual([]);
  });

  it('skips times that clash with another visit', async () => {
    const next = await addSession(doctor.id, 2 * DAY);
    const colleague = (await addDoctor()).doctor;
    const clash = await addSession(colleague.id, 0, {
      startsAt: next.startsAt,
      endsAt: next.endsAt,
    });
    const { user, patient } = await addPatient();
    await prisma.appointment.create({
      data: { sessionId: clash.id, patientId: patient.id, slotNumber: 3 },
    });
    const lost = await addAppointment(patient, 3);
    await cancel().expect(200);
    const [offer] = await newTimes(await as(user), lost.id);
    expect(offer).toMatchObject({ sessionId: next.id, serial: 2 });
  });

  it('replaces a visit once, even with two requests at the same moment', async () => {
    const next = await addSession(doctor.id, 2 * DAY);
    const other = await addSession(doctor.id, 3 * DAY);
    const { user, patient } = await addPatient();
    const lost = await addAppointment(patient, 1);
    await cancel().expect(200);
    const agent = await as(user);
    const answers = await Promise.all([
      move(agent, lost.id, { sessionId: next.id, serial: 1 }),
      move(agent, lost.id, { sessionId: other.id, serial: 1 }),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
  });

  it('cannot use somebody else’s visit, or one the patient cancelled', async () => {
    const next = await addSession(doctor.id, 2 * DAY);
    const owner = await addPatient();
    const lost = await addAppointment(owner.patient, 1);
    const cancelledByPatient = await addAppointment(owner.patient, 2, 'CANCELLED');
    await cancel().expect(200);
    const stranger = await as((await addPatient()).user);
    await stranger.get(`/api/appointments/${lost.id}/new-times`).expect(404);
    await move(stranger, lost.id, { sessionId: next.id, serial: 1 }).expect(404);
    const agent = await as(owner.user);
    await move(agent, cancelledByPatient.id, { sessionId: next.id, serial: 1 }).expect(404);
  });
});

describe('following up with patients', () => {
  it('lets reception move a walk-in, which clears them from the list', async () => {
    await addSession(doctor.id, 2 * DAY);
    const walkIn = await addWalkIn();
    const lost = await addAppointment(walkIn, 1);
    await cancel().expect(200);
    const isListed = async () => (await followUps()).some((item) => item.appointmentId === lost.id);
    expect(await isListed()).toBe(true);

    const [offer] = await newTimes(reception, lost.id);
    await move(reception, lost.id, offer, { patientId: walkIn.id }).expect(201);
    expect(await isListed()).toBe(false);
  });

  it('closes with a note, and stays inside the branch', async () => {
    const lost = await addAppointment(await addWalkIn(), 1);
    await cancel().expect(200);
    const otherBranch = await addBranch();
    const elsewhere = await as(await addUser('RECEPTIONIST', { branchId: otherBranch.id }));
    const close = (agent, note) => agent.post(`/api/follow-ups/${lost.id}/close`).send({ note });

    expect(await followUps(elsewhere)).toEqual([]);
    await close(elsewhere, 'Called').expect(404);
    await close(reception, '').expect(400);
    await close(reception, 'Called, will come back next month').expect(204);
    await close(reception, 'Called again').expect(204);
    expect((await followUps()).some((item) => item.appointmentId === lost.id)).toBe(false);
    expect(
      await prisma.auditLog.count({ where: { action: 'FOLLOW_UP_CLOSED', entityId: lost.id } }),
    ).toBe(1);
  });
});

describe('notifications', () => {
  it('are private, and only the ones shown are marked as read', async () => {
    const { user, patient } = await addPatient();
    await addAppointment(patient, 1);
    await cancel().expect(200);
    const agent = await as(user);
    const stranger = await as((await addPatient()).user);

    const { body } = await agent.get('/api/notifications').expect(200);
    expect(body).toMatchObject({ unreadCount: 1, notifications: [{ readAt: null }] });
    const ids = [body.notifications[0].id];
    expect((await stranger.get('/api/notifications').expect(200)).body.notifications).toEqual([]);

    await stranger.post('/api/notifications/read').send({ ids }).expect(204);
    expect((await agent.get('/api/notifications')).body.unreadCount).toBe(1);
    await agent.post('/api/notifications/read').send({ ids }).expect(204);
    expect((await agent.get('/api/notifications')).body.unreadCount).toBe(0);
  });
});
