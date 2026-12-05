import type { FastifyRequest, FastifyReply } from 'fastify';
import { resolveSessionFromToken } from '../../core/auth/index.js';
import { evaluateUserAccess, isSubscriptionEnabled } from '../../modules/subscription/subscription-service.js';
import { log, errMsg } from '../../shared/logger/index.js';

const ALLOW_PREFIXES = [
  '/api/auth/',
  '/api/setup',
  '/api/subscription/',
  '/api/notifications',
  '/api/config',
  '/api/docs',
];

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.toLowerCase().startsWith('bearer ')) return null;
  return header.substring(7) || null;
}

export async function subscriptionGuard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const url = request.url.split('?')[0];
  if (!url.startsWith('/api/')) return;
  if (url === '/api/health' || url === '/api/openapi.json' || url === '/metrics') return;
  if (ALLOW_PREFIXES.some((prefix) => url.startsWith(prefix))) return;

  try {
    if (!isSubscriptionEnabled()) return;
    const token = bearerToken(request);
    if (!token) return;
    const sessionUser = await resolveSessionFromToken(token);
    if (!sessionUser || sessionUser.role === 'admin') return;
    if (sessionUser.permissions?.includes('payments:manage')) return;

    const access = evaluateUserAccess(sessionUser.userId);
    if (!access.allowed) {
      reply.code(403).send({
        success: false,
        error: 'An active subscription is required. Open the Plan page to subscribe.',
        code: 'SUBSCRIPTION_REQUIRED',
      });
    }
  } catch (err) {
    log.warn(`Subscription guard failed on ${url}: ${errMsg(err)}`);
  }
}
