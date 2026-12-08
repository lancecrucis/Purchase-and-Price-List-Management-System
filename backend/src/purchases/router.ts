import { Router } from 'express'
import { z } from 'zod'
import { ApiError, parseInput } from '../api/errors.js'
import { idSchema, paginationSchema, sortSchema, withPage } from '../api/schemas.js'
import { requireAdmin } from '../auth/middleware.js'
import { pool } from '../db/pool.js'
import {
  centsToMoney,
  moneyToCents,
  purchaseItemResponse,
  purchaseSummaryResponse,
  snapshotPurchaseItem,
} from './logic.js'

const router = Router()
const purchaseInputSchema = z.object({
  items: z.array(z.object({
    product_id: idSchema,
    quantity: z.number().int().positive().max(2147483647),
  })).min(1).max(100).refine(
    (items) => new Set(items.map((item) => item.product_id)).size === items.length,
    'Duplicate products are not allowed.',
  ),
})
const correctionSchema = purchaseInputSchema.extend({
  expected_revision: z.number().int().min(0),
  reason: z.enum(['wrong_product', 'wrong_quantity', 'item_added_or_removed', 'other']),
  other_reason: z.string().trim().max(500).optional(),
}).refine((input) => input.reason !== 'other' || Boolean(input.other_reason), {
  message: 'Enter a reason for the correction.',
})
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value
})
const recordsQuerySchema = paginationSchema.extend(sortSchema.shape).extend({
  date_from: dateSchema.optional(),
  date_to: dateSchema.optional(),
  staff_id: idSchema.optional(),
})

