import type { RequestHandler } from 'express'
import { pool } from '../db/pool.js'
import { ApiError } from '../api/errors.js'
import { canViewCosts, isAdmin } from './policy.js'

export const requireAuth: RequestHandler = async (request, response, next) => {
  const sessionUser = request.session.user
  if (!sessionUser) {
    response.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in required.' } })
    return
  }

  const result = await pool.query(
    `SELECT id, username, full_name, role, can_view_costs, is_active, must_change_password
     FROM users WHERE id = $1`,
    [sessionUser.id],
  )

  const account = result.rows[0]
  if (!account || !account.is_active) {
    request.session.destroy(() => undefined)
    response.clearCookie('purchase.sid')
    response.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in required.' } })
    return
  }

  request.user = {
    id: String(account.id),
    username: account.username,
    full_name: account.full_name,
    role: account.role,
    can_view_costs: canViewCosts(account),
    must_change_password: account.must_change_password,
  }
  request.session.user = request.user
  next()
}

export const requireAdmin: RequestHandler = (request, _response, next) => {
  if (!request.user) {
    next(new ApiError(401, 'UNAUTHENTICATED', 'Sign in required.'))
    return
  }
  if (!isAdmin(request.user.role)) {
    next(new ApiError(403, 'FORBIDDEN', 'Forbidden.'))
    return
  }
  next()
}
