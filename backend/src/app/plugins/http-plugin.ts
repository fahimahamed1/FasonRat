import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import { getConfig } from '../../config/index.js';
import { env } from '../../config/index.js';
import { isSameOrigin } from '../../shared/utils/index.js';

async function plugins(app: FastifyInstance): Promise<void> {
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    if (!body || (typeof body === 'string' && body.trim() === '')) {
      done(null, {});
      return;
    }
    try {
      done(null, JSON.parse(body as string));
    } catch (err) {
      done(Object.assign(err as Error, { statusCode: 400 }), undefined);
    }
  });

  const config = getConfig();

  await app.register(cookie);
  const allowedOrigins = new Set(env.corsAllowedOrigins);
  app.addHook('onRequest', (request, _reply, done) => {
    const origin = request.headers.origin;
    if (origin && !allowedOrigins.has(origin) && isSameOrigin(origin, request.headers.host)) {
      allowedOrigins.add(origin);
    }
    done();
  });
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (allowedOrigins.has(origin)) return cb(null, true);
      return cb(null, false);
    },
    methods: ['GET', 'POST', 'DELETE', 'PUT', 'PATCH', 'OPTIONS'],
    credentials: true,
  });
  await app.register(rateLimit, {
    max: config.rateLimit.maxRequests,
    timeWindow: config.rateLimit.windowMs,
  });
  await app.register(multipart, {
    limits: {
      fileSize: 512 * 1024 * 1024,
      fields: 10,
      files: 1,
      fieldNameSize: 100,
      fieldSize: 1024,
    },
  });
}

export default fp(plugins, { name: 'app-plugins' });
