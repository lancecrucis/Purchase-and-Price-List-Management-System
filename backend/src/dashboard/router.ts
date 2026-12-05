import { Router } from 'express'
import { ApiError } from '../api/errors.js'
import { pool } from '../db/pool.js'
import { purchaseSummaryResponse } from '../purchases/logic.js'

const router = Router()
const spendPeriods = {
  day: { unit: 'hour', count: 24, labelFormat: 'HH24:00', start: "date_trunc('day', now() AT TIME ZONE 'Asia/Manila')", step: '1 hour' },
  month: { unit: 'day', count: 30, labelFormat: 'Mon DD', start: "date_trunc('day', now() AT TIME ZONE 'Asia/Manila') - interval '29 days'", step: '1 day' },
  six_months: { unit: 'month', count: 6, labelFormat: 'Mon YY', start: "date_trunc('month', now() AT TIME ZONE 'Asia/Manila') - interval '5 months'", step: '1 month' },
  twelve_months: { unit: 'month', count: 12, labelFormat: 'Mon YY', start: "date_trunc('month', now() AT TIME ZONE 'Asia/Manila') - interval '11 months'", step: '1 month' },
} as const

router.get('/dashboard/spending', async (request, response) => {
  const period = request.query.period
  if (typeof period !== 'string' || !Object.hasOwn(spendPeriods, period)) throw new ApiError(400, 'INVALID_INPUT', 'Choose a valid spending period.')
  if (!request.user!.can_view_costs) throw new ApiError(403, 'FORBIDDEN', 'Forbidden.')
  const config = spendPeriods[period as keyof typeof spendPeriods]
  const staffFilter = request.user!.role === 'staff' ? 'AND staff_id = $1' : ''
  const values = request.user!.role === 'staff' ? [request.user!.id] : []
  const rows = await pool.query(
    `WITH buckets AS (
       SELECT generate_series(${config.start}, ${config.start} + interval '${config.step}' * ${config.count - 1}, interval '${config.step}') AS bucket
     )
     SELECT to_char(b.bucket, '${config.labelFormat}') AS label,
            COALESCE(SUM(p.total_amount), 0)::text AS total_amount,
            count(p.id)::int AS purchase_count
     FROM buckets b
     LEFT JOIN purchases p ON date_trunc('${config.unit}', p.created_at AT TIME ZONE 'Asia/Manila') = b.bucket ${staffFilter}
     GROUP BY b.bucket ORDER BY b.bucket`, values)
  response.json({ data: rows.rows })
})

const topProductRanges = {
  day: {
    start: "date_trunc('day', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila'",
    end: "(date_trunc('day', now() AT TIME ZONE 'Asia/Manila') + interval '1 day') AT TIME ZONE 'Asia/Manila'",
  },
  month: {
    start: "date_trunc('month', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila'",
    end: "(date_trunc('month', now() AT TIME ZONE 'Asia/Manila') + interval '1 month') AT TIME ZONE 'Asia/Manila'",
  },
  six_months: {
    start: "(date_trunc('month', now() AT TIME ZONE 'Asia/Manila') - interval '5 months') AT TIME ZONE 'Asia/Manila'",
    end: "(date_trunc('month', now() AT TIME ZONE 'Asia/Manila') + interval '1 month') AT TIME ZONE 'Asia/Manila'",
  },
  year: {
    start: "date_trunc('year', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila'",
    end: "(date_trunc('year', now() AT TIME ZONE 'Asia/Manila') + interval '1 year') AT TIME ZONE 'Asia/Manila'",
  },
} as const

router.get('/dashboard/top-products', async (request, response) => {
  const period = request.query.period
  if (typeof period !== 'string' || !Object.hasOwn(topProductRanges, period)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Choose a valid product period.')
  }
  const range = topProductRanges[period as keyof typeof topProductRanges]
  const staffJoin = request.user!.role === 'staff' ? 'AND p.staff_id = $1' : ''
  const values = request.user!.role === 'staff' ? [request.user!.id] : []
  const products = await pool.query(
    `SELECT pi.product_id::text AS product_id,
            (array_agg(pi.product_name_snapshot ORDER BY p.created_at DESC))[1] AS product_name,
            (array_agg(pi.unit_cost_code_snapshot ORDER BY p.created_at DESC))[1] AS product_code,
            SUM(pi.quantity)::int AS quantity_purchased
     FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id
     WHERE p.created_at >= ${range.start} AND p.created_at < ${range.end}
       ${staffJoin}
     GROUP BY pi.product_id
     ORDER BY quantity_purchased DESC, lower((array_agg(pi.product_name_snapshot ORDER BY p.created_at DESC))[1])
     LIMIT 10`,
    values,
  )
  response.json({ data: products.rows })
})

