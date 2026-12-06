import { Router } from 'express'
import { z } from 'zod'
import { ApiError, parseInput } from '../api/errors.js'
import { idSchema, moneySchema, paginationSchema, sortSchema, withPage } from '../api/schemas.js'
import { requireAdmin } from '../auth/middleware.js'
import { productCostColumn } from './visibility.js'
import { pool } from '../db/pool.js'
import { encodeCostAmount } from './cost-code.js'

const router = Router()
const productSchema = z.object({
  product_name: z.string().trim().min(1).max(180),
  category_id: idSchema,
  unit: z.string().trim().min(1).max(40),
  numerical_value: moneySchema,
  selling_price: moneySchema,
})
const searchSchema = z.object({ q: z.string().trim().min(1).max(120) })

async function ensureCostCodeId(value: string) {
  const rows = await pool.query('SELECT digit, letter FROM cost_digit_mapping ORDER BY digit')
  const code = encodeCostAmount(value, rows.rows.map((row) => row.letter))
  const result = await pool.query(
    `INSERT INTO unit_cost_codes (code, numerical_value) VALUES ($1, $2)
     ON CONFLICT (code) DO UPDATE SET numerical_value = EXCLUDED.numerical_value, updated_at = now()
     RETURNING id`,
    [code, value],
  )
  return result.rows[0].id as string
}

router.get('/products/search', async (request, response) => {
  const { q } = parseInput(searchSchema, request.query)
  const amountQuery = q.replace(/[₱,\s]/g, '') || '__no_amount__'
  const canViewCosts = request.user!.role === 'admin'
  const costCodeMatch = canViewCosts ? ' OR cc.code ILIKE $1' : ''
  const costCodePrefixMatch = canViewCosts ? ' OR cc.code ILIKE $2' : ''
  const amountMatch = canViewCosts ? ' OR cc.numerical_value::text ILIKE $4' : ''
  const searchValues: string[] = [`%${q}%`, `${q}%`, q, `%${amountQuery}%`]
  const result = await pool.query(
    `SELECT p.id, p.product_name, p.category_id, c.name AS category_name, p.unit,
            p.unit_cost_code_id, p.selling_price::text AS selling_price,
            p.is_active${productCostColumn(canViewCosts)}
     FROM products p
     JOIN categories c ON c.id = p.category_id
     JOIN unit_cost_codes cc ON cc.id = p.unit_cost_code_id
     WHERE p.is_active = true AND (
       p.product_name ILIKE $1${costCodeMatch} OR c.name ILIKE $1 OR p.unit ILIKE $1 OR p.selling_price::text ILIKE $4${amountMatch}
     )
     ORDER BY (p.product_name ILIKE $2${costCodePrefixMatch} OR c.name ILIKE $2 OR p.unit ILIKE $2) DESC,
              similarity(p.product_name, $3) DESC, lower(p.product_name)
     LIMIT 20`,
    searchValues,
  )
  response.json({ data: result.rows })
})

router.get('/products', async (request, response) => {
  const query = parseInput(paginationSchema.extend(sortSchema.shape).extend({
    category_id: idSchema.optional(),
  }), request.query)
  const offset = (query.page - 1) * query.page_size
  const values: unknown[] = []
  const conditions = ['p.is_active = true']

  if (query.search) {
    values.push(`%${query.search}%`)
    const textPattern = `$${values.length}`
    const amountQuery = query.search.replace(/[₱,\s]/g, '') || '__no_amount__'
    values.push(`%${amountQuery}%`)
    const amountPattern = `$${values.length}`
    const costCodeMatch = request.user!.role === 'admin' ? ` OR cc.code ILIKE ${textPattern}` : ''
    const numericCostMatch = request.user!.role === 'admin' ? ` OR cc.numerical_value::text ILIKE ${amountPattern}` : ''
    conditions.push(`(
      p.product_name ILIKE ${textPattern}${costCodeMatch} OR c.name ILIKE ${textPattern}
      OR p.unit ILIKE ${textPattern} OR p.selling_price::text ILIKE ${amountPattern}${numericCostMatch}
    )`)
  }
  if (query.category_id) {
    values.push(query.category_id)
    conditions.push(`p.category_id = $${values.length}`)
  }

  const where = conditions.join(' AND ')
  const sortColumns: Record<string, string> = { product: 'lower(p.product_name)', category: 'lower(c.name)', unit: 'lower(p.unit)', selling_price: 'p.selling_price' }
  if (request.user!.role === 'admin') {
    sortColumns.code = 'lower(cc.code)'
    sortColumns.unit_cost = 'cc.numerical_value'
  }
  const orderColumn = sortColumns[query.sort_by ?? ''] ?? 'lower(p.product_name)'
  const orderDirection = query.sort_direction === 'desc' ? 'DESC' : 'ASC'
  const count = await pool.query(`SELECT count(*)::int AS total FROM products p JOIN categories c ON c.id = p.category_id JOIN unit_cost_codes cc ON cc.id = p.unit_cost_code_id WHERE ${where}`, values)
  values.push(query.page_size, offset)
  const result = await pool.query(
    `SELECT p.id, p.product_name, p.category_id, c.name AS category_name, p.unit,
            p.unit_cost_code_id, p.selling_price::text AS selling_price,
            p.created_at, p.updated_at${productCostColumn(request.user!.role === 'admin')}
     FROM products p
     JOIN categories c ON c.id = p.category_id
     JOIN unit_cost_codes cc ON cc.id = p.unit_cost_code_id
     WHERE ${where}
     ORDER BY ${orderColumn} ${orderDirection}, p.id
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  )
  response.json(withPage(result.rows, query.page, query.page_size, count.rows[0].total))
})

router.post('/products', requireAdmin, async (request, response) => {
  const input = parseInput(productSchema, request.body)
  const costCodeId = await ensureCostCodeId(input.numerical_value)
  const result = await pool.query(
    `INSERT INTO products (product_name, category_id, unit, unit_cost_code_id, selling_price)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, product_name, category_id, unit, unit_cost_code_id, selling_price::text AS selling_price,
               is_active, created_at, updated_at`,
    [input.product_name, input.category_id, input.unit, costCodeId, input.selling_price],
  )
  response.status(201).json({ data: result.rows[0] })
})

router.put('/products/:id', requireAdmin, async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const input = parseInput(productSchema, request.body)
  const costCodeId = await ensureCostCodeId(input.numerical_value)
  const result = await pool.query(
    `UPDATE products SET product_name = $1, category_id = $2, unit = $3, unit_cost_code_id = $4,
       selling_price = $5, updated_at = now()
     WHERE id = $6 AND is_active = true
     RETURNING id, product_name, category_id, unit, unit_cost_code_id, selling_price::text AS selling_price,
               is_active, created_at, updated_at`,
    [input.product_name, input.category_id, input.unit, costCodeId, input.selling_price, id],
  )
  if (!result.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')
  response.json({ data: result.rows[0] })
})

router.delete('/products/:id', requireAdmin, async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const result = await pool.query(
    'UPDATE products SET is_active = false, updated_at = now() WHERE id = $1 AND is_active = true RETURNING id',
    [id],
  )
  if (!result.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')
  response.status(204).end()
})

export default router