router.post('/purchases', async (request, response) => {
  const input = parseInput(purchaseInputSchema, request.body)
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    const productIds = input.items.map((item) => item.product_id)
    const productsResult = await client.query(
      `SELECT p.id, p.product_name, p.unit, cc.code, cc.numerical_value::text AS numerical_value,
              p.selling_price::text AS selling_price
       FROM products p
       JOIN unit_cost_codes cc ON cc.id = p.unit_cost_code_id
       WHERE p.id = ANY($1::bigint[]) AND p.is_active = true
       FOR UPDATE OF p, cc`,
      [productIds],
    )
    if (productsResult.rowCount !== productIds.length) {
      throw new ApiError(409, 'PRODUCT_UNAVAILABLE', 'One or more products are unavailable.')
    }

    const productMap = new Map(productsResult.rows.map((product) => [String(product.id), {
      ...product,
      id: String(product.id),
    }]))
    const snapshots = input.items.map((item) => {
      const product = productMap.get(item.product_id)
      if (!product) throw new ApiError(409, 'PRODUCT_UNAVAILABLE', 'One or more products are unavailable.')
      return snapshotPurchaseItem(product, item.quantity)
    })

    const totalCents = snapshots.reduce((total, item) => total + moneyToCents(item.total_amount), 0n)
    const referenceParts = await client.query(
      `SELECT to_char(timezone('Asia/Manila', now()), 'YYYYMMDD') AS purchase_date,
              nextval('purchase_reference_seq')::text AS sequence_number`,
    )
    const reference = `PO-${referenceParts.rows[0].purchase_date}-${referenceParts.rows[0].sequence_number.padStart(4, '0')}`
    const totalAmount = centsToMoney(totalCents)
    const purchase = await client.query(
      `INSERT INTO purchases (reference_number, staff_id, total_amount)
       VALUES ($1, $2, $3) RETURNING id, reference_number, created_at`,
      [reference, request.user!.id, totalAmount],
    )

    for (const item of snapshots) {
      await client.query(
        `INSERT INTO purchase_items (
           purchase_id, product_id, product_name_snapshot, unit_snapshot,
           unit_cost_code_snapshot, numerical_unit_cost_snapshot, selling_price_snapshot,
           quantity, total_amount
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          purchase.rows[0].id,
          item.product_id,
          item.product_name_snapshot,
          item.unit_snapshot,
          item.unit_cost_code_snapshot,
          item.numerical_unit_cost_snapshot,
          item.selling_price_snapshot,
          item.quantity,
          item.total_amount,
        ],
      )
    }

    await client.query('COMMIT')
    const saved = {
      id: String(purchase.rows[0].id),
      reference_number: purchase.rows[0].reference_number,
      created_at: purchase.rows[0].created_at,
      total_amount: totalAmount,
    }
    response.status(201).json({ data: purchaseSummaryResponse(saved, request.user!.role === 'admin') })
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
})

router.get('/purchases', async (request, response) => {
  const query = parseInput(recordsQuerySchema, request.query)
  if (query.date_from && query.date_to && query.date_from > query.date_to) {
    throw new ApiError(400, 'INVALID_INPUT', 'Invalid request.')
  }

  const values: unknown[] = []
  const conditions: string[] = []
  if (request.user!.role === 'staff') {
    values.push(request.user!.id)
    conditions.push(`p.staff_id = $${values.length}`)
  } else if (query.staff_id) {
    values.push(query.staff_id)
    conditions.push(`p.staff_id = $${values.length}`)
  }
  if (query.date_from) {
    values.push(query.date_from)
    conditions.push(`p.created_at >= ($${values.length}::date::timestamp AT TIME ZONE 'Asia/Manila')`)
  }
  if (query.date_to) {
    values.push(query.date_to)
    conditions.push(`p.created_at < (($${values.length}::date + 1)::timestamp AT TIME ZONE 'Asia/Manila')`)
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const sortColumns: Record<string, string> = { reference: 'p.reference_number', date: 'p.created_at', staff: 'lower(u.full_name)', items: 'item_count' }
  if (request.user!.role === 'admin') sortColumns.total = 'p.total_amount'
  const orderColumn = sortColumns[query.sort_by ?? ''] ?? 'p.created_at'
  const orderDirection = query.sort_direction === 'asc' ? 'ASC' : 'DESC'
  const count = await pool.query(`SELECT count(*)::int AS total FROM purchases p ${where}`, values)
  const offset = (query.page - 1) * query.page_size
  const pageValues = [...values, query.page_size, offset]
  const canViewCosts = request.user!.role === 'admin'
  const costColumn = canViewCosts ? ', p.total_amount::text AS total_amount' : ''
  const rows = await pool.query(
    `SELECT p.id, p.reference_number, p.created_at, u.full_name AS staff_name,
            (SELECT count(*)::int FROM purchase_items pi WHERE pi.purchase_id = p.id) AS item_count
            ${costColumn}
     FROM purchases p JOIN users u ON u.id = p.staff_id
     ${where}
     ORDER BY ${orderColumn} ${orderDirection}, p.id DESC
     LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues,
  )
  response.json(withPage(
    rows.rows.map((row) => purchaseSummaryResponse(row, request.user!.role === 'admin')),
    query.page,
    query.page_size,
    count.rows[0].total,
  ))
})

router.get('/purchases/export-items', async (request, response) => {
  const query = parseInput(recordsQuerySchema, request.query)
  if (query.date_from && query.date_to && query.date_from > query.date_to) throw new ApiError(400, 'INVALID_INPUT', 'Invalid request.')
  const values: unknown[] = []
  const conditions: string[] = []
  if (request.user!.role === 'staff') {
    values.push(request.user!.id)
    conditions.push(`p.staff_id = $${values.length}`)
  } else if (query.staff_id) {
    values.push(query.staff_id)
    conditions.push(`p.staff_id = $${values.length}`)
  }
  if (query.date_from) {
    values.push(query.date_from)
    conditions.push(`p.created_at >= ($${values.length}::date::timestamp AT TIME ZONE 'Asia/Manila')`)
  }
  if (query.date_to) {
    values.push(query.date_to)
    conditions.push(`p.created_at < (($${values.length}::date + 1)::timestamp AT TIME ZONE 'Asia/Manila')`)
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const count = await pool.query(`SELECT count(*)::int AS total FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id ${where}`, values)
  const pageValues = [...values, query.page_size, (query.page - 1) * query.page_size]
  const canViewCosts = request.user!.role === 'admin'
  const costFields = canViewCosts
    ? ', pi.numerical_unit_cost_snapshot::text AS unit_cost_amount, pi.total_amount::text AS line_total_amount'
    : ''
  const encodedCostField = canViewCosts ? ', pi.unit_cost_code_snapshot AS unit_cost_code' : ''
  const items = await pool.query(
    `SELECT p.reference_number, p.created_at, u.full_name AS staff_name,
            pi.quantity, pi.unit_snapshot AS unit, pi.product_name_snapshot AS product_name,
            pi.selling_price_snapshot::text AS selling_price${encodedCostField}${costFields}
     FROM purchase_items pi
     JOIN purchases p ON p.id = pi.purchase_id
     JOIN users u ON u.id = p.staff_id
     ${where}
     ORDER BY p.created_at DESC, p.id DESC, pi.id
     LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues,
  )
  response.json(withPage(items.rows, query.page, query.page_size, count.rows[0].total))
})

router.patch('/purchases/:id', requireAdmin, async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const input = parseInput(correctionSchema, request.body)
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    const purchase = await client.query(
      'SELECT id, total_amount::text, revision FROM purchases WHERE id = $1 FOR UPDATE', [id],
    )
    if (!purchase.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')
    if (purchase.rows[0].revision !== input.expected_revision) {
      throw new ApiError(409, 'RECEIPT_CHANGED', 'This receipt changed. Reload it before editing.')
    }

    const previous = await client.query(
      `SELECT id, product_id, product_name_snapshot, unit_snapshot, unit_cost_code_snapshot,
              numerical_unit_cost_snapshot::text, selling_price_snapshot::text,
              quantity, total_amount::text
       FROM purchase_items WHERE purchase_id = $1 ORDER BY id`, [id],
    )
    const unchanged = previous.rows.length === input.items.length && previous.rows.every((item, index) =>
      String(item.product_id) === input.items[index].product_id && item.quantity === input.items[index].quantity,
    )
    if (unchanged) throw new ApiError(400, 'NO_CHANGES', 'Change a product or quantity before saving.')

    const previousByProduct = new Map(previous.rows.map((item) => [String(item.product_id), item]))
    const addedIds = input.items.map((item) => item.product_id).filter((productId) => !previousByProduct.has(productId))
    const products = addedIds.length ? await client.query(
      `SELECT p.id, p.product_name, p.unit, cc.code, cc.numerical_value::text AS numerical_value,
              p.selling_price::text AS selling_price
       FROM products p JOIN unit_cost_codes cc ON cc.id = p.unit_cost_code_id
       WHERE p.id = ANY($1::bigint[]) AND p.is_active = true
       FOR UPDATE OF p, cc`, [addedIds],
    ) : { rows: [], rowCount: 0 }
    if (products.rowCount !== addedIds.length) {
      throw new ApiError(409, 'PRODUCT_UNAVAILABLE', 'One or more products are unavailable.')
    }
    const productsById = new Map(products.rows.map((product) => [String(product.id), product]))
    const snapshots = input.items.map((item) => {
      const old = previousByProduct.get(item.product_id)
      if (old) return snapshotPurchaseItem({
        id: item.product_id,
        product_name: old.product_name_snapshot,
        unit: old.unit_snapshot,
        code: old.unit_cost_code_snapshot,
        numerical_value: old.numerical_unit_cost_snapshot,
        selling_price: old.selling_price_snapshot,
      }, item.quantity)
      const product = productsById.get(item.product_id)
      if (!product) throw new ApiError(409, 'PRODUCT_UNAVAILABLE', 'One or more products are unavailable.')
      return snapshotPurchaseItem({ ...product, id: item.product_id }, item.quantity)
    })
    const totalCents = snapshots.reduce((sum, item) => sum + moneyToCents(item.total_amount), 0n)
    if (totalCents > 999_999_999_999n) throw new ApiError(400, 'TOTAL_TOO_LARGE', 'The corrected total is too large.')
    const totalAmount = centsToMoney(totalCents)

    await client.query('DELETE FROM purchase_items WHERE purchase_id = $1', [id])
    for (const item of snapshots) {
      await client.query(
        `INSERT INTO purchase_items (purchase_id, product_id, product_name_snapshot, unit_snapshot,
          unit_cost_code_snapshot, numerical_unit_cost_snapshot, selling_price_snapshot, quantity, total_amount)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, item.product_id, item.product_name_snapshot, item.unit_snapshot, item.unit_cost_code_snapshot,
          item.numerical_unit_cost_snapshot, item.selling_price_snapshot, item.quantity, item.total_amount],
      )
    }
    const updated = await client.query(
      'UPDATE purchases SET total_amount = $1, corrected_at = now(), revision = revision + 1 WHERE id = $2 RETURNING corrected_at, revision',
      [totalAmount, id],
    )
    await client.query(
      `INSERT INTO purchase_corrections (purchase_id, admin_id, reason, other_reason,
        before_items, after_items, before_total, after_total, revision)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9)`,
      [id, request.user!.id, input.reason, input.reason === 'other' ? input.other_reason : null,
        JSON.stringify(previous.rows), JSON.stringify(snapshots), purchase.rows[0].total_amount,
        totalAmount, updated.rows[0].revision],
    )
    await client.query('COMMIT')
    response.json({ data: { id, total_amount: totalAmount, corrected_at: updated.rows[0].corrected_at, revision: updated.rows[0].revision } })
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
})

