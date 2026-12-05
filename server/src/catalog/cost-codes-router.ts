import { Router } from 'express'
import { z } from 'zod'
import { ApiError, parseInput } from '../api/errors.js'
import { idSchema, moneySchema } from '../api/schemas.js'
import { requireAdmin } from '../auth/middleware.js'
import { pool } from '../db/pool.js'

const router = Router()
const costCodeSchema = z.object({
  code: z.string().trim().min(1).max(40),
  numerical_value: moneySchema,
})

router.use('/cost-codes', requireAdmin)

router.get('/cost-codes', async (_request, response) => {
  const result = await pool.query(
    'SELECT id, code, numerical_value::text, created_at, updated_at FROM unit_cost_codes ORDER BY code',
  )
  response.json({ data: result.rows })
})

router.post('/cost-codes', async (request, response) => {
  const input = parseInput(costCodeSchema, request.body)
  const result = await pool.query(
    `INSERT INTO unit_cost_codes (code, numerical_value) VALUES ($1, $2)
     RETURNING id, code, numerical_value::text, created_at, updated_at`,
    [input.code, input.numerical_value],
  )
  response.status(201).json({ data: result.rows[0] })
})

router.put('/cost-codes/:id', async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const input = parseInput(costCodeSchema, request.body)
  const result = await pool.query(
    `UPDATE unit_cost_codes SET code = $1, numerical_value = $2, updated_at = now()
     WHERE id = $3 RETURNING id, code, numerical_value::text, created_at, updated_at`,
    [input.code, input.numerical_value, id],
  )
  if (!result.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')
  response.json({ data: result.rows[0] })
})

router.delete('/cost-codes/:id', async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const result = await pool.query('DELETE FROM unit_cost_codes WHERE id = $1 RETURNING id', [id])
  if (!result.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')
  response.status(204).end()
})

export default router
