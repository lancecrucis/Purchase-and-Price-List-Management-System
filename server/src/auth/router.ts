import bcrypt from 'bcrypt'
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { ApiError, parseInput } from '../api/errors.js'
import { pool } from '../db/pool.js'
import { requireAuth } from './middleware.js'

const router = Router()
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
})

const loginSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(200),
})

router.post('/login', loginLimiter, async (request, response) => {
  const input = parseInput(loginSchema, request.body)
  const result = await pool.query(
    `SELECT id, username, password_hash, code_name, role, can_view_costs
     FROM users WHERE username = $1 AND is_active = true`,
    [input.username],
  )
  const account = result.rows[0]
  const valid = account ? await bcrypt.compare(input.password, account.password_hash) : false

  if (!valid || !account) throw new ApiError(401, 'INVALID_LOGIN', 'Invalid login.')

  await new Promise<void>((resolve, reject) => {
    request.session.regenerate((error) => error ? reject(error) : resolve())
  })

  request.session.user = {
    id: String(account.id),
    username: account.username,
    code_name: account.code_name,
    role: account.role,
    can_view_costs: account.role === 'admin' || account.can_view_costs,
  }

  await new Promise<void>((resolve, reject) => {
    request.session.save((error) => error ? reject(error) : resolve())
  })

  response.json({ user: request.session.user })
})

router.get('/session', requireAuth, (request, response) => {
  response.json({ user: request.user })
})

router.post('/logout', requireAuth, async (request, response) => {
  await new Promise<void>((resolve, reject) => {
    request.session.destroy((error) => error ? reject(error) : resolve())
  })
  response.clearCookie('purchase.sid')
  response.status(204).end()
})

export default router
