import 'dotenv/config'
import connectPgSimple from 'connect-pg-simple'
import cors from 'cors'
import express from 'express'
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

const helmet = helmetImport as unknown as (options?: Record<string, unknown>) => express.RequestHandler

export const app = express()
app.disable('x-powered-by')

if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1)

app.use(helmet())
app.use(cors({ origin: allowedOrigins, credentials: true }))
app.use(express.json({ limit: '100kb' }))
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

app.use(notFound)
app.use(errorHandler)
