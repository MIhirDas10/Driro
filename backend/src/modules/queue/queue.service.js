import { appointmentScope, HELD_OR_DISPLACED, sessionScope } from '../../lib/access.js';
import { writeAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/db.js';
import { AppError, notFound } from '../../lib/errors.js';
import { estimateCallTime, patientsAhead } from '../../lib/queue.js';
import { BOOKABLE_STATUSES, dhakaDate, dhakaDay, slotTimes } from '../../lib/slots.js';
import { announceQueueChange } from './queue.events.js';

const include = {
  branch: { select: { id: true, name: true } },
  doctor: { select: { id: true, speciality: true, user: { select: { fullName: true } } } },
  appointments: {
    where: HELD_OR_DISPLACED,
    include: {
      patient: { select: { id: true, patientNumber: true, fullName: true, phone: true } },
    },
    orderBy: { slotNumber: 'asc' },
  },
};

const sessionSummary = (session) => ({
  id: session.id,
  status: session.status,
  cancelReason: session.cancelReason,
  startsAt: session.startsAt,
  endsAt: session.endsAt,
  branch: session.branch,
  doctor: {
    id: session.doctor.id,
    fullName: session.doctor.user.fullName,
    speciality: session.doctor.speciality,
  },
});

const count = (appointments, status) =>
  appointments.filter((item) => item.status === status).length;

const WAITING_STATUSES = ['BOOKED', 'CHECKED_IN'];

function patientView(session, mine) {
  const waiting =
    WAITING_STATUSES.includes(mine.status) && BOOKABLE_STATUSES.includes(session.status);
  return {
    appointmentId: mine.id,
    serial: mine.slotNumber,
    status: mine.status,
    patientsAhead: waiting ? patientsAhead(session.appointments, mine).length : null,
    estimatedCallAt: waiting ? estimateCallTime(session, session.appointments, mine) : null,
  };
}

const staffView = (session) =>
  session.appointments.map((item) => ({
    appointmentId: item.id,
    serial: item.slotNumber,
    status: item.status,
    slotStartsAt: slotTimes(session, item.slotNumber).startsAt,
    checkedInAt: item.checkedInAt,
    calledAt: item.calledAt,
    needsNewTime: Boolean(item.displacedAt && !item.settledAt),
    patient: item.patient,
  }));

// Staff see the whole list. A patient sees only numbers and their own place.
export async function getQueue(user, sessionId) {
  const session = await prisma.doctorSession.findFirst({
    where: { AND: [{ id: sessionId }, sessionScope(user)] },
    include,
  });
  if (!session) throw notFound('Queue');

  const current = session.appointments.find((item) => item.status === 'IN_CONSULTATION');
  const queue = {
    session: sessionSummary(session),
    nowServing: current?.slotNumber ?? null,
    waitingCount: count(session.appointments, 'CHECKED_IN'),
  };
  if (user.role === 'PATIENT') {
    const mine = session.appointments.find((item) => item.patientId === user.patientId);
    return { ...queue, mine: patientView(session, mine) };
  }
  return { ...queue, currentAppointmentId: current?.id ?? null, patients: staffView(session) };
}

export async function assertCanFollow(user, sessionId) {
  const found = await prisma.doctorSession.findFirst({
    where: { AND: [{ id: sessionId }, sessionScope(user)] },
    select: { id: true },
  });
  if (!found) throw notFound('Queue');
}

// Sessions a staff member works with on one day, whatever their status.
export async function listDaySessions(user, date = dhakaDate()) {
  const { start, end } = dhakaDay(date);
  const sessions = await prisma.doctorSession.findMany({
    where: { AND: [sessionScope(user), { startsAt: { gte: start, lt: end } }] },
    include,
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
  });
  return sessions.map((session) => ({
    ...sessionSummary(session),
    bookedCount: session.appointments.length,
    waitingCount: count(session.appointments, 'CHECKED_IN'),
    completedCount: count(session.appointments, 'COMPLETED'),
  }));
}

function assertActiveToday(session) {
  if (!BOOKABLE_STATUSES.includes(session.status)) {
    throw new AppError(409, 'SESSION_CLOSED', 'This session has ended or was cancelled.');
  }
  if (dhakaDate(session.startsAt) !== dhakaDate()) {
    throw new AppError(409, 'NOT_TODAY', 'This can only be done on the day of the session.');
  }
}

// Someone who was called while away can be checked in again. They keep their
// serial, so they are called next instead of starting over.
const CAN_CHECK_IN = ['BOOKED', 'NO_SHOW'];

export async function checkIn(user, appointmentId) {
  const sessionId = await prisma.$transaction(async (tx) => {
    const found = await tx.appointment.findFirst({
      where: { AND: [{ id: appointmentId }, appointmentScope(user)] },
    });
    if (!found) throw notFound('Appointment');

    // The session cannot be finished or cancelled while someone checks in.
    await tx.$queryRaw`SELECT "id" FROM "doctor_sessions" WHERE "id" = ${found.sessionId}::uuid FOR SHARE`;
    const { session, ...appointment } = await tx.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      include: { session: true },
    });
    if (appointment.status === 'CHECKED_IN') return session.id; // repeated click
    assertActiveToday(session);

    const { count: changed } = await tx.appointment.updateMany({
      where: { id: appointmentId, status: { in: CAN_CHECK_IN } },
      data: { status: 'CHECKED_IN', checkedInAt: new Date(), version: { increment: 1 } },
    });
    if (changed === 0) {
      throw new AppError(409, 'CANNOT_CHECK_IN', 'This appointment can no longer be checked in.');
    }
    await writeAudit(tx, {
      actorId: user.id,
      action: 'APPOINTMENT_CHECKED_IN',
      entityType: 'Appointment',
      entityId: appointmentId,
      before: { status: appointment.status },
      after: { status: 'CHECKED_IN' },
    });
    return session.id;
  });
  announceQueueChange(sessionId);
  return getQueue(user, sessionId);
}

