import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { writeAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/db.js';
import { AppError, isUniqueViolation } from '../../lib/errors.js';

export const COOKIE_NAME = 'driro_session';
export const SESSION_HOURS = 12;
const BCRYPT_ROUNDS = 12;

// Compared when the email is unknown, so both cases take about the same time.
const DUMMY_HASH = bcrypt.hashSync(randomBytes(16).toString('hex'), BCRYPT_ROUNDS);

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

const publicUser = ({ id, email, fullName, role, branch, patient, doctor }) => ({
  id,
  email,
  fullName,
  role,
  branch: branch && { id: branch.id, name: branch.name },
  patientId: patient?.id ?? null,
  doctorId: doctor?.id ?? null,
  photoUrl: doctor?.photoUrl ?? null,
});
const profile = { branch: true, patient: true, doctor: true };

async function createLoginSession(tx, userId) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000);
  await tx.loginSession.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
  await tx.loginSession.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
  return token;
}

export async function login({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email }, include: profile });
  const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  // One message for every case, so it does not reveal who has an account.
  if (!user || !passwordMatches || !user.isActive) {
    throw new AppError(401, 'WRONG_LOGIN', 'The email or password is incorrect.');
  }

  const token = await prisma.$transaction(async (tx) => {
    await writeAudit(tx, {
      actorId: user.id,
      action: 'LOGGED_IN',
      entityType: 'User',
      entityId: user.id,
    });
    return createLoginSession(tx, user.id);
  });
  return { token, user: publicUser(user) };
}

// Public sign-up always creates a patient. Staff accounts are never made here.
export async function registerPatient({ email, password, ...details }) {
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: details.fullName,
          role: 'PATIENT',
          patient: { create: details },
        },
        include: profile,
      });
      await writeAudit(tx, {
        actorId: user.id,
        action: 'PATIENT_REGISTERED',
        entityType: 'Patient',
        entityId: user.patient.id,
      });
      return { token: await createLoginSession(tx, user.id), user: publicUser(user) };
    });
  } catch (error) {
    // A walk-in record is not linked automatically: knowing someone's name,
    // phone and birthday must not be enough to open their medical history.
    if (isUniqueViolation(error)) {
      throw new AppError(
        409,
        'CANNOT_REGISTER',
        'We could not create this account. If you have an account, log in. If you have visited us before, please ask reception for help.',
      );
    }
    throw error;
  }
}

export async function findUserByToken(token) {
  if (typeof token !== 'string' || !token) return null;
  const session = await prisma.loginSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: profile } },
  });
  if (!session || session.expiresAt <= new Date() || !session.user.isActive) return null;
  return { ...publicUser(session.user), branchId: session.user.branchId };
}

export async function logout(token) {
  if (typeof token !== 'string' || !token) return;
  await prisma.loginSession.deleteMany({ where: { tokenHash: hashToken(token) } });
}
