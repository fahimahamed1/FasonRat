import { getDb } from '../../db/client.js';
import { runDbMaintenance } from '../../db/client.js';
import { lt, desc } from 'drizzle-orm';
import { logs } from '../../db/schema/index.js';
import { getConfig } from '../../config/index.js';
import { log, errMsg } from '../../shared/logger/index.js';
import { cleanExpiredSessions, cleanLoginAttempts } from '../../modules/auth/auth-repository.js';
import { cleanOldCommands } from '../../modules/devices/command-repository.js';
import { pruneMessages } from '../../modules/devices/message-repository.js';
import { pruneCalls } from '../../modules/devices/call-repository.js';
import { pruneKeystrokes } from '../../modules/devices/keystroke-repository.js';
import { pruneNotifications } from '../../modules/devices/notification-repository.js';
import { pruneLocations } from '../../modules/devices/location-repository.js';
import { pruneClipboardEvents } from '../../modules/devices/clipboard-repository.js';
import { prunePermissionEvents } from '../../modules/devices/permission-repository.js';
import { pruneUnlockEvents } from '../../modules/devices/unlock-repository.js';
import { socketService } from '../../core/socket/socket-service.js';

interface Task {
  name: string;
  interval: number;
  handler: () => void | Promise<void>;
  stopOnError: boolean;
  timer?: NodeJS.Timeout;
}

export interface SocketServiceLike {
  cleanupStaleClients(): number;
  markDisconnectedClients(): void;
  cleanupStaleTransfers(): void;
}

let socketServiceImpl: SocketServiceLike | null = null;

export function setSocketService(svc: SocketServiceLike): void {
  socketServiceImpl = svc;
}

class TaskManager {
  private tasks: Map<string, Task> = new Map();
  private running = false;

  register(name: string, interval: number, handler: () => void | Promise<void>, stopOnError = true): void {
    this.tasks.set(name, { name, interval, handler, stopOnError });
  }

  startAll(): void {
    if (this.running) return;
    this.running = true;
    for (const [name, task] of this.tasks) {
      const timer = setInterval(async () => {
        try {
          await task.handler();
        } catch (err) {
          log.error(`Task ${name} failed: ${errMsg(err)}`);
          if (task.stopOnError) {
            clearInterval(timer);
            this.tasks.delete(name);
          }
        }
      }, task.interval);
      timer.unref();
      task.timer = timer;
    }
  }

  stopAll(): void {
    for (const task of this.tasks.values()) {
      if (task.timer) clearInterval(task.timer);
    }
    this.tasks.clear();
    this.running = false;
  }
}

export const taskManager = new TaskManager();

function runStep(label: string, fn: () => void): void {
  try {
    fn();
  } catch (err) {
    log.error(`${label}: ${errMsg(err)}`);
  }
}

const RETENTION_DAYS = 30;

taskManager.register(
  'cleanup',
  3_600_000,
  () => {
    runStep('stale clients', () => {
      if (!socketServiceImpl) return;
      const deleted = socketServiceImpl.cleanupStaleClients();
      if (deleted > 0) log.info(`Removed ${deleted} stale devices`);
    });
    runStep('expired sessions', () => {
      const sessions = cleanExpiredSessions();
      if (sessions > 0) log.info(`Removed ${sessions} expired sessions`);
    });
    runStep('login attempts', () => {
      cleanLoginAttempts(getConfig().security.loginLockout);
    });
    runStep('old commands', () => {
      const cmds = cleanOldCommands();
      if (cmds > 0) log.info(`Removed ${cmds} old commands`);
    });
    runStep('retention', () => {
      const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
      let removed = 0;
      removed += pruneMessages(cutoff);
      removed += pruneCalls(cutoff);
      removed += pruneKeystrokes(cutoff);
      removed += pruneNotifications(cutoff);
      removed += pruneLocations(cutoff);
      removed += pruneClipboardEvents(cutoff);
      removed += prunePermissionEvents(cutoff);
      removed += pruneUnlockEvents(cutoff);
      if (removed > 0) log.info(`Pruned ${removed} expired data rows`);
    });
    runStep('log prune', () => {
      const maxKeep = getConfig().logger.maxDbLogs;
      const db = getDb();
      const cutoff = db
        .select({ createdAt: logs.createdAt })
        .from(logs)
        .orderBy(desc(logs.createdAt))
        .limit(1)
        .offset(maxKeep - 1)
        .all();
      if (cutoff.length > 0 && cutoff[0].createdAt) {
        const result = db.delete(logs).where(lt(logs.createdAt, cutoff[0].createdAt)).run();
        if (Number(result.changes) > 0) log.info(`Pruned ${result.changes} old logs`);
      }
    });
    runStep('panel history rooms', () => {
      const swept = socketService.sweepPanelHistory();
      if (swept > 0) log.info(`Swept ${swept} stale panel-history room(s)`);
    });
  },
  false,
);

taskManager.register(
  'heartbeat',
  30_000,
  () => {
    if (socketServiceImpl) {
      runStep('heartbeat', () => socketServiceImpl!.markDisconnectedClients());
    }
  },
  false,
);

taskManager.register(
  'transferCleanup',
  300_000,
  () => {
    if (socketServiceImpl) {
      runStep('transfer cleanup', () => socketServiceImpl!.cleanupStaleTransfers());
    }
  },
  false,
);

taskManager.register(
  'dbMaintenance',
  3_600_000,
  () => {
    runStep('db maintenance', () => {
      runDbMaintenance();
      log.info('Database maintenance done');
    });
  },
  false,
);
