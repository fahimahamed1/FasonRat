import { parseEnv, getConfig, loadPersistedSettings, ensureDataDir, APP_VERSION } from './config/index.js';
import { initDb, closeDb } from './db/client.js';
import { socketService } from './core/socket/socket-service.js';
import { taskManager, setSocketService } from './core/tasks/task-manager.js';
import { startBot, stopBot } from './modules/telegram/index.js';
import { log, errMsg } from './shared/logger/index.js';
import { flushLogBuffer } from './shared/audit/index.js';
import { isSetupComplete, bootstrapAdminFromEnv } from './modules/setup/setup-service.js';
import { createApp } from './app/create-app.js';
import { getLanIp } from './shared/utils/index.js';
import { sweepStaleBuildRecords } from './modules/builder/builder-repository.js';

async function main(): Promise<void> {
  parseEnv();

  const config = getConfig();
  ensureDataDir();
  initDb();
  loadPersistedSettings();
  await bootstrapAdminFromEnv();
  const swept = sweepStaleBuildRecords();
  if (swept > 0) log.info(`Builder: marked ${swept} interrupted build(s)`);

  const app = await createApp();

  setSocketService(socketService);
  socketService.initialize(app.server, app);
  taskManager.startAll();
  void startBot();

  const { port } = config;
  await app.listen({ port, host: '0.0.0.0' });

  const setupDone = isSetupComplete();
  const lanIp = getLanIp();
  const localUrl = `http://localhost:${port}`;
  const networkUrl = lanIp ? `http://${lanIp}:${port}` : null;

  console.log('');
  console.log(`  FasonRat v${APP_VERSION}`);
  console.log('  -----------------------------');
  console.log(`  Local:    ${localUrl}`);
  if (networkUrl) console.log(`  Network:  ${networkUrl}`);
  if (!setupDone) {
    console.log(`  Setup:    open ${localUrl}/setup to configure`);
  } else {
    console.log('  Status:   running');
  }
  console.log('');

  let shuttingDown = false;
  const shutdown = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info('Shutting down');
    try {
      taskManager.stopAll();
      stopBot();
      socketService.shutdown();
      flushLogBuffer();
      await app.close();
      closeDb();
    } catch (err) {
      log.error(`Shutdown error: ${errMsg(err)}`);
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  process.on('unhandledRejection', (reason) => {
    log.error(`Unhandled rejection: ${errMsg(reason)}`);
  });
  process.on('uncaughtException', (err) => {
    log.error(`Uncaught: ${err.message}`, err.stack || '');

    shutdown().finally(() => {
      process.exit(1);
    });
  });
}

main().catch((err) => {
  console.error('Server start failed:', err);
  process.exit(1);
});
