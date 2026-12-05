import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { validateBody, routeSchema } from '../../app/plugins/zod-validation.js';
import { requirePermission } from '../../core/auth/index.js';
import {
  getPermissionsSchema,
  getDefaultPermissions,
  setDefaultPermissions,
  listUsers,
  createUser,
  updateUser,
  updatePermissions,
  resetPassword,
  regenerateSecret,
  getUserSecret,
  setUserSecret,
  deleteUser,
} from './user-controller.js';
import {
  createUserSchema,
  updateUserSchema,
  updatePermissionsSchema,
  defaultPermissionsSchema,
  resetPasswordSchema,
  setDeviceSecretSchema,
} from './user-dto.js';

export async function userRoutes(app: FastifyInstance) {
  const manageUsers = [app.auth, requirePermission('users:manage')];

  app.get(
    '/api/users/permissions-schema',
    {
      schema: routeSchema({ tags: ['users'], summary: 'Get the permissions schema (all permissions + groups)' }),
      preHandler: manageUsers,
    },
    wrap(getPermissionsSchema),
  );

  app.get(
    '/api/users/default-permissions',
    {
      schema: routeSchema({ tags: ['users'], summary: 'Get the default permissions for new users' }),
      preHandler: [app.auth, requirePermission('settings:view')],
    },
    wrap(getDefaultPermissions),
  );

  app.put(
    '/api/users/default-permissions',
    {
      schema: routeSchema({
        body: defaultPermissionsSchema,
        tags: ['users'],
        summary: 'Set the default permissions for new users',
      }),
      preHandler: [app.auth, requirePermission('settings:edit'), validateBody(defaultPermissionsSchema)],
    },
    wrap(setDefaultPermissions),
  );

  app.get(
    '/api/users',
    {
      schema: routeSchema({ tags: ['users'], summary: 'List all users' }),
      preHandler: manageUsers,
    },
    wrap(listUsers),
  );

  app.post(
    '/api/users',
    {
      schema: routeSchema({
        body: createUserSchema,
        tags: ['users'],
        summary: 'Create a new user',
      }),
      preHandler: [...manageUsers, validateBody(createUserSchema)],
    },
    wrap(createUser),
  );

  app.put(
    '/api/users/:id',
    {
      schema: routeSchema({
        body: updateUserSchema,
        tags: ['users'],
        summary: 'Update a user (username, email, role, permissions)',
      }),
      preHandler: [...manageUsers, validateBody(updateUserSchema)],
    },
    wrap(updateUser),
  );

  app.put(
    '/api/users/:id/permissions',
    {
      schema: routeSchema({
        body: updatePermissionsSchema,
        tags: ['users'],
        summary: "Update a user's permissions",
      }),
      preHandler: [...manageUsers, validateBody(updatePermissionsSchema)],
    },
    wrap(updatePermissions),
  );

  app.put(
    '/api/users/:id/password',
    {
      schema: routeSchema({
        body: resetPasswordSchema,
        tags: ['users'],
        summary: "Reset a user's password (admin only)",
      }),
      preHandler: [...manageUsers, validateBody(resetPasswordSchema)],
    },
    wrap(resetPassword),
  );

  app.post(
    '/api/users/:id/regenerate-secret',
    {
      schema: routeSchema({ tags: ['users'], summary: "Regenerate a user's device secret" }),
      preHandler: manageUsers,
    },
    wrap(regenerateSecret),
  );

  app.get(
    '/api/users/:id/secret',
    {
      schema: routeSchema({ tags: ['users'], summary: "Get a user's device secret" }),
      preHandler: manageUsers,
    },
    wrap(getUserSecret),
  );

  app.post(
    '/api/users/:id/secret',
    {
      schema: routeSchema({
        body: setDeviceSecretSchema,
        tags: ['users'],
        summary: "Set a user's device secret manually",
      }),
      preHandler: [...manageUsers, validateBody(setDeviceSecretSchema)],
    },
    wrap(setUserSecret),
  );

  app.delete(
    '/api/users/:id',
    {
      schema: routeSchema({ tags: ['users'], summary: 'Delete a user' }),
      preHandler: manageUsers,
    },
    wrap(deleteUser),
  );
}
