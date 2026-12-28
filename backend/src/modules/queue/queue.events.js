import { EventEmitter } from 'node:events';

// Tells open screens that a queue changed. The message holds no data: each
// screen then asks the API for its own view, so access rules always apply.
//
// This works inside one server process. Running several would need a shared
// channel, such as Redis or PostgreSQL LISTEN/NOTIFY.

// Keeps proxies from closing a quiet connection, and lets the page notice a dead
// one: a proxy can hold a line open long after the server is gone.
const HEARTBEAT_MS = 15_000;
const emitter = new EventEmitter().setMaxListeners(0);
const openStreams = new Set();

// Call this after the database transaction has been saved.
export const announceQueueChange = (sessionId) => emitter.emit(sessionId);

export function streamQueueChanges(req, res, sessionId) {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  const send = () => res.write('event: queue\ndata: {}\n\n');
  emitter.on(sessionId, send);
  openStreams.add(res);
  const heartbeat = setInterval(() => res.write('event: ping\ndata: {}\n\n'), HEARTBEAT_MS);

  // Browsers reconnect by themselves. This first message makes them refresh,
  // so nothing that happened while they were offline is missed.
  res.write('retry: 3000\n');
  send();

  res.on('close', () => {
    clearInterval(heartbeat);
    emitter.off(sessionId, send);
    openStreams.delete(res);
  });
}

// Open streams would otherwise keep the server from shutting down.
export const closeAllStreams = () => openStreams.forEach((res) => res.end());
export const countListeners = (sessionId) => emitter.listenerCount(sessionId);
