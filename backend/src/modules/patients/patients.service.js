import { patientScope } from '../../lib/access.js';
import { writeAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/db.js';
import { AppError, isUniqueViolation, notFound } from '../../lib/errors.js';

const PAGE_SIZE = 20;

const toPatient = ({ id, patientNumber, fullName, phone, dateOfBirth, gender, userId }) => ({
  id,
  patientNumber,
  fullName,
  phone,
  dateOfBirth: dateOfBirth.toISOString().slice(0, 10),
  gender,
  hasLogin: userId !== null,
});

export async function searchPatients(user, search) {
  const matches = search && {
    OR: [
      { fullName: { contains: search, mode: 'insensitive' } },
      { phone: { startsWith: search } },
      { patientNumber: { equals: search, mode: 'insensitive' } },
    ],
  };
  const patients = await prisma.patient.findMany({
    where: { AND: [patientScope(user), matches || {}] },
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    take: PAGE_SIZE,
  });
  return patients.map(toPatient);
}

export async function getPatient(user, id) {
  const patient = await prisma.patient.findFirst({ where: { AND: [{ id }, patientScope(user)] } });
  if (!patient) throw notFound('Patient');
  if (user.role !== 'PATIENT') {
    // Staff opening a patient's record is itself recorded.
    await writeAudit(prisma, {
      actorId: user.id,
      action: 'PATIENT_VIEWED',
      entityType: 'Patient',
      entityId: id,
    });
  }
  return toPatient(patient);
}

export async function registerWalkIn(user, details) {
  try {
    return await prisma.$transaction(async (tx) => {
      const patient = await tx.patient.create({ data: details });
      await writeAudit(tx, {
        actorId: user.id,
        action: 'PATIENT_REGISTERED',
        entityType: 'Patient',
        entityId: patient.id,
        after: { patientNumber: patient.patientNumber },
      });
      return toPatient(patient);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(
        409,
        'PATIENT_EXISTS',
        'This person is already registered. Search by phone number to find them.',
      );
    }
    throw error;
  }
}
