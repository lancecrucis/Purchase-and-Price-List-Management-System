import express from 'express'

let backendAppPromise: Promise<typeof import('./app.js')> | undefined

function configurationProblems() {
  const problems: string[] = []
  const databaseUrl = process.env.DATABASE_URL?.trim()

  if (!databaseUrl) {
    problems.push('DATABASE_URL')
  } else {
    try {
      const parsed = new URL(databaseUrl)
      if (
        !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
        !parsed.hostname ||
        !parsed.username ||
        !parsed.password ||
        parsed.pathname.length < 2
      ) {
        problems.push('DATABASE_URL')
      }
    } catch {
      problems.push('DATABASE_URL')
    }
  }

  const sessionSecret = process.env.SESSION_SECRET
  if (!sessionSecret || sessionSecret.length < 32) {
    problems.push('SESSION_SECRET')
  }

  return problems
}

function logStartupFailure(error: unknown) {
  const details: { name: string; code?: string; message?: string } = {
    name: error instanceof Error ? error.name : 'UnknownError',
  }

  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') {
    details.code = error.code
  }

  if (error instanceof Error) {
    let message = error.message
    for (const secret of [process.env.DATABASE_URL, process.env.SESSION_SECRET]) {
      if (secret) message = message.replaceAll(secret, '[redacted]')
    }
    details.message = message.replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, 'postgresql://[credentials-redacted]@')
  }

  console.error('[backend] Express app failed to initialize', details)
}

const app = express()

app.use(async (request, response, next) => {
  const problems = configurationProblems()
  if (problems.length) {
    response.status(503).json({
      error: {
        code: 'BACKEND_CONFIGURATION_REQUIRED',
        message: 'Set the required backend environment variables in Vercel.',
        missingOrInvalid: problems,
      },
    })
    return
  }

  try {
    backendAppPromise ??= import('./app.js')
    const { app: backendApp } = await backendAppPromise
    backendApp(request, response, next)
  } catch (error) {
    logStartupFailure(error)
    if (!response.headersSent) {
      response.status(503).json({
        error: {
          code: 'BACKEND_STARTUP_FAILED',
          message: 'The backend could not start. Check the Vercel Function logs.',
        },
      })
    }
  }
})

export default app
