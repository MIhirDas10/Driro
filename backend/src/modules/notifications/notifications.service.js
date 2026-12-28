import { prisma } from '../../lib/db.js';

export async function listNotifications(user) {
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id },
      select: { id: true, type: true, title: true, body: true, readAt: true, createdAt: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 50,
    }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return { notifications, unreadCount };
}

// Only the ones that were on screen, so a newer message is never missed.
export const markRead = (user, ids) =>
  prisma.notification.updateMany({
    where: { id: { in: ids }, userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