// Only one request at a time may move a queue.
async function lockSession(tx, user, sessionId) {
  await tx.$queryRaw`SELECT "id" FROM "doctor_sessions" WHERE "id" = ${sessionId}::uuid FOR UPDATE`;
  const session = await tx.doctorSession.findFirst({
    where: { AND: [{ id: sessionId }, sessionScope(user)] },
  });
  if (!session) throw notFound('Queue');
  return session;
}

async function closeVisit(tx, user, appointment, outcome) {
  await tx.appointment.update({
    where: { id: appointment.id },
    data: {
      status: outcome,
      completedAt: outcome === 'COMPLETED' ? new Date() : null,
      version: { increment: 1 },
    },
  });
  await writeAudit(tx, {
    actorId: user.id,
    action: outcome === 'COMPLETED' ? 'VISIT_COMPLETED' : 'PATIENT_NOT_PRESENT',
    entityType: 'Appointment',
    entityId: appointment.id,
    before: { status: 'IN_CONSULTATION' },
    after: { status: outcome },
  });
}

async function claimNext(tx, user, sessionId) {
  for (;;) {
    const next = await tx.appointment.findFirst({
      where: { sessionId, status: 'CHECKED_IN' },
      orderBy: { slotNumber: 'asc' },
    });
    if (!next) return;
    const { count: claimed } = await tx.appointment.updateMany({
      where: { id: next.id, status: 'CHECKED_IN' },
      data: { status: 'IN_CONSULTATION', calledAt: new Date(), version: { increment: 1 } },
    });
    // Zero means reception cancelled this person just now, so try the next one.
    if (claimed === 0) continue;
    await writeAudit(tx, {
      actorId: user.id,
      action: 'PATIENT_CALLED',
      entityType: 'Appointment',
      entityId: next.id,
      before: { status: 'CHECKED_IN' },
      after: { status: 'IN_CONSULTATION' },
    });
    return;
  }
}

// Ends the current visit and calls the next patient in one step.
//
// The doctor's screen says who it believes is in the room. If the queue has
// already moved on, nothing changes: a double click cannot skip a patient.
export async function callNext(user, sessionId, { currentAppointmentId, outcome }) {
  const moved = await prisma.$transaction(async (tx) => {
    const session = await lockSession(tx, user, sessionId);
    assertActiveToday(session);

    const current = await tx.appointment.findFirst({
      where: { sessionId, status: 'IN_CONSULTATION' },
    });
    if ((current?.id ?? null) !== currentAppointmentId) return false;

    if (current) await closeVisit(tx, user, current, outcome);
    await claimNext(tx, user, sessionId);
    if (session.status === 'OPEN') {
      await tx.doctorSession.update({
        where: { id: sessionId },
        data: { status: 'RUNNING', version: { increment: 1 } },
      });
    }
    return true;
  });
  if (moved) announceQueueChange(sessionId);
  return { moved, queue: await getQueue(user, sessionId) };
}

export async function finishSession(user, sessionId) {
  const changed = await prisma.$transaction(async (tx) => {
    const session = await lockSession(tx, user, sessionId);
    if (session.status === 'FINISHED') return false; // repeated click
    assertActiveToday(session);

    const waiting = await tx.appointment.count({
      where: { sessionId, status: { in: ['CHECKED_IN', 'IN_CONSULTATION'] } },
    });
    if (waiting > 0) {
      throw new AppError(409, 'PATIENTS_WAITING', 'See the remaining patients before finishing.');
    }
    const { count: absent } = await tx.appointment.updateMany({
      where: { sessionId, status: 'BOOKED' },
      data: { status: 'NO_SHOW', version: { increment: 1 } },
    });
    await tx.doctorSession.update({
      where: { id: sessionId },
      data: { status: 'FINISHED', version: { increment: 1 } },
    });
    await writeAudit(tx, {
      actorId: user.id,
      action: 'SESSION_FINISHED',
      entityType: 'DoctorSession',
      entityId: sessionId,
      before: { status: session.status },
      after: { status: 'FINISHED', markedAbsent: absent },
    });
    return true;
  });
  if (changed) announceQueueChange(sessionId);
  return getQueue(user, sessionId);
}
