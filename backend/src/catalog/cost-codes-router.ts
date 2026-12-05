import { Router } from 'express'
import { z } from 'zod'
import { ApiError, parseInput } from '../api/errors.js'
import { idSchema, moneySchema } from '../api/schemas.js'
import { requireAdmin } from '../auth/middleware.js'
import { pool } from '../db/pool.js'
import { encodeCostAmount } from './cost-code.js'

const router = Router()
async function currentMapping() {
  const rows = await pool.query('SELECT digit, letter FROM cost_digit_mapping ORDER BY digit')
  return rows.rows.map((row) => row.letter as string)
}

const costCodeSchema = z.object({
  numerical_value: moneySchema,
})

router.use('/cost-codes', requireAdmin)

const mappingSchema = z.object({
  mapping: z.array(z.object({ digit: z.number().int().min(0).max(9), letter: z.string().regex(/^[A-Z]$/) })).length(10)
    .refine((rows) => new Set(rows.map((row) => row.digit)).size === 10 && new Set(rows.map((row) => row.letter)).size === 10),
})

router.get('/cost-code-mapping', requireAdmin, async (_request, response) => {
  const result = await pool.query('SELECT digit, letter FROM cost_digit_mapping ORDER BY digit')
  response.json({ data: result.rows })
})

router.put('/cost-code-mapping', requireAdmin, async (request, response) => {
  const { mapping } = parseInput(mappingSchema, request.body)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('DELETE FROM cost_digit_mapping')
    for (const row of mapping) await client.query('INSERT INTO cost_digit_mapping (digit, letter) VALUES ($1, $2)', [row.digit, row.letter])
    await client.query("UPDATE unit_cost_codes SET code = 'TEMP-' || id::text")
    const codes = await client.query('SELECT id, numerical_value::text FROM unit_cost_codes ORDER BY id')
    for (const cost of codes.rows) {
      await client.query('UPDATE unit_cost_codes SET code = $1, updated_at = now() WHERE id = $2', [encodeCostAmount(cost.numerical_value, mapping.sort((a, b) => a.digit - b.digit).map((row) => row.letter)), cost.id])
    }
    await client.query(`UPDATE purchase_items pi SET unit_cost_code_snapshot = translate(regexp_replace(pi.numerical_unit_cost_snapshot::text, '\\.00$', ''), '0123456789.', $1)`, [mapping.sort((a, b) => a.digit - b.digit).map((row) => row.letter).join('') + '-'])
    await client.query('COMMIT')
    response.json({ data: mapping.sort((a, b) => a.digit - b.digit) })
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
})

router.get('/cost-codes', async (_request, response) => {
  const result = await pool.query(
    'SELECT id, code, numerical_value::text, created_at, updated_at FROM unit_cost_codes ORDER BY code',
  )
  response.json({ data: result.rows })
})

router.post('/cost-codes', async (request, response) => {
  const input = parseInput(costCodeSchema, request.body)
  const code = encodeCostAmount(input.numerical_value, await currentMapping())
  const result = await pool.query(
    `INSERT INTO unit_cost_codes (code, numerical_value) VALUES ($1, $2)
     RETURNING id, code, numerical_value::text, created_at, updated_at`,
    [code, input.numerical_value],
  )
  response.status(201).json({ data: result.rows[0] })
})

router.put('/cost-codes/:id', async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const input = parseInput(costCodeSchema, request.body)
  const code = encodeCostAmount(input.numerical_value, await currentMapping())
  const result = await pool.query(
    `UPDATE unit_cost_codes SET code = $1, numerical_value = $2, updated_at = now()
     WHERE id = $3 RETURNING id, code, numerical_value::text, created_at, updated_at`,
    [code, input.numerical_value, id],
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
