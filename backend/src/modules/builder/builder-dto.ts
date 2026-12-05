import { z } from 'zod';
import { APP_NAME_MAX_BYTES } from './apk-patcher/index.js';

const FORBIDDEN_CHARS = /[\r\n=!#\\]/;

export const buildFieldsSchema = z.object({
  serverUrl: z
    .string()
    .url()
    .regex(/^https?:\/\/.+/, 'Server URL must start with http:// or https://'),
  homePageUrl: z
    .string()
    .url()
    .regex(/^https?:\/\/.+/, 'Home page URL must start with http:// or https://'),
  appName: z
    .string()
    .min(1)
    .refine(
      (v) => Buffer.byteLength(v, 'utf-8') <= APP_NAME_MAX_BYTES,
      `App name must be ${APP_NAME_MAX_BYTES} bytes or less`,
    )
    .refine(
      (v) => !FORBIDDEN_CHARS.test(v),
      'App name cannot contain newlines, backslashes, "=", "#" or "!"',
    ),
});

export type BuildFields = z.infer<typeof buildFieldsSchema>;
