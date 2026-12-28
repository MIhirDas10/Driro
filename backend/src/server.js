import { createApp } from './app.js';
import { config } from './config.js';
import { prisma } from './lib/db.js';
import { closeAllStreams } from './modules/queue/queue.events.js';

const server = createApp().listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(`API is running on port ${config.PORT}`);
});

// Let requests in progress finish before the host stops the server.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    closeAllStreams();
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
