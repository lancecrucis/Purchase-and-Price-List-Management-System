import { Router } from 'express'
import { pool } from '../db/pool.js'
import { purchaseSummaryResponse } from '../purchases/logic.js'

const router = Router()

router.get('/dashboard', async (request, response) => {
  const productCount = await pool.query('SELECT count(*)::int AS total FROM products WHERE is_active = true')
  const scope = request.user!.role === 'staff' ? 'WHERE staff_id = $1' : ''
  const values = request.user!.role === 'staff' ? [request.user!.id] : []
  const purchaseCount = await pool.query(`SELECT count(*)::int AS total FROM purchases ${scope}`, values)
  const staffJoin = request.user!.role === 'staff' ? 'AND p.staff_id = $1' : ''
  const costColumn = request.user!.can_view_costs ? ', p.total_amount::text AS total_amount' : ''
  const recent = await pool.query(
    `SELECT p.id, p.reference_number, p.created_at, u.code_name AS staff_code_name,
            (SELECT count(*)::int FROM purchase_items pi WHERE pi.purchase_id = p.id) AS item_count
            ${costColumn}
     FROM purchases p JOIN users u ON u.id = p.staff_id
     WHERE true ${staffJoin}
     ORDER BY p.created_at DESC, p.id DESC LIMIT 5`,
    values,
  )

  response.json({
    total_products: productCount.rows[0].total,
    total_purchase_records: purchaseCount.rows[0].total,
    recent_purchases: recent.rows.map((row) => purchaseSummaryResponse(row, request.user!.can_view_costs)),
  })
})

export default router
