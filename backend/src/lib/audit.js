// Pass the transaction client, so a change and its history are saved together.
export const writeAudit = (tx, { actorId, action, entityType, entityId, before, after, reason }) =>
  tx.auditLog.create({ data: { actorId, action, entityType, entityId, before, after, reason } });
