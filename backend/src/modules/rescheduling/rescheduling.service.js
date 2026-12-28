import { appointmentScope, sessionScope } from '../../lib/access.js';
import { writeAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/db.js';
import { AppError, notFound } from '../../lib/errors.js';
import { BOOKABLE_STATUSES, dhakaTime, freeSlots, overlaps, slotTimes } from '../../lib/slots.js';
import { announceQueueChange } from '../queue/queue.events.js';

const DAYS_AHEAD = 14;
const OFFERS_PER_GROUP = 3;
const NOT_YET_SEEN = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'];

const sessionInclude = {
  branch: { select: { id: true, name: true } },
  doctor: { select: { id: true, speciality: true, user: { select: { fullName: true } } } },
};

const toDoctor = ({ id, speciality, user }) => ({ id, speciality, fullName: user.fullName });

// Cancels the session, every open booking and tells every patient in one
// transaction, so it is never possible for only some of them to be told.
export async function cancelSession(user, sessionId, reason) {
  const result = await prisma.$transaction(async (tx) => {
    // Bookings and check-ins share a lock on this row. This waits for the ones
    // being saved, and later ones find the session cancelled.
    await tx.$queryRaw`SELECT "id" FROM "doctor_sessions" WHERE "id" = ${sessionId}::uuid FOR UPDATE`;
    const session = await tx.doctorSession.findFirst({
      where: { AND: [{ id: sessionId }, sessionScope(user)] },
      include: sessionInclude,
    });
    if (!session) throw notFound('Session');
    if (session.status === 'CANCELLED') return { changed: false }; // repeated click
    if (!BOOKABLE_STATUSES.includes(session.status) || session.endsAt <= new Date()) {
      throw new AppError(409, 'SESSION_CLOSED', 'This session has already ended.');
    }

    await tx.doctorSession.update({
      where: { id: sessionId },
      data: { status: 'CANCELLED', cancelReason: reason, version: { increment: 1 } },
    });
    const affected = await tx.appointment.updateManyAndReturn({
      where: { sessionId, status: { in: NOT_YET_SEEN } },
      data: { status: 'CANCELLED', displacedAt: new Date(), version: { increment: 1 } },
      include: { patient: { select: { userId: true } } },
    });

    await tx.notification.createMany({
      data: affected
        .filter(({ patient }) => patient.userId)
        .map(({ patient, slotNumber }) => ({
          userId: patient.userId,
          type: 'SESSION_CANCELLED',
          title: 'Your doctor is not available',
          body:
            `${session.doctor.user.fullName}, ${session.branch.name}, ` +
            `${dhakaTime(slotTimes(session, slotNumber).startsAt)} is cancelled. ` +
            `Please choose a new time in My appointments. Reason: ${reason}`,
        })),
    });
    await writeAudit(tx, {
      actorId: user.id,
      action: 'SESSION_CANCELLED',
      entityType: 'DoctorSession',
      entityId: sessionId,
      before: { status: session.status },
      after: { status: 'CANCELLED', affectedAppointmentIds: affected.map(({ id }) => id) },
      reason,
    });
    return { changed: true };
  });

  if (result.changed) announceQueueChange(sessionId);
  return summarise(sessionId);
}

async function summarise(sessionId) {
  const affected = await prisma.appointment.findMany({
    where: { sessionId, displacedAt: { not: null } },
    select: { patient: { select: { userId: true } } },
  });
  const notifiedCount = affected.filter(({ patient }) => patient.userId).length;
  return {
    id: sessionId,
    status: 'CANCELLED',
    affectedCount: affected.length,
    notifiedCount,
    toCallCount: affected.length - notifiedCount, // walk-ins without an account
  };
}

// Everyone who lost a slot is looking for a new one at the same moment. Offering
// the slot closest to their old serial spreads them out and keeps their order.
const closestSlot = (slots, serial) =>
  slots.reduce((best, slot) =>
    Math.abs(slot.slotNumber - serial) < Math.abs(best.slotNumber - serial) ? slot : best,
  );

// The same doctor first, then other doctors with the same speciality.
export async function suggestTimes(user, appointmentId) {
  const lost = await prisma.appointment.findFirst({
    where: { AND: [{ id: appointmentId, displacedAt: { not: null } }, appointmentScope(user)] },
    include: { session: { include: sessionInclude } },
  });
  if (!lost) throw notFound('Appointment');

  const now = new Date();
  const { doctor, branchId } = lost.session;
  const [sessions, otherBookings] = await Promise.all([
    prisma.doctorSession.findMany({
      where: {
        status: { in: BOOKABLE_STATUSES },
        endsAt: { gt: now },
        startsAt: { lt: new Date(+now + DAYS_AHEAD * 24 * 3_600_000) },
        doctor: { speciality: doctor.speciality },
        branchId: user.role === 'RECEPTIONIST' ? user.branchId : undefined, // where they may book
      },
      include: {
        ...sessionInclude,
        appointments: {
          where: { status: { not: 'CANCELLED' } },
          select: { slotNumber: true, patientId: true },
        },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.appointment.findMany({
      where: { patientId: lost.patientId, status: { in: ['BOOKED', 'CHECKED_IN'] } },
      include: { session: true },
    }),
  ]);
  const busyTimes = otherBookings.map((item) => slotTimes(item.session, item.slotNumber));

  const offers = sessions
    .filter((session) => session.appointments.every((item) => item.patientId !== lost.patientId))
    .flatMap((session) => {
      const free = freeSlots(
        session,
        session.appointments.map((item) => item.slotNumber),
        now,
      ).filter((slot) => !busyTimes.some((busy) => overlaps(slot, busy)));
      if (free.length === 0) return [];
      const slot = closestSlot(free, lost.slotNumber);
      return {
        sessionId: session.id,
        serial: slot.slotNumber,
        startsAt: slot.startsAt,
        doctor: toDoctor(session.doctor),
        branch: session.branch,
        isSameDoctor: session.doctorId === doctor.id,
        isSameBranch: session.branchId === branchId,
      };
    });
  return [
    ...offers.filter((offer) => offer.isSameDoctor).slice(0, OFFERS_PER_GROUP),
    ...offers.filter((offer) => !offer.isSameDoctor).slice(0, OFFERS_PER_GROUP),
  ];
}

// Everyone still owed a new time. Those without an account come first, because
// a phone call is the only way they will hear about it.
export async function listFollowUps(user) {
  const appointments = await prisma.appointment.findMany({
    where: { AND: [appointmentScope(user), { displacedAt: { not: null }, settledAt: null }] },
    include: {
      patient: {
        select: { id: true, patientNumber: true, fullName: true, phone: true, userId: true },
      },
      session: { include: sessionInclude },
    },
    orderBy: [{ session: { startsAt: 'asc' } }, { slotNumber: 'asc' }],
  });
  return appointments
    .map(({ id, slotNumber, patient: { userId, ...patient }, session }) => ({
      appointmentId: id,
      serial: slotNumber,
      startsAt: slotTimes(session, slotNumber).startsAt,
      reason: session.cancelReason,
      doctor: toDoctor(session.doctor),
      branch: session.branch,
      patient,
      hasAccount: Boolean(userId),
    }))
    .sort((a, b) => a.hasAccount - b.hasAccount);
}

// For a patient who was reached but does not want a new time.
export async function closeFollowUp(user, appointmentId, note) {
  await prisma.$transaction(async (tx) => {
    const appointment = await tx.appointment.findFirst({
      where: { AND: [{ id: appointmentId, displacedAt: { not: null } }, appointmentScope(user)] },
    });
    if (!appointment) throw notFound('Appointment');
    const { count } = await tx.appointment.updateMany({
      where: { id: appointmentId, settledAt: null },
      data: { settledAt: new Date(), version: { increment: 1 } },
    });
    if (count === 0) return; // repeated click, or the patient has just chosen a time
    await writeAudit(tx, {
      actorId: user.id,
      action: 'FOLLOW_UP_CLOSED',
      entityType: 'Appointment',
      entityId: appointmentId,
      reason: note,
    });
  });
}
