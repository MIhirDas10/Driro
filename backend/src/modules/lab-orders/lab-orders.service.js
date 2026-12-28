import { appointmentScope, canSeeResult, labOrderScope } from '../../lib/access.js';
import { writeAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/db.js';
import { AppError, isUniqueViolation, notFound } from '../../lib/errors.js';

const include = {
  patient: { select: { id: true, patientNumber: true, fullName: true, userId: true } },
  branch: { select: { id: true, name: true } },
  orderedBy: { select: { user: { select: { fullName: true } } } },
  resultEnteredBy: { select: { fullName: true } },
  approvedBy: { select: { fullName: true } },
};

function toLabOrder(user, order) {
  const { id, patientNumber, fullName } = order.patient;
  const seesResult = canSeeResult(user, order);
  return {
    id: order.id,
    testName: order.testName,
    status: order.status,
    statusSince: order.updatedAt,
    patient: { id, patientNumber, fullName },
    branch: order.branch,
    orderedBy: order.orderedBy.user.fullName,
    approvedBy: order.approvedBy?.fullName ?? null,
    createdAt: order.createdAt,
    releasedAt: order.releasedAt,
    version: order.version,
    result: seesResult ? order.result : null,
    resultEnteredBy: seesResult ? (order.resultEnteredBy?.fullName ?? null) : null,
    returnReason: seesResult && user.role !== 'PATIENT' ? order.returnReason : null,
  };
}

// Unfinished work first, longest waiting at the top, so nothing is forgotten.
export async function listLabOrders(user) {
  const find = (status, orderBy, take) =>
    prisma.labOrder.findMany({
      where: { AND: [labOrderScope(user), { status }] },
      include,
      orderBy: [orderBy, { id: 'asc' }],
      take,
    });
  const [open, released] = await Promise.all([
    find({ not: 'RELEASED' }, { createdAt: 'asc' }, 200),
    find('RELEASED', { releasedAt: 'desc' }, 50),
  ]);
  return [...open, ...released].map((order) => toLabOrder(user, order));
}

const findOrder = async (db, user, id) => {
  const order = await db.labOrder.findFirst({
    where: { AND: [{ id }, labOrderScope(user)] },
    include,
  });
  if (!order) throw notFound('Lab order');
  return order;
};

export const getLabOrder = async (user, id) => toLabOrder(user, await findOrder(prisma, user, id));

const CAN_ORDER_DURING = ['IN_CONSULTATION', 'COMPLETED'];

export async function orderTest(user, { appointmentId, testName }) {
  const appointment = await prisma.appointment.findFirst({
    where: { AND: [{ id: appointmentId }, appointmentScope(user)] },
    include: { session: true },
  });
  if (!appointment) throw notFound('Appointment');
  if (!CAN_ORDER_DURING.includes(appointment.status)) {
    throw new AppError(409, 'NOT_SEEN_YET', 'Tests can be ordered once the visit has started.');
  }

  try {
    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.labOrder.create({
        data: {
          appointmentId,
          testName,
          patientId: appointment.patientId,
          branchId: appointment.session.branchId,
          orderedByDoctorId: appointment.session.doctorId,
        },
        include,
      });
      await writeAudit(tx, {
        actorId: user.id,
        action: 'LAB_TEST_ORDERED',
        entityType: 'LabOrder',
        entityId: created.id,
        after: { status: 'ORDERED', testName, appointmentId },
      });
      return created;
    });
    return { labOrder: toLabOrder(user, order), created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // A repeated click returns the first order.
    const existing = await prisma.labOrder.findFirstOrThrow({
      where: { appointmentId, testName: { equals: testName, mode: 'insensitive' } },
      include,
    });
    return { labOrder: toLabOrder(user, existing), created: false };
  }
}

// The only way a report can move. Which role may take a step is set on its route.
const STEPS = {
  collect: { from: 'ORDERED', to: 'SAMPLE_COLLECTED', action: 'LAB_SAMPLE_COLLECTED' },
  start: { from: 'SAMPLE_COLLECTED', to: 'TESTING', action: 'LAB_TESTING_STARTED' },
  submit: {
    from: 'TESTING',
    to: 'AWAITING_APPROVAL',
    action: 'LAB_RESULT_SUBMITTED',
    change: (user, { result }) => ({ result, resultEnteredById: user.id, returnReason: null }),
  },
  return: {
    from: 'AWAITING_APPROVAL',
    to: 'TESTING',
    action: 'LAB_RESULT_RETURNED',
    change: (user, { reason }) => ({ returnReason: reason }),
  },
  release: {
    from: 'AWAITING_APPROVAL',
    to: 'RELEASED',
    action: 'LAB_REPORT_RELEASED',
    change: (user) => ({ approvedById: user.id, releasedAt: new Date() }),
  },
};

// The request names the version that was on screen. A doctor therefore approves
// exactly the result they read, and never one that was changed a moment later.
export async function takeStep(user, id, stepName, { version, ...input }) {
  const step = STEPS[stepName];
  const order = await prisma.$transaction(async (tx) => {
    const before = await findOrder(tx, user, id);
    const change = step.change?.(user, input) ?? {};
    const { count } = await tx.labOrder.updateMany({
      where: { id, version, status: step.from },
      data: { ...change, status: step.to, version: { increment: 1 } },
    });
    const after = await findOrder(tx, user, id);
    if (count === 0) {
      if (isRepeat(after, step, version, input)) return after;
      throw new AppError(
        409,
        'CHANGED_BY_SOMEONE_ELSE',
        'This order was just changed. Check the latest version and try again.',
      );
    }

    // The result itself stays out of the log, which more people may read.
    await writeAudit(tx, {
      actorId: user.id,
      action: step.action,
      entityType: 'LabOrder',
      entityId: id,
      before: { status: before.status, version },
      after: { status: step.to, version: after.version },
      reason: input.reason,
    });
    if (step.to === 'RELEASED' && after.patient.userId) {
      await tx.notification.create({
        data: {
          userId: after.patient.userId,
          type: 'REPORT_RELEASED',
          title: 'Your report is ready',
          body: `${after.testName} has been approved by ${after.approvedBy.fullName}.`,
        },
      });
    }
    return after;
  });
  return toLabOrder(user, order);
}

// The same click sent twice succeeds quietly. A different result does not.
const isRepeat = (order, step, version, { result, reason }) =>
  order.status === step.to &&
  order.version === version + 1 &&
  (result === undefined || result === order.result) &&
  (reason === undefined || reason === order.returnReason);
