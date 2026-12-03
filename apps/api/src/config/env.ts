import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  NEXTAUTH_SECRET: z.string().optional(),
  GITHUB_CLIENT_ID: z.string().optional(),
  REDIS_URL: z.preprocess(
    (val) => (val === '' ? undefined : val),
    z.string().url().default('redis://localhost:6379')
  ),
  DISABLE_REDIS: z.string().optional(),
  DISABLE_WORKER: z.string().optional(),
})

const parsedEnv = envSchema.safeParse(process.env)

if (!parsedEnv.success) {
  console.error('Invalid environment variables:', parsedEnv.error.format())
  throw new Error('Invalid environment variables')
}

export const env = parsedEnv.data