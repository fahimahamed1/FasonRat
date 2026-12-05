import crypto from 'node:crypto';
import { HttpError } from '../../shared/errors/index.js';
import { eq } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { user as userTable, account as accountTable, settings } from '../../db/schema/index.js';
import { ALL_PERMISSIONS } from '../../shared/types/index.js';
import {
  validateUsername,
  validatePasswordStrength,
  validateEmail,
  validateDeviceSecret,
  hashPasswordScrypt,
} from '../../shared/utils/index.js';
import { addLog } from '../../shared/audit/index.js';
import { log, errMsg } from '../../shared/logger/index.js';
import { env } from '../../config/index.js';

const SETUP_COMPLETE_KEY = 'setup.complete';

export interface SetupCompleteBody {
  admin?: { username?: string; email?: string; password?: string };
  deviceSecret?: string;
  generateDeviceSecret?: boolean;
}

export interface SetupCompleteResult {
  adminCreated: boolean;
  deviceSecretConfigured: boolean;
  deviceSecret?: string;
}

export interface SetupSteps {
  admin: boolean;
  deviceSecret: boolean;
}

export function isSetupComplete(): boolean {
  try {
    const d = getDb();
    const row = d.select({ value: settings.value }).from(settings).where(eq(settings.key, SETUP_COMPLETE_KEY)).get();
    return row?.value === '1';
  } catch {
    return false;
  }
}

export function checkSetupSteps(): SetupSteps {
  const d = getDb();
  const adminRow = d
    .select({ id: userTable.id, deviceSecret: userTable.deviceSecret })
    .from(userTable)
    .where(eq(userTable.role, 'admin'))
    .get();
  const hasAdmin = !!adminRow;
  const hasDeviceSecret = !!(adminRow?.deviceSecret && adminRow.deviceSecret.length >= 8);
  return {
    admin: hasAdmin,
    deviceSecret: hasDeviceSecret,
  };
}

export function generateDeviceSecret(): string {
  return crypto.randomBytes(24).toString('base64url');
}

function persistSetting(key: string, value: string): void {
  const d = getDb();
  d.insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } })
    .run();
}

let setupInProgress = false;

export async function completeSetup(body: SetupCompleteBody): Promise<SetupCompleteResult> {
  if (setupInProgress) {
    throw new HttpError(409, 'Setup is already in progress');
  }
  if (isSetupComplete()) {
    throw new HttpError(403, 'Setup has already been completed');
  }
  setupInProgress = true;
  try {
    if (!body.admin || !body.admin.username || !body.admin.email || !body.admin.password) {
      throw new HttpError(400, 'Admin credentials are required');
    }
    const { username, email, password } = body.admin;
    const usernameCheck = validateUsername(username);
    if (!usernameCheck.valid) throw new HttpError(400, usernameCheck.message ?? 'Invalid username');
    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) throw new HttpError(400, emailCheck.message ?? 'Invalid email');
    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.valid) throw new HttpError(400, passwordCheck.message ?? 'Invalid password');
    let finalDeviceSecret = '';
    if (body.generateDeviceSecret) {
      finalDeviceSecret = generateDeviceSecret();
    } else if (typeof body.deviceSecret === 'string' && body.deviceSecret.length > 0) {
      const secretCheck = validateDeviceSecret(body.deviceSecret);
      if (!secretCheck.ok) throw new HttpError(400, secretCheck.error);
      finalDeviceSecret = secretCheck.value;
    } else {
      throw new HttpError(400, 'Device secret is required - choose auto-generate or enter one manually');
    }
    const d = getDb();
    const existingUser = d
      .select({ id: userTable.id })
      .from(userTable)
      .where(eq(userTable.email, email.toLowerCase()))
      .get();
    if (existingUser) {
      throw new HttpError(409, 'A user with this email already exists');
    }
    const existingUsername = d
      .select({ id: userTable.id })
      .from(userTable)
      .where(eq(userTable.username, username.toLowerCase()))
      .get();
    if (existingUsername) {
      throw new HttpError(409, 'This username is already taken');
    }
    try {
      const userId = crypto.randomUUID();
      const passwordHash = await hashPasswordScrypt(password);
      const now = new Date();
      d.insert(userTable)
        .values({
          id: userId,
          email: email.toLowerCase(),
          emailVerified: true,
          name: username.toLowerCase(),
          username: username.toLowerCase(),
          role: 'admin',
          permissions: JSON.stringify(ALL_PERMISSIONS),
          isDefault: 1,
          deviceSecret: finalDeviceSecret,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      d.insert(accountTable)
        .values({
          id: crypto.randomUUID(),
          providerId: 'credential',
          accountId: userId,
          userId,
          password: passwordHash,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    } catch (err) {
      log.error(`Setup failed: ${errMsg(err)}`);
      throw new HttpError(500, 'Failed to create admin account');
    }
    persistSetting(SETUP_COMPLETE_KEY, '1');
    persistSetting('seed.defaultAdmin.done', '1');
    addLog('SYSTEM', 'SETUP', 'Initial setup completed via setup wizard');
    return {
      adminCreated: true,
      deviceSecretConfigured: !!finalDeviceSecret,
      deviceSecret: body.generateDeviceSecret ? finalDeviceSecret : undefined,
    };
  } finally {
    setupInProgress = false;
  }
}

export { HttpError } from '../../shared/errors/index.js';

export async function bootstrapAdminFromEnv(): Promise<boolean> {
  const username = env.adminUsername;
  const email = env.adminEmail;
  const password = env.adminPassword;
  if (!username || !email || !password) return false;
  if (isSetupComplete()) return false;
  if (checkSetupSteps().admin) return false;
  const usernameCheck = validateUsername(username);
  if (!usernameCheck.valid) {
    log.error(`Admin bootstrap: invalid username (${usernameCheck.message})`);
    return false;
  }
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) {
    log.error('Admin bootstrap: invalid email');
    return false;
  }
  const passwordCheck = validatePasswordStrength(password);
  if (!passwordCheck.valid) {
    log.error(`Admin bootstrap: ${passwordCheck.message}`);
    return false;
  }
  let deviceSecret = env.deviceSecret;
  if (deviceSecret) {
    const secretCheck = validateDeviceSecret(deviceSecret);
    if (!secretCheck.ok) {
      log.error(`Admin bootstrap: ${secretCheck.error}`);
      return false;
    }
    deviceSecret = secretCheck.value;
  } else {
    deviceSecret = generateDeviceSecret();
  }
  try {
    const d = getDb();
    const passwordHash = await hashPasswordScrypt(password);
    const userId = crypto.randomUUID();
    const now = new Date();
    d.insert(userTable)
      .values({
        id: userId,
        email: email.toLowerCase(),
        emailVerified: true,
        name: username.toLowerCase(),
        username: username.toLowerCase(),
        role: 'admin',
        permissions: JSON.stringify(ALL_PERMISSIONS),
        isDefault: 1,
        deviceSecret,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    d.insert(accountTable)
      .values({
        id: crypto.randomUUID(),
        providerId: 'credential',
        accountId: userId,
        userId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    persistSetting(SETUP_COMPLETE_KEY, '1');
    persistSetting('seed.defaultAdmin.done', '1');
    addLog('SYSTEM', 'SETUP', `Admin "${username}" bootstrapped from environment`);
    log.info(`Admin bootstrap: created "${username}" from environment, setup wizard skipped`);
    return true;
  } catch (err) {
    log.error(`Admin bootstrap failed: ${errMsg(err)}`);
    return false;
  }
}
