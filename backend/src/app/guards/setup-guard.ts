import type { FastifyRequest, FastifyReply } from 'fastify';
import { isSetupComplete } from '../../modules/setup/setup-service.js';

export async function setupGuard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const url = request.url.split('?')[0];

  if (
    url.startsWith('/api/setup') ||
    url === '/api/health' ||
    url === '/api/auth/login' ||
    url === '/metrics' ||
    url.startsWith('/api/docs') ||
    url === '/api/openapi.json'
  ) {
    return;
  }
  if (url.startsWith('/api/') && !isSetupComplete()) {
    return reply.code(503).send({
      success: false,
      error: 'Setup required',
      code: 'SETUP_REQUIRED',
    });
  }
}
