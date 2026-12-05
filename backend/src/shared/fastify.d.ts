import type { SessionUser, DeviceTokenInfo } from './types/index.js';
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- FastifyRequest is used inside the `declare module` augmentation below; eslint's no-unused-vars doesn't track usage there.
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
