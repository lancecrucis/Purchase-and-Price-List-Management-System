import bcrypt from 'bcrypt'
import { Router } from 'express'
import { z } from 'zod'
import { ApiError, parseInput } from '../api/errors.js'
import { idSchema, paginationSchema, sortSchema, withPage } from '../api/schemas.js'
import { requireAdmin } from '../auth/middleware.js'
import { pool } from '../db/pool.js'

const router = Router()
const createUserSchema = z.object({
  username: z.string().trim().min(1).max(80),
  full_name: z.string().trim().min(1).max(120),
  email: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
  phone_number: z.string().trim().max(40).optional(),
  password: z.string().min(12).max(200),
  can_view_costs: z.boolean().default(false),
})
const updateUserSchema = z.object({
  username: z.string().trim().min(1).max(80).optional(),
  full_name: z.string().trim().min(1).max(120).optional(),
  email: z.union([z.string().trim().email().max(254), z.literal('')]).nullable().optional(),
  phone_number: z.string().trim().max(40).nullable().optional(),
  password: z.string().min(12).max(200).optional(),
  can_view_costs: z.boolean().optional(),
  is_active: z.boolean().optional(),
})

router.use('/users', requireAdmin)

router.get('/users', async (request, response) => {
  const query = parseInput(paginationSchema.extend(sortSchema.shape), request.query)
  const offset = (query.page - 1) * query.page_size
  const pattern = `%${query.search}%`
  const sortColumns: Record<string, string> = { username: 'lower(username)', full_name: 'lower(full_name)', costs: 'can_view_costs', status: 'is_active' }
  const orderColumn = sortColumns[query.sort_by ?? ''] ?? 'lower(full_name)'
  const orderDirection = query.sort_direction === 'desc' ? 'DESC' : 'ASC'
  const result = await pool.query(
    `SELECT id, username, full_name, email, phone_number, role, can_view_costs, is_active, created_at,
            count(*) OVER()::int AS total
     FROM users
     WHERE role = 'staff' AND ($1 = '' OR username ILIKE $2 OR full_name ILIKE $2 OR email ILIKE $2 OR phone_number ILIKE $2)
     ORDER BY ${orderColumn} ${orderDirection}, id LIMIT $3 OFFSET $4`,
    [query.search, pattern, query.page_size, offset],
  )
  const data = result.rows.map((row) => {
    const user = { ...row }
    delete user.total
    return user
  })
  response.json(withPage(data, query.page, query.page_size, result.rows[0]?.total ?? 0))
})

router.post('/users', async (request, response) => {
  const input = parseInput(createUserSchema, request.body)
  const hash = await bcrypt.hash(input.password, 12)
  const result = await pool.query(
    `INSERT INTO users (username, password_hash, full_name, email, phone_number, role, can_view_costs)
     VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), 'staff', $6)
     RETURNING id, username, full_name, email, phone_number, role, can_view_costs, is_active, created_at`,
    [input.username, hash, input.full_name, input.email ?? '', input.phone_number ?? '', input.can_view_costs],
  )
  response.status(201).json({ data: result.rows[0] })
})

router.put('/users/:id', async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const input = parseInput(updateUserSchema, request.body)
  if (Object.keys(input).length === 0) throw new ApiError(400, 'INVALID_INPUT', 'Invalid request.')

  const assignments: string[] = []
  const values: unknown[] = []
  for (const field of ['username', 'full_name', 'email', 'phone_number', 'can_view_costs', 'is_active'] as const) {
    if (input[field] !== undefined) {
      values.push((field === 'email' || field === 'phone_number') && input[field] === '' ? null : input[field])
      assignments.push(`${field} = $${values.length}`)
    }
  }
  if (input.password) {
    values.push(await bcrypt.hash(input.password, 12))
    assignments.push(`password_hash = $${values.length}`)
  }
  values.push(id)

  const result = await pool.query(
    `UPDATE users SET ${assignments.join(', ')}
     WHERE id = $${values.length} AND role = 'staff'
     RETURNING id, username, full_name, email, phone_number, role, can_view_costs, is_active, created_at`,
    values,
  )
  if (!result.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')
  response.json({ data: result.rows[0] })
})

router.delete('/users/:id', async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const result = await pool.query(
    `UPDATE users SET is_active = false WHERE id = $1 AND role = 'staff' AND is_active = true RETURNING id`,
    [id],
  )
  if (!result.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')
  response.status(204).end()
})

export default router
