import type { FastifyInstance } from 'fastify';
import { setupRoutes } from '../modules/setup/setup-routes.js';
import { authRoutes } from '../modules/auth/auth-routes.js';
import { userRoutes } from '../modules/users/user-routes.js';
import { dashboardRoutes } from '../modules/dashboard/dashboard-routes.js';
import { deviceRoutes } from '../modules/devices/device-routes.js';
import { settingsRoutes } from '../modules/settings/settings-routes.js';
import { logsRoutes } from '../modules/logs/logs-routes.js';
import { builderRoutes } from '../modules/builder/builder-routes.js';
import { fileRoutes } from '../modules/files/files-routes.js';
import { statsRoutes } from '../modules/stats/stats-routes.js';
import { updateRoutes } from '../modules/update/update-routes.js';
import { subscriptionRoutes } from '../modules/subscription/subscription-routes.js';
import { paymentsRoutes } from '../modules/payments/payments-routes.js';
import { notificationsRoutes } from '../modules/notifications/notifications-routes.js';
import { telegramRoutes } from '../modules/telegram/telegram-routes.js';

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  await app.register(setupRoutes);
  await app.register(authRoutes);
  await app.register(userRoutes);
  await app.register(dashboardRoutes);
  await app.register(deviceRoutes);
  await app.register(settingsRoutes);
  await app.register(logsRoutes);
  await app.register(builderRoutes);
  await app.register(fileRoutes);
  await app.register(statsRoutes);
  await app.register(updateRoutes);
  await app.register(subscriptionRoutes);
  await app.register(paymentsRoutes);
  await app.register(notificationsRoutes);
  await app.register(telegramRoutes);
}
