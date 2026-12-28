import { appointmentScope } from '../../lib/access.js';
import { writeAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/db.js';
import { AppError, forbidden, isUniqueViolation, notFound } from '../../lib/errors.js';
import {
  BOOKABLE_STATUSES,
  countSlots,
  dhakaTime,
  freeSlots,
  overlaps,
  slotTimes,
} from '../../lib/slots.js';
import { announceQueueChange } from '../queue/queue.events.js';

const MAX_UPCOMING = 5; // stops one account from holding many slots

const include = {
  patient: { select: { id: true, patientNumber: true, fullName: true, userId: true } },
  session: {
    include: {
      branch: { select: { id: true, name: true } },
      doctor: { select: { id: true, speciality: true, user: { select: { fullName: true } } } },
    },
  },
};

const toAppointment = ({ id, status, slotNumber, version, patient, session, ...rest }) => ({
  id,
  status,
  needsNewTime: Boolean(rest.displacedAt && !rest.settledAt),
  cancelReason: rest.displacedAt ? session.cancelReason : null,
  serial: slotNumber,
  ...slotTimes(session, slotNumber),
  version,
  patient: { id: patient.id, patientNumber: patient.patientNumber, fullName: patient.fullName },
  sessionId: session.id,
  branch: session.branch,
  doctor: {
    id: session.doctor.id,
    fullName: session.doctor.user.fullName,
    speciality: session.doctor.speciality,
  },
});

const findActive = (db, sessionId, patientId) =>
  db.appointment.findFirst({
    where: { sessionId, patientId, status: { not: 'CANCELLED' } },
    include,
  });

const alreadyInSession = (appointment) =>
  new AppError(
    409,
    'ALREADY_BOOKED',
    `You already have serial ${appointment.slotNumber} in this session.`,
  );

function choosePatientId(user, requestedId) {
  if (user.role === 'PATIENT') {
    if (requestedId && requestedId !== user.patientId) throw forbidden();
    return user.patientId;
  }
  if (!requestedId) {
    throw new AppError(400, 'INVALID_INPUT', 'Please check the highlighted fields.', {
      patientId: 'Choose a patient.',
    });
  }
  return requestedId;
}

export async function bookAppointment(user, { patientId: requestedId, ...details }) {
  const { sessionId } = details;
  const patientId = choosePatientId(user, requestedId);
  try {
    const result = await prisma.$transaction((tx) => book(tx, user, { ...details, patientId }));
    if (result.created) announceQueueChange(sessionId);
    return result;
  } catch (error) {
    // The unique index decided the race: someone else got this slot first.
    if (isUniqueViolation(error)) throw await slotTaken(sessionId);
    throw error;
  }
}

async function book(tx, user, { sessionId, slotNumber, patientId, rescheduledFromId }) {
  // Locks are always taken in this order (patient, then session) to avoid deadlocks.
  // The patient lock makes a double click wait, so the second request sees the first.
  const [patient] = await tx.$queryRaw`
    SELECT "id" FROM "patients" WHERE "id" = ${patientId}::uuid FOR NO KEY UPDATE`;
  if (!patient) throw notFound('Patient');

  // The session cannot be cancelled while a booking is being saved. Many
  // patients can share this lock, so bookings do not wait for each other.
  await tx.$queryRaw`SELECT "id" FROM "doctor_sessions" WHERE "id" = ${sessionId}::uuid FOR SHARE`;
  const session = await tx.doctorSession.findUnique({ where: { id: sessionId } });
  if (!session) throw notFound('Session');
  if (user.role === 'RECEPTIONIST' && session.branchId !== user.branchId) throw forbidden();

  // A repeated request returns the first booking instead of an error.
  const existing = await findActive(tx, sessionId, patientId);
  if (existing?.slotNumber === slotNumber)
    return { appointment: toAppointment(existing), created: false };
  if (existing) throw alreadyInSession(existing);

  const times = slotTimes(session, slotNumber);
  if (!BOOKABLE_STATUSES.includes(session.status)) {
    throw new AppError(
      409,
      'SESSION_CLOSED',
      'This session is no longer taking bookings. Please choose another one.',
    );
  }
  if (slotNumber > countSlots(session)) {
    throw new AppError(400, 'INVALID_INPUT', 'Please check the highlighted fields.', {
      slotNumber: 'This slot does not exist.',
    });
  }
  if (times.startsAt <= new Date()) {
    throw new AppError(
      409,
      'SLOT_PASSED',
      'This time has already passed. Please choose a later slot.',
    );
  }
  // Not limited when replacing a visit the clinic cancelled: that was not their choice.
  const isLimited = user.role === 'PATIENT' && !rescheduledFromId;
  await checkOtherBookings(tx, patientId, times, isLimited);
  if (rescheduledFromId) await settleDisplaced(tx, user, rescheduledFromId, patientId);

  const appointment = await tx.appointment.create({
    data: { sessionId, patientId, slotNumber, rescheduledFromId },
    include,
  });
  await writeAudit(tx, {
    actorId: user.id,
    action: 'APPOINTMENT_BOOKED',
    entityType: 'Appointment',
    entityId: appointment.id,
    after: { sessionId, patientId, slotNumber, rescheduledFromId, status: 'BOOKED' },
  });
  await notify(
    tx,
    appointment,
    'APPOINTMENT_BOOKED',
    'Appointment booked',
    (details) => `${details} Your serial is ${slotNumber}.`,
  );
  return { appointment: toAppointment(appointment), created: true };
}

// The patient is locked, so two requests cannot both replace the same visit.
async function settleDisplaced(tx, user, id, patientId) {
  const lost = await tx.appointment.findFirst({
    where: { AND: [{ id, patientId, displacedAt: { not: null } }, appointmentScope(user)] },
    include: { rescheduledTo: { select: { id: true } } },
  });
  if (!lost) throw notFound('Appointment');
  if (lost.rescheduledTo) {
    throw new AppError(409, 'ALREADY_RESCHEDULED', 'This visit already has a new time.');
  }
  await tx.appointment.update({
    where: { id },
    data: { settledAt: new Date(), version: { increment: 1 } },
  });
}

async function checkOtherBookings(tx, patientId, times, isLimited) {
  const others = await tx.appointment.findMany({
    where: {
      patientId,
      status: { in: ['BOOKED', 'CHECKED_IN'] },
      session: { endsAt: { gt: new Date() } },
    },
    include: { session: true },
  });
  if (others.some((other) => overlaps(times, slotTimes(other.session, other.slotNumber)))) {
    throw new AppError(409, 'TIME_CONFLICT', 'There is already another appointment at this time.');
  }
  if (isLimited && others.length >= MAX_UPCOMING) {
    throw new AppError(
      409,
      'TOO_MANY_BOOKINGS',
      `You can hold up to ${MAX_UPCOMING} upcoming appointments. Cancel one to book another.`,
    );
  }
}

// Includes the slots still free, so the screen can offer them straight away.
async function slotTaken(sessionId) {
  const session = await prisma.doctorSession.findUnique({
    where: { id: sessionId },
    include: {
      appointments: { where: { status: { not: 'CANCELLED' } }, select: { slotNumber: true } },
    },
  });
  const free = freeSlots(
    session,
    session.appointments.map((appointment) => appointment.slotNumber),
  );
  return new AppError(
    409,
    'SLOT_TAKEN',
    'Someone just booked this slot. Please choose another one.',
    undefined,
    { freeSlots: free },
  );
}

// Walk-in patients have no login, so there is nobody to notify in the app.
async function notify(tx, appointment, type, title, writeBody) {
  if (!appointment.patient.userId) return;
  const { doctor, branch } = appointment.session;
  const time = dhakaTime(slotTimes(appointment.session, appointment.slotNumber).startsAt);
  await tx.notification.create({
    data: {
      userId: appointment.patient.userId,
      type,
      title,
      body: writeBody(`${doctor.user.fullName}, ${branch.name}, ${time}.`),
    },
  });
}

export async function listAppointments(user, { sessionId }) {
  const appointments = await prisma.appointment.findMany({
    where: { AND: [appointmentScope(user), { sessionId }] },
    include,
    orderBy: [{ session: { startsAt: 'desc' } }, { slotNumber: 'asc' }, { createdAt: 'asc' }],
    take: 100,
  });
  return appointments.map(toAppointment);
}

export async function cancelAppointment(user, id, reason) {
  const cancelled = await prisma.$transaction(async (tx) => {
    const appointment = await tx.appointment.findFirst({
      where: { AND: [{ id }, appointmentScope(user)] },
      include,
    });
    if (!appointment) throw notFound('Appointment');
    if (appointment.status === 'CANCELLED') return toAppointment(appointment); // repeated click

    const byPatient = user.role === 'PATIENT';
    const cancellable = byPatient ? ['BOOKED'] : ['BOOKED', 'CHECKED_IN'];
    const started = slotTimes(appointment.session, appointment.slotNumber).startsAt <= new Date();
    if (!cancellable.includes(appointment.status) || (byPatient && started)) {
      throw new AppError(409, 'CANNOT_CANCEL', 'This appointment can no longer be cancelled.');
    }

    // Changes the row only if nobody else changed it since it was read above.
    const { count } = await tx.appointment.updateMany({
      where: { id, version: appointment.version },
      data: { status: 'CANCELLED', version: { increment: 1 } },
    });
    if (count === 0) {
      throw new AppError(
        409,
        'CHANGED_BY_SOMEONE_ELSE',
        'This appointment was just changed. Please refresh and try again.',
      );
    }

    await writeAudit(tx, {
      actorId: user.id,
      action: 'APPOINTMENT_CANCELLED',
      entityType: 'Appointment',
      entityId: id,
      before: { status: appointment.status },
      after: { status: 'CANCELLED' },
      reason,
    });
    if (!byPatient) {
      await notify(
        tx,
        appointment,
        'APPOINTMENT_CANCELLED',
        'Appointment cancelled',
        (details) => `${details} Reason: ${reason}`,
      );
    }
    return toAppointment({ ...appointment, status: 'CANCELLED', version: appointment.version + 1 });
  });
  announceQueueChange(cancelled.sessionId);
  return cancelled;
}
