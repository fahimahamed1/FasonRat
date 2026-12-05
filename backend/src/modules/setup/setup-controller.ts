import type { FastifyRequest, FastifyReply } from 'fastify';
import { isSetupComplete, checkSetupSteps, completeSetup } from './setup-service.js';
import type { SetupCompleteBody } from './setup-service.js';

export async function getSetupStatus(_request: FastifyRequest, _reply: FastifyReply) {
  const steps = checkSetupSteps();
  const complete = isSetupComplete() || Object.values(steps).every(Boolean);
  return { success: true, data: { complete, steps } };
}

export async function completeSetupHandler(request: FastifyRequest, _reply: FastifyReply) {
  const body = (request.body || {}) as SetupCompleteBody;
  const data = await completeSetup(body);
  return { success: true, data };
}
