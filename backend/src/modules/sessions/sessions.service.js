import { prisma } from '../../lib/db.js';
import { notFound } from '../../lib/errors.js';
import { BOOKABLE_STATUSES, countSlots, dhakaDay, freeSlots } from '../../lib/slots.js';

const DAYS_AHEAD = 14;

const include = {
  branch: { select: { id: true, name: true, address: true } },
  doctor: {
    select: {
      id: true,
      speciality: true,
      qualifications: true,
      user: { select: { fullName: true } },
    },
  },
  // Slot numbers only. Who booked them must never reach this public endpoint.
  appointments: { where: { status: { not: 'CANCELLED' } }, select: { slotNumber: true } },
};

const takenNumbers = (session) => session.appointments.map((appointment) => appointment.slotNumber);

const describe = (session, free) => ({
  id: session.id,
  status: session.status,
  startsAt: session.startsAt,
  endsAt: session.endsAt,
  slotMinutes: session.slotMinutes,
  branch: session.branch,
  doctor: {
    id: session.doctor.id,
    fullName: session.doctor.user.fullName,
    speciality: session.doctor.speciality,
    qualifications: session.doctor.qualifications,
  },
  totalSlots: countSlots(session),
  freeSlotCount: free.length,
  nextFreeAt: free[0]?.startsAt ?? null,
});

const toSession = (session) => describe(session, freeSlots(session, takenNumbers(session)));

export async function listSessions({ branchId, doctorId, speciality, date }) {
  const now = new Date();
  const day = date
    ? dhakaDay(date)
    : { start: now, end: new Date(+now + DAYS_AHEAD * 24 * 3_600_000) };

  const sessions = await prisma.doctorSession.findMany({
    where: {
      status: { in: BOOKABLE_STATUSES },
      endsAt: { gt: now },
      startsAt: { gte: date ? day.start : undefined, lt: day.end },
      branchId,
      doctorId,
      doctor: speciality && { speciality: { equals: speciality, mode: 'insensitive' } },
    },
    include,
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    take: 100,
  });
  return sessions.map(toSession);
}

export async function getSessionWithSlots(id) {
  const session = await prisma.doctorSession.findUnique({ where: { id }, include });
  if (!session) throw notFound('Session');
  const free = freeSlots(session, takenNumbers(session));
  return { ...describe(session, free), freeSlots: free };
}

export const listBranches = () =>
  prisma.branch.findMany({
    select: { id: true, name: true, address: true, phone: true },
    orderBy: { name: 'asc' },
  });
