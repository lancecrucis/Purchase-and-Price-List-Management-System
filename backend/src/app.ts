import 'dotenv/config'
import connectPgSimple from 'connect-pg-simple'
import cors from 'cors'
import express from 'express'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import session from 'express-session'
import helmetImport from 'helmet'
import { ApiError, errorHandler, notFound } from './api/errors.js'
import { z } from 'zod'
import { requireAuth } from './auth/middleware.js'
import authRouter from './auth/router.js'
import categoriesRouter from './catalog/categories-router.js'
import costCodesRouter from './catalog/cost-codes-router.js'
import productsRouter from './catalog/products-router.js'
import { pool } from './db/pool.js'
import dashboardRouter from './dashboard/router.js'
import purchasesRouter from './purchases/router.js'
import usersRouter from './users/router.js'

const sessionSecret = z.string().min(32).parse(process.env.SESSION_SECRET)
const allowedOrigins = (process.env.WEB_ORIGIN ?? 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
const PgStore = connectPgSimple(session)
const frontendDistPath = fileURLToPath(new URL('../../frontend/dist/', import.meta.url))

const helmet = helmetImport as unknown as (options?: Record<string, unknown>) => express.RequestHandler

export const app = express()
app.disable('x-powered-by')

if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1)

app.use(helmet())
app.use(cors({ origin: allowedOrigins, credentials: true }))
app.use(express.json({ limit: '100kb' }))

app.get('/api/health', async (_request, response) => {
  try {
    await pool.query('SELECT 1')
    const migrationTable = await pool.query("SELECT to_regclass('public.schema_migrations') AS table_name")
    if (!migrationTable.rows[0]?.table_name) {
      response.status(503).json({ status: 'not_ready', reason: 'database_migrations_required' })
      return
    }

    const latestMigration = await pool.query(
      "SELECT 1 FROM schema_migrations WHERE version = '006_admin_first_login_password'",
    )
    if (!latestMigration.rowCount) {
      response.status(503).json({ status: 'not_ready', reason: 'database_migrations_required' })
      return
    }

    response.json({ status: 'ok', database: 'connected', schema: 'ready' })
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
      ? error.code
      : undefined
    console.error('[api/health] database readiness check failed', {
      name: error instanceof Error ? error.name : 'UnknownError',
      ...(code ? { code } : {}),
    })
    response.status(503).json({ status: 'not_ready', reason: 'database_connection_failed' })
  }
})

app.use(session({
  name: 'purchase.sid',
  store: new PgStore({ pool, createTableIfMissing: true }),
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.COOKIE_CROSS_SITE === 'true' ? 'none' : 'lax',
    maxAge: 8 * 60 * 60 * 1000,
  },
}))

app.use('/api/auth', authRouter)
app.use('/api', requireAuth, (request, _response, next) => {
  const allowedDuringPasswordChange = request.path === '/auth/change-password' || request.path === '/auth/logout' || request.path === '/auth/session'
  if (request.user?.must_change_password && !allowedDuringPasswordChange) {
    next(new ApiError(403, 'PASSWORD_CHANGE_REQUIRED', 'Change your password to continue.'))
    return
  }
  next()
})
app.use('/api', dashboardRouter)
app.use('/api', categoriesRouter)
app.use('/api', costCodesRouter)
app.use('/api', productsRouter)
app.use('/api', purchasesRouter)
app.use('/api', usersRouter)

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(frontendDistPath))
  app.use((request, response, next) => {
    if (
      request.method !== 'GET' ||
      request.path === '/api' ||
      request.path.startsWith('/api/') ||
      extname(request.path)
    ) {
      next()
      return
    }

    response.sendFile(join(frontendDistPath, 'index.html'), (error) => {
      if (error) next(error)
    })
  })
}

app.use(notFound)
app.use(errorHandler)
