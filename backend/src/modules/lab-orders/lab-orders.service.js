import { canSeeResult, labOrderScope } from '../../lib/access.js';
import { prisma } from '../../lib/db.js';
import { notFound } from '../../lib/errors.js';

const include = {
  patient: { select: { id: true, patientNumber: true, fullName: true } },
  branch: { select: { id: true, name: true } },
};

const toLabOrder = (user, order) => ({
  id: order.id,
  testName: order.testName,
  status: order.status,
  patient: order.patient,
  branch: order.branch,
  createdAt: order.createdAt,
  releasedAt: order.releasedAt,
  version: order.version,
  result: canSeeResult(user, order) ? order.result : null,
});

export async function listLabOrders(user) {
  const orders = await prisma.labOrder.findMany({
    where: labOrderScope(user),
    include,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: 50,
  });
  return orders.map((order) => toLabOrder(user, order));
}

export async function getLabOrder(user, id) {
  const order = await prisma.labOrder.findFirst({
    where: { AND: [{ id }, labOrderScope(user)] },
    include,
  });
  if (!order) throw notFound('Lab order');
  return toLabOrder(user, order);
}
