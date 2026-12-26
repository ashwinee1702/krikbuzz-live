import { z } from 'zod';
import { PREDICTION_BUCKETS } from './types.js';

// Every body schema is .strict(): unknown keys (e.g. "role", "id") are rejected, not ignored,
// which blocks mass-assignment attempts at the validation layer.

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const cleanText = (s) => s.replace(CONTROL_CHARS, '');

export const matchIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Invalid match id');

const emailSchema = z.string().trim().toLowerCase().email().max(254);

// bcrypt only uses the first 72 bytes, so cap the length
export const newPasswordSchema = z.string().min(8, 'Password must be at least 8 characters').max(72)
  .refine((p) => new TextEncoder().encode(p).length <= 72, 'Password is too long');

export const passwordChangeSchema = z
  .object({ currentPassword: z.string().min(1).max(72), newPassword: newPasswordSchema })
  .strict()
  .refine((b) => b.currentPassword !== b.newPassword, { message: 'Choose a different password', path: ['newPassword'] });

export const signupSchema = z
  .object({
    email: emailSchema,
    password: newPasswordSchema,
    name: z
      .string()
      .trim()
      .transform((s) => s.replace(/\s+/g, ' '))
      .pipe(
        z
          .string()
          .min(1, 'Name is required')
          .max(60)
          .regex(/^[\p{L}\p{N} .,'’-]+$/u, 'Name contains unsupported characters'),
      ),
  })
  .strict();

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(72) }).strict();

export const matchIdParamSchema = z.object({ id: matchIdSchema });

export const ballsQuerySchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});

export const predictionSchema = z
  .object({
    innings: z.number().int().min(1).max(1000),
    over: z.number().int().min(0).max(99),
    bucket: z.enum(PREDICTION_BUCKETS),
  })
  .strict();

export const chatSchema = z
  .object({ text: z.string().transform(cleanText).pipe(z.string().trim().min(1).max(500)) })
  .strict();

export const askSchema = z
  .object({ question: z.string().transform(cleanText).pipe(z.string().trim().min(3).max(500)) })
  .strict();

export const simulateSchema = z.object({ count: z.number().int().min(1).max(50).default(1) }).strict();

export const wsQuerySchema = z.object({
  matchId: matchIdSchema,
  since: z.coerce.number().int().min(0).max(2147483647).default(0),
});
