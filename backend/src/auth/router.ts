import bcrypt from 'bcrypt'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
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
const passwordChangeSchema = z.object({
  current_password: z.string().min(1).max(200),
  new_password: z.string().min(6).max(200),
})

router.post('/login', loginLimiter, async (request, response) => {
  const input = parseInput(loginSchema, request.body)
  const result = await pool.query(
    `SELECT id, username, password_hash, full_name, role, must_change_password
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
    full_name: account.full_name,
    role: account.role,
    can_view_costs: account.role === 'admin',
    must_change_password: account.must_change_password,
  }

  await new Promise<void>((resolve, reject) => {
    request.session.save((error) => error ? reject(error) : resolve())
  })

  response.json({ user: request.session.user })
})

router.get('/session', requireAuth, (request, response) => {
  response.json({ user: request.user })
})

router.post('/change-password', requireAuth, async (request, response) => {
  const input = parseInput(passwordChangeSchema, request.body)
  const account = await pool.query('SELECT password_hash FROM users WHERE id = $1 AND is_active = true', [request.user!.id])
  if (!account.rowCount || !await bcrypt.compare(input.current_password, account.rows[0].password_hash)) {
    throw new ApiError(400, 'CURRENT_PASSWORD_INVALID', 'Current password is incorrect.')
  }
  if (await bcrypt.compare(input.new_password, account.rows[0].password_hash)) {
    throw new ApiError(400, 'PASSWORD_UNCHANGED', 'Choose a new password that is different from the temporary password.')
  }
  const passwordHash = await bcrypt.hash(input.new_password, 12)
  await pool.query('UPDATE users SET password_hash = $1, must_change_password = false WHERE id = $2', [passwordHash, request.user!.id])
  request.user!.must_change_password = false
  request.session.user = request.user!
  await new Promise<void>((resolve, reject) => request.session.save((error) => error ? reject(error) : resolve()))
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
