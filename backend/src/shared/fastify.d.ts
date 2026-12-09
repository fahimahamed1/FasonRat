import type { SessionUser, DeviceTokenInfo } from './types/index.js';
import type { FastifyReply, FastifyRequest } from 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    user?: SessionUser;
    deviceAuth?: DeviceTokenInfo;
  }

  interface FastifyInstance {
    auth: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    deviceTokenGuard: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

declare module 'socket.io' {
  interface Socket {
    panelUser?: SessionUser;
    builderUserId?: string | null;
  }
}

export {};