router.get('/purchases/:id/corrections', requireAdmin, async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const purchase = await pool.query('SELECT 1 FROM purchases WHERE id = $1', [id])
  if (!purchase.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')
  const result = await pool.query(
    `SELECT pc.id, pc.reason, pc.other_reason, pc.before_items, pc.after_items,
            pc.before_total::text, pc.after_total::text, pc.revision, pc.created_at,
            u.full_name AS admin_name
     FROM purchase_corrections pc JOIN users u ON u.id = pc.admin_id
     WHERE pc.purchase_id = $1 ORDER BY pc.revision DESC`, [id],
  )
  response.json({ data: result.rows })
})

router.get('/purchases/:id', async (request, response) => {
  const id = parseInput(idSchema, request.params.id)
  const values: unknown[] = [id]
  const staffFilter = request.user!.role === 'staff' ? ' AND p.staff_id = $2' : ''
  if (request.user!.role === 'staff') values.push(request.user!.id)
  const canViewCosts = request.user!.role === 'admin'
  const costColumn = canViewCosts ? ', p.total_amount::text AS total_amount' : ''
  const purchase = await pool.query(
    `SELECT p.id, p.reference_number, p.created_at, p.corrected_at, p.revision, u.full_name AS staff_name
            ${costColumn}
     FROM purchases p JOIN users u ON u.id = p.staff_id
     WHERE p.id = $1${staffFilter}`,
    values,
  )
  if (!purchase.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found.')

  const itemCostColumns = canViewCosts
    ? ', pi.unit_cost_code_snapshot, pi.numerical_unit_cost_snapshot::text AS numerical_unit_cost_snapshot, pi.total_amount::text AS total_amount'
    : ''
  const items = await pool.query(
    `SELECT pi.id, pi.product_id, pi.product_name_snapshot, pi.unit_snapshot,
            pi.selling_price_snapshot::text AS selling_price_snapshot, pi.quantity${itemCostColumns}
     FROM purchase_items pi WHERE pi.purchase_id = $1 ORDER BY pi.id`,
    [id],
  )

  response.json({
    data: {
      ...purchaseSummaryResponse(purchase.rows[0], canViewCosts),
      items: items.rows.map((item) => purchaseItemResponse(item, canViewCosts)),
    },
  })
})

export default router
