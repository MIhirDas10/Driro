import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const prisma = new PrismaClient();
let branch,
  doctor,
  technician,
  session,
  sessionDay = 0;

const addUser = (role, extra = {}) =>
  prisma.user.create({
    data: {
      email: `${randomUUID()}@clinic.test`,
      passwordHash: 'x',
      fullName: 'Test',
      role,
      ...extra,
    },
  });

const addPatient = (extra = {}) =>
  prisma.patient.create({
    data: {
      fullName: `Test ${randomUUID()}`,
      phone: '01000000000',
      dateOfBirth: new Date('1990-01-01'),
      gender: 'OTHER',
      ...extra,
    },
  });

const addSession = (startsAt, endsAt, extra = {}) =>
  prisma.doctorSession.create({
    data: {
      doctorId: doctor.id,
      branchId: branch.id,
      slotMinutes: 15,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
      ...extra,
    },
  });

const book = (patient, slotNumber, extra = {}) =>
  prisma.appointment.create({
    data: { sessionId: session.id, patientId: patient.id, slotNumber, ...extra },
  });

beforeAll(async () => {
  branch = await prisma.branch.create({
    data: { code: 'TST', name: 'Test', address: 'Test', phone: '0' },
  });
  const user = await addUser('DOCTOR');
  doctor = await prisma.doctor.create({
    data: { userId: user.id, speciality: 'Medicine', qualifications: 'MBBS' },
  });
  technician = await addUser('LAB_TECHNICIAN', { branchId: branch.id });
});

beforeEach(async () => {
  sessionDay += 1; // a new day each time, so sessions never overlap by accident
  const day = `2030-01-${String(sessionDay).padStart(2, '0')}`;
  session = await addSession(`${day}T04:00:00Z`, `${day}T07:00:00Z`);
});

afterAll(() => prisma.$disconnect());

describe('booking', () => {
  it('gives a slot to exactly one of 20 patients booking at the same time', async () => {
    const patients = await Promise.all(Array.from({ length: 20 }, () => addPatient()));
    const results = await Promise.allSettled(patients.map((patient) => book(patient, 1)));

    const failures = results.filter((result) => result.status === 'rejected');
    expect(failures).toHaveLength(19);
    expect(failures.every((failure) => failure.reason.code === 'P2002')).toBe(true);
    expect(await prisma.appointment.count({ where: { sessionId: session.id } })).toBe(1);
  });

  it('frees the slot when a booking is cancelled', async () => {
    const first = await book(await addPatient(), 1);
    await prisma.appointment.update({ where: { id: first.id }, data: { status: 'CANCELLED' } });
    await expect(book(await addPatient(), 1)).resolves.toMatchObject({ slotNumber: 1 });
  });

  it('stops a patient holding two slots in one session', async () => {
    const patient = await addPatient();
    await book(patient, 1);
    await expect(book(patient, 2)).rejects.toMatchObject({ code: 'P2002' });
  });
});

describe('queue', () => {
  it('allows only one patient with the doctor at a time', async () => {
    await book(await addPatient(), 1, { status: 'IN_CONSULTATION' });
    await expect(book(await addPatient(), 2, { status: 'IN_CONSULTATION' })).rejects.toMatchObject({
      code: 'P2002',
    });
  });
});

describe('doctor sessions', () => {
  it('rejects overlapping sessions but allows back-to-back ones', async () => {
    const { startsAt, endsAt } = session;
    const hour = 3_600_000;
    await expect(addSession(+startsAt + hour, +endsAt + hour)).rejects.toThrow(
      /doctor_sessions_no_overlap/,
    );
    await expect(addSession(endsAt, +endsAt + hour)).resolves.toBeTruthy();
  });

  it('needs a reason to cancel', async () => {
    const cancel = (cancelReason) =>
      prisma.doctorSession.update({
        where: { id: session.id },
        data: { status: 'CANCELLED', cancelReason },
      });
    await expect(cancel(null)).rejects.toThrow(/doctor_sessions_cancel_reason/);
    await expect(cancel('Emergency')).resolves.toMatchObject({ status: 'CANCELLED' });
  });
});

describe('lab reports', () => {
  const addOrder = async (data) =>
    prisma.labOrder.create({
      data: {
        patientId: (await addPatient()).id,
        branchId: branch.id,
        orderedByDoctorId: doctor.id,
        testName: 'CBC',
        ...data,
      },
    });
  const entered = () => ({ result: 'Normal', resultEnteredById: technician.id });

  it('cannot await approval without a result', async () => {
    await expect(addOrder({ status: 'AWAITING_APPROVAL' })).rejects.toThrow(
      /lab_orders_result_before_approval/,
    );
  });

  it('cannot be released without approval', async () => {
    await expect(addOrder({ status: 'RELEASED', ...entered() })).rejects.toThrow(
      /lab_orders_release_needs_approval/,
    );
  });

  it('cannot be approved by the person who entered the result', async () => {
    const released = { status: 'RELEASED', releasedAt: new Date(), ...entered() };
    await expect(addOrder({ ...released, approvedById: technician.id })).rejects.toThrow(
      /lab_orders_separate_approver/,
    );
    await expect(addOrder({ ...released, approvedById: doctor.userId })).resolves.toMatchObject({
      status: 'RELEASED',
    });
  });
});

describe('people', () => {
  it('gives each patient a readable unique number', async () => {
    const [first, second] = [await addPatient(), await addPatient()];
    expect(first.patientNumber).toMatch(/^PT-\d{6}$/);
    expect(second.patientNumber).not.toBe(first.patientNumber);
  });

  it('will not register the same person twice', async () => {
    await addPatient({ fullName: 'Same Person' });
    await expect(addPatient({ fullName: 'SAME PERSON' })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('needs a branch for reception staff', async () => {
    await expect(addUser('RECEPTIONIST')).rejects.toThrow(/users_staff_need_branch/);
  });
});

describe('audit log', () => {
  it('cannot be edited or deleted', async () => {
    const entry = await prisma.auditLog.create({
      data: { action: 'TEST', entityType: 'Test', entityId: randomUUID() },
    });
    await expect(
      prisma.auditLog.update({ where: { id: entry.id }, data: { action: 'CHANGED' } }),
    ).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow(
      /append-only/,
    );
  });
});
