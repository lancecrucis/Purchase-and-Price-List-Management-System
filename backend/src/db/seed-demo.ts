import 'dotenv/config'
import type { PoolClient } from 'pg'
import { pool } from './pool.js'

const demoCategoryName = '[DEMO] Organic groceries'
const demoProducts = [
  { name: 'DEMO — Organic Rolled Oats', unit: 'pack', code: 'DEMO-OATS', cost: '185.00', price: '260.00' },
  { name: 'DEMO — Coconut Milk', unit: 'can', code: 'DEMO-COCO', cost: '78.50', price: '110.00' },
  { name: 'DEMO — Dried Mangoes', unit: 'pack', code: 'DEMO-MANGO', cost: '240.00', price: '330.00' },
  { name: 'DEMO — Brown Rice', unit: 'bag', code: 'DEMO-RICE', cost: '95.00', price: '140.00' },
] as const

const monthlyPurchases = [
  [{ product: 0, quantity: 8 }, { product: 3, quantity: 5 }],
  [{ product: 1, quantity: 10 }, { product: 2, quantity: 3 }],
  [{ product: 0, quantity: 12 }, { product: 2, quantity: 4 }],
  [{ product: 3, quantity: 10 }, { product: 1, quantity: 8 }],
  [{ product: 2, quantity: 6 }, { product: 0, quantity: 10 }],
  [{ product: 1, quantity: 12 }, { product: 3, quantity: 8 }],
  [{ product: 0, quantity: 6 }, { product: 1, quantity: 6 }],
  [{ product: 2, quantity: 5 }, { product: 3, quantity: 12 }],
  [{ product: 0, quantity: 14 }, { product: 2, quantity: 3 }],
  [{ product: 1, quantity: 10 }, { product: 3, quantity: 10 }],
  [{ product: 2, quantity: 7 }, { product: 0, quantity: 8 }],
  [{ product: 3, quantity: 15 }, { product: 1, quantity: 6 }],
] as const

async function removeDemoData(client: PoolClient) {
  await client.query(`DELETE FROM purchases WHERE reference_number LIKE 'DEMO-WALKTHROUGH-%'`)
  await client.query(`DELETE FROM products WHERE product_name LIKE 'DEMO — %'`)
  await client.query(`DELETE FROM unit_cost_codes WHERE code LIKE 'DEMO-%'`)
  await client.query('DELETE FROM categories WHERE name = $1', [demoCategoryName])
}

async function seedDemo() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    if (process.argv.includes('--remove')) {
      await removeDemoData(client)
      await client.query('COMMIT')
      console.log('Removed demo purchases, products, cost codes, and category.')
      return
    }

    const admin = await client.query(
      `SELECT id FROM users WHERE role = 'admin' AND is_active = true ORDER BY id LIMIT 1`,
    )
    if (!admin.rowCount) throw new Error('Create an active admin account before seeding demo data.')

    let category = await client.query('SELECT id FROM categories WHERE lower(name) = lower($1)', [demoCategoryName])
    if (!category.rowCount) {
      category = await client.query('INSERT INTO categories (name) VALUES ($1) RETURNING id', [demoCategoryName])
    }

    const products: Array<{ id: string; name: string; unit: string; code: string; cost: string; price: string }> = []
    for (const item of demoProducts) {
      let costCode = await client.query('SELECT id FROM unit_cost_codes WHERE code = $1', [item.code])
      if (!costCode.rowCount) {
        costCode = await client.query(
          'INSERT INTO unit_cost_codes (code, numerical_value) VALUES ($1, $2) RETURNING id',
          [item.code, item.cost],
        )
      }

      let product = await client.query(
        `SELECT id FROM products WHERE category_id = $1 AND lower(product_name) = lower($2) AND is_active = true`,
        [category.rows[0].id, item.name],
      )
      if (!product.rowCount) {
        product = await client.query(
          `INSERT INTO products (product_name, category_id, unit, unit_cost_code_id, selling_price)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [item.name, category.rows[0].id, item.unit, costCode.rows[0].id, item.price],
        )
      }
      products.push({ id: String(product.rows[0].id), ...item })
    }

    let createdCount = 0
    for (let monthOffset = -5; monthOffset <= 0; monthOffset += 1) {
      const withinMonth = monthlyPurchases.slice((monthOffset + 5) * 2, (monthOffset + 6) * 2)
      for (let index = 0; index < withinMonth.length; index += 1) {
        const items = withinMonth[index]
        const date = await client.query(
          `SELECT to_char(month_start, 'YYYYMM') AS month_key,
                  ((month_start + interval '2 days' + interval '12 hours') AT TIME ZONE 'Asia/Manila') AS created_at
           FROM (SELECT date_trunc('month', CURRENT_DATE) + ($1::int * interval '1 month') AS month_start) AS month_date`,
          [monthOffset],
        )
        const reference = `DEMO-WALKTHROUGH-${date.rows[0].month_key}-${String(index + 1).padStart(2, '0')}`
        const exists = await client.query('SELECT 1 FROM purchases WHERE reference_number = $1', [reference])
        if (exists.rowCount) continue

        const snapshotItems = items.map(({ product: productIndex, quantity }) => {
          const product = products[productIndex]
          const total = (Number(product.cost) * quantity).toFixed(2)
          return { product, quantity, total }
        })
        const totalAmount = snapshotItems.reduce((sum, item) => sum + Number(item.total), 0).toFixed(2)
        const purchase = await client.query(
          `INSERT INTO purchases (reference_number, staff_id, total_amount, created_at)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [reference, admin.rows[0].id, totalAmount, date.rows[0].created_at],
        )
        for (const { product, quantity, total } of snapshotItems) {
          await client.query(
            `INSERT INTO purchase_items (
               purchase_id, product_id, product_name_snapshot, unit_snapshot,
               unit_cost_code_snapshot, numerical_unit_cost_snapshot, selling_price_snapshot,
               quantity, total_amount
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [purchase.rows[0].id, product.id, product.name, product.unit, product.code, product.cost, product.price, quantity, total],
          )
        }
        createdCount += 1
      }
    }

    await client.query('COMMIT')
    console.log(`Demo catalog is ready. Added ${createdCount} purchase records; rerunning is safe.`)
    console.log('To remove demo-only records later, run: npm run db:remove-demo')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

seedDemo()
  .catch((error: unknown) => {
    console.error('Demo data seed failed')
    console.error(error instanceof Error ? error.message : 'Unknown error')
    process.exitCode = 1
  })
  .finally(() => pool.end())
