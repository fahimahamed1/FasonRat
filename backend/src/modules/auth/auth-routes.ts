import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { validateBody, validateParams, routeSchema } from '../../app/plugins/zod-validation.js';
import { login, logout, me, sessions, revokeSession, changePassword, updateProfile, register, registerStatus } from './auth-controller.js';
import { loginSchema, registerSchema, changePasswordSchema, updateProfileSchema, revokeSessionSchema } from './auth-dto.js';

export async function authRoutes(app: FastifyInstance) {
  app.post(
    '/api/auth/login',
    {
      config: {
        rateLimit: { max: 20, timeWindow: '1 minute' },
      },
      schema: routeSchema({
        body: loginSchema,
        tags: ['auth'],
        summary: 'Login with username/email and password',
        description: 'Authenticates a user and returns a bearer token. Rate-limited to 20 attempts per minute.',
      }),
      preHandler: [validateBody(loginSchema)],
    },
    wrap(login),
  );

  app.get(
    '/api/auth/register/status',
    {
      schema: routeSchema({
        tags: ['auth'],
        summary: 'Check whether public user registration is enabled',
        description: 'Returns { enabled: boolean }. Enabled only after setup is complete and security.allowRegistration is true.',
      }),
    },
    wrap(registerStatus),
  );

  app.post(
    '/api/auth/register',
    {
      config: {
        rateLimit: { max: 5, timeWindow: '1 minute' },
      },
      schema: routeSchema({
        body: registerSchema,
        tags: ['auth'],
        summary: 'Register a new user account',
        description:
          'Creates a new user with the default role and permissions, opens a session, and returns a bearer token. ' +
          'Requires setup to be complete and security.allowRegistration to be enabled. Rate-limited to 5 attempts per minute.',
      }),
      preHandler: [validateBody(registerSchema)],
    },
    wrap(register),
  );

  app.post(
    '/api/auth/logout',
    {
      schema: routeSchema({
        tags: ['auth'],
        summary: 'Logout and invalidate the current session',
      }),
    },
    wrap(logout),
  );

  app.get(
    '/api/auth/me',
    {
      schema: routeSchema({
        tags: ['auth'],
        summary: 'Get the current authenticated user',
      }),
      preHandler: [app.auth],
    },
    wrap(me),
  );

  app.get(
    '/api/auth/sessions',
    {
      schema: routeSchema({
        tags: ['auth'],
        summary: 'List active sessions (admin sees all, user sees own)',
      }),
      preHandler: [app.auth],
    },
    wrap(sessions),
  );

  app.delete(
    '/api/auth/sessions/:id',
    {
      schema: routeSchema({
        params: revokeSessionSchema,
        tags: ['auth'],
        summary: 'Revoke a session by ID',
      }),
      preHandler: [app.auth, validateParams(revokeSessionSchema)],
    },
    wrap(revokeSession),
  );

  app.post(
    '/api/auth/change-password',
    {
      schema: routeSchema({
        body: changePasswordSchema,
        tags: ['auth'],
        summary: "Change the current user's password",
      }),
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute' },
      },
      preHandler: [app.auth, validateBody(changePasswordSchema)],
    },
    wrap(changePassword),
  );

  app.post(
    '/api/auth/update-profile',
    {
      schema: routeSchema({
        body: updateProfileSchema,
        tags: ['auth'],
        summary: "Update the current user's username and/or email",
      }),
      preHandler: [app.auth, validateBody(updateProfileSchema)],
    },
    wrap(updateProfile),
  );
}
