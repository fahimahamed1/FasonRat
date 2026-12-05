import type { FastifyRequest, FastifyReply } from 'fastify';
import { HttpError, statusCodeOf, clientMessageOf } from '../../shared/errors/index.js';
import { log, errMsg } from '../../shared/logger/index.js';

export function errorHandler(error: unknown, request: FastifyRequest, reply: FastifyReply): void {
  const status = statusCodeOf(error);
  const message = clientMessageOf(error, status);

  if (status >= 500) {
    log.error(
      `Error ${status} on ${request.method} ${request.url}: ${errMsg(error)}`,
      error instanceof Error ? (error.stack ?? '') : '',
    );
  }

  reply.code(status).send({ success: false, error: message });
}

type Handler = (request: FastifyRequest, reply: FastifyReply) => Promise<unknown> | unknown;

export function wrap(handler: Handler): Handler {
  return async (request, reply) => {
    try {
      return await handler(request, reply);
    } catch (err) {
      if (err instanceof HttpError) {
        return reply.code(err.status).send({ success: false, error: err.message });
      }
      throw err;
    }
  };
}
