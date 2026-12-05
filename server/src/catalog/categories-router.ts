import { Router } from 'express'
import { z } from 'zod'
import { ApiError, parseInput } from '../api/errors.js'
import { idSchema } from '../api/schemas.js'
import { requireAdmin } from '../auth/middleware.js'
import { pool } from '../db/pool.js'

const router = Router()
const categorySchema = z.object({ name: z.string().trim().min(1).max(120) })

router.use('/categories', requireAdmin)

router.get('/categories', async (_request, response) => {
  const result = await pool.query('SELECT id, name, created_at FROM categories ORDER BY lower(name), id')
  response.json({ data: result.rows })
})

router.post('/categories', async (request, response) => {
  const { name } = parseInput(categorySchema, request.body)
  const result = await pool.query(
    'INSERT INTO categories (name) VALUES ($1) RETURNING id, name, created_at',
    [name],
  )
  response.status(201).json({ data: result.rows[0] })
})

router.put('/categories/:id', async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const { name } = parseInput(categorySchema, request.body)
  const result = await pool.query(
    'UPDATE categories SET name = $1 WHERE id = $2 RETURNING id, name, created_at',
    [name, id],
  )
  if (!result.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')
  response.json({ data: result.rows[0] })
})

router.delete('/categories/:id', async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const result = await pool.query('DELETE FROM categories WHERE id = $1 RETURNING id', [id])
  if (!result.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')
  response.status(204).end()
})

export default router
