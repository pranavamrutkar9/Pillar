import 'dotenv/config'
import './config/env.js'
import express from 'express'
import cors from 'cors'
// For local dev with local Redis, workers run inside the same process.
if (process.env.DISABLE_REDIS !== 'true' && process.env.DISABLE_WORKER !== 'true') {
  import('./workers/index.js');
}
import authRouter from './routes/auth.js'
import workspacesRouter from './routes/workspaces.js'
import invitesRouter from './routes/invites.js'
import projectsRouter from './routes/projects.js'
import projectSingularRouter from './routes/project.js'
import projectMembersRouter from './routes/projectMembers.js'
import onboardingRouter from './routes/onboarding.js'
import issuesRouter from './routes/issues.js'
import commentsRouter from './routes/comments.js'
import statusesRouter from './routes/statuses.js'
import labelsRouter from './routes/labels.js'
import notificationsRouter from './routes/notifications.js'
import healthRouter from './routes/health.js'
import usersRouter from './routes/users.js'
import profilesRouter from './routes/profiles.js'
import showcaseRouter from './routes/showcase.js'
import { githubRouter } from './routes/github.js'
import { errorHandler } from './middleware/errorHandler.js'

const app = express()
app.set('trust proxy', 1)

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}))

app.use('/api/github/webhook', express.raw({ type: 'application/json' }))
app.use(express.json())

app.use('/api', healthRouter)
app.use('/api/auth', authRouter)
app.use('/api/users', usersRouter)
app.use('/api/profiles', profilesRouter)
app.use('/api/showcase', showcaseRouter)
app.use('/api/workspaces', workspacesRouter)
app.use('/api/workspaces/:workspaceId/projects', projectsRouter)
app.use('/api/projects/:projectId/members', projectMembersRouter)
app.use('/api/projects/:projectId/onboarding', onboardingRouter)
app.use('/api/projects', projectSingularRouter)
app.use('/api/projects/:projectId/issues', issuesRouter)
app.use('/api/projects/:projectId/statuses', statusesRouter)
app.use('/api/projects/:projectId/labels', labelsRouter)
app.use('/api/issues/:issueId/comments', commentsRouter)
app.use('/api/invites', invitesRouter)
app.use('/api/notifications', notificationsRouter)
app.use('/api/github', githubRouter)
import cyclesRouter from './routes/cycles.js'
import modulesRouter from './routes/modules.js'

app.use('/api/projects/:projectId/cycles', cyclesRouter)
app.use('/api/projects/:projectId/modules', modulesRouter)

import adrsRouter from './routes/adrs.js'
import rfcsRouter from './routes/rfcs.js'
import standupsRouter from './routes/standups.js'
import prdBreakdownRouter from './routes/prdBreakdown.js'

app.use('/api/projects/:projectId/adrs', adrsRouter)
app.use('/api/projects/:projectId/rfcs', rfcsRouter)
app.use('/api/workspaces/:workspaceId/standups', standupsRouter)
app.use('/api/workspaces/:workspaceId/ai/breakdown', prdBreakdownRouter)
app.use('/api/workspaces/:workspaceId/prd', prdBreakdownRouter)

app.use(errorHandler)

import { OnboardingJobKind } from '@prisma/client'
import { createServer } from 'http'
import { initSocket } from './lib/socket.js'
import { registerHandler, startPoller } from './services/onboarding/dispatch/dbPoller.js'
import { generateDay0Brief } from './services/onboarding/generateDay0Brief.js'
import { generateDay7Readiness } from './services/onboarding/generateDay7Readiness.js'

const httpServer = createServer(app)
initSocket(httpServer)

registerHandler(OnboardingJobKind.DAY0_BRIEF, (job) => generateDay0Brief(job))
registerHandler(OnboardingJobKind.DAY7_READINESS, (job) => generateDay7Readiness(job))
if (process.env.DISABLE_ONBOARDING_POLLER !== 'true') {
  startPoller()
}

const port = Number(process.env.PORT) || 4000
httpServer.listen(port, () => console.log(`API & Socket Server running on port ${port}`))
