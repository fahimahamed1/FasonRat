import type { FastifyReply, FastifyRequest, FastifySchema } from 'fastify';
import type { ZodType } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

export function zodToFastifySchema(schema: ZodType): Record<string, unknown> {
  return zodToJsonSchema(schema, { target: 'openApi3' }) as Record<string, unknown>;
}

export function routeSchema(opts: {
  body?: ZodType;
  querystring?: ZodType;
  params?: ZodType;
  response?: Record<number, ZodType>;
  tags?: string[];
  summary?: string;
  description?: string;
}): FastifySchema {
  const schema: FastifySchema & { tags?: string[] } = {};
  if (opts.body) schema.body = zodToFastifySchema(opts.body);
  if (opts.querystring) schema.querystring = zodToFastifySchema(opts.querystring);
  if (opts.params) schema.params = zodToFastifySchema(opts.params);
  if (opts.response) {
    const response: Record<string, unknown> = {};
    for (const [code, zodSchema] of Object.entries(opts.response)) {
      response[code] = zodToFastifySchema(zodSchema);
    }
    schema.response = response as FastifySchema['response'];
  }
  if (opts.tags) schema.tags = opts.tags;
  if (opts.summary) schema.summary = opts.summary;
  if (opts.description) schema.description = opts.description;
  return schema;
}

type ValidateTarget = 'body' | 'query' | 'params';

function fieldValidator(field: ValidateTarget, label: string) {
  return (schema: ZodType) => {
    return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
      const result = schema.safeParse(req[field]);
      if (!result.success) {
        const firstIssue = result.error.issues[0];
        const message = firstIssue ? `${firstIssue.path.join('.')}: ${firstIssue.message}` : label;
        reply.code(400).send({ success: false, error: message });
        return;
      }
      (req as unknown as Record<string, unknown>)[field] = result.data;
    };
  };
}

export const validateBody = fieldValidator('body', 'Invalid request body');
export const validateQuery = fieldValidator('query', 'Invalid query params');
export const validateParams = fieldValidator('params', 'Invalid params');