router.get('/dashboard', async (request, response) => {
  const productCount = await pool.query('SELECT count(*)::int AS total FROM products WHERE is_active = true')
  const scope = request.user!.role === 'staff' ? 'WHERE staff_id = $1' : ''
  const values = request.user!.role === 'staff' ? [request.user!.id] : []
  const purchaseCount = await pool.query(`SELECT count(*)::int AS total FROM purchases ${scope}`, values)
  const staffJoin = request.user!.role === 'staff' ? 'AND p.staff_id = $1' : ''
  const costColumn = request.user!.can_view_costs ? ', p.total_amount::text AS total_amount' : ''
  const spendTotals = request.user!.can_view_costs ? `,
    (SELECT COALESCE(SUM(p.total_amount), 0)::text FROM purchases p WHERE true ${staffJoin}) AS all_time_spend,
    (SELECT COALESCE(SUM(p.total_amount), 0)::text FROM purchases p WHERE p.created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila') ${staffJoin}) AS today_spend` : ''
  const spendSummary = await pool.query(
    `SELECT (SELECT count(*)::int FROM purchases p WHERE p.created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila') ${staffJoin}) AS today_purchase_count${spendTotals}`,
    values,
  )
  const monthlySpend = request.user!.can_view_costs ? ', COALESCE(SUM(p.total_amount), 0)::text AS total_amount' : ''
  const monthly = await pool.query(
    `SELECT to_char(months.month_start, 'YYYY-MM') AS month,
            COALESCE(activity.purchase_count, 0)::int AS purchase_count
            ${request.user!.can_view_costs ? ', COALESCE(activity.total_amount, \'0\') AS total_amount' : ''}
     FROM generate_series(
       date_trunc('month', now() AT TIME ZONE 'Asia/Manila') - interval '11 months',
       date_trunc('month', now() AT TIME ZONE 'Asia/Manila'), interval '1 month'
     ) AS months(month_start)
     LEFT JOIN (
       SELECT date_trunc('month', p.created_at AT TIME ZONE 'Asia/Manila') AS month_start,
              count(*)::int AS purchase_count${monthlySpend}
       FROM purchases p
       WHERE p.created_at >= ((date_trunc('month', now() AT TIME ZONE 'Asia/Manila') - interval '11 months') AT TIME ZONE 'Asia/Manila')
         AND p.created_at < ((date_trunc('month', now() AT TIME ZONE 'Asia/Manila') + interval '1 month') AT TIME ZONE 'Asia/Manila')
         ${staffJoin}
       GROUP BY date_trunc('month', p.created_at AT TIME ZONE 'Asia/Manila')
     ) AS activity ON activity.month_start = months.month_start
     ORDER BY months.month_start`,
    values,
  )
  const topProducts = await pool.query(
    `SELECT pi.product_id::text AS product_id,
            (array_agg(pi.product_name_snapshot ORDER BY p.created_at DESC))[1] AS product_name,
            (array_agg(pi.unit_cost_code_snapshot ORDER BY p.created_at DESC))[1] AS product_code,
            SUM(pi.quantity)::int AS quantity_purchased
     FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id
     WHERE p.created_at >= (date_trunc('year', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila')
       AND p.created_at < ((date_trunc('year', now() AT TIME ZONE 'Asia/Manila') + interval '1 year') AT TIME ZONE 'Asia/Manila')
       ${staffJoin}
     GROUP BY pi.product_id
     ORDER BY quantity_purchased DESC, lower((array_agg(pi.product_name_snapshot ORDER BY p.created_at DESC))[1])
     LIMIT 10`,
    values,
  )
  const recent = await pool.query(
    `SELECT p.id, p.reference_number, p.created_at, u.full_name AS staff_name,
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
    today_purchase_count: spendSummary.rows[0].today_purchase_count,
    ...(request.user!.can_view_costs ? {
      all_time_spend: spendSummary.rows[0].all_time_spend,
      today_spend: spendSummary.rows[0].today_spend,
    } : {}),
    monthly_activity: monthly.rows,
    top_products: topProducts.rows,
    recent_purchases: recent.rows.map((row) => purchaseSummaryResponse(row, request.user!.can_view_costs)),
  })
})

export default router
