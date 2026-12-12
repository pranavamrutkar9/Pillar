import 'dotenv/config'
import { z } from 'zod'

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.string().url(),
    FRONTEND_URL: z.preprocess(
      (val) => (val === '' ? undefined : val),
      z.string().url().default('http://localhost:3000')
    ),
    NEXTAUTH_SECRET: z.string().optional(),
    GITHUB_CLIENT_ID: z.string().optional(),
    INTERNAL_API_SECRET: z.preprocess(
      (val) => (typeof val === 'string' ? (val.trim() === '' ? undefined : val.trim()) : val),
      z.string().min(1).optional()
    ),
    REDIS_URL: z.preprocess(
      (val) => (val === '' ? undefined : val),
      z.string().url().default('redis://localhost:6379')
    ),
    DISABLE_REDIS: z.string().optional(),
    DISABLE_WORKER: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && !data.INTERNAL_API_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['INTERNAL_API_SECRET'],
        message: 'INTERNAL_API_SECRET is required when NODE_ENV=production',
      })
    }
  })

const parsedEnv = envSchema.safeParse(process.env)

if (!parsedEnv.success) {
  console.error('Invalid environment variables:', parsedEnv.error.format())
  throw new Error('Invalid environment variables')
}

export const env = parsedEnv.data