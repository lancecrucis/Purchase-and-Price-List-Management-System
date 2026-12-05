import 'dotenv/config'
import type { PoolClient } from 'pg'
import { pool } from './pool.js'
import { encodeCostAmount } from '../catalog/cost-code.js'

const categoryName = 'Grocery Items'
const productsToSeed = [
  { name: 'Jasmine Rice 5 kg', unit: 'bag', code: 'RICE-5KG', cost: '285.00', price: '349.00' },
  { name: 'Canned Tuna in Oil 155 g', unit: 'can', code: 'TUNA-155G', cost: '48.00', price: '65.00' },
  { name: 'Instant Noodles Chicken 60 g', unit: 'pack', code: 'NOOD-CHKN', cost: '12.50', price: '18.00' },
  { name: 'Granulated Sugar 1 kg', unit: 'bag', code: 'SUGAR-1KG', cost: '62.00', price: '79.00' },
  { name: 'All-Purpose Flour 1 kg', unit: 'bag', code: 'FLOUR-1KG', cost: '58.00', price: '75.00' },
  { name: 'Peanut Butter Creamy 340 g', unit: 'jar', code: 'PBT-340G', cost: '118.00', price: '155.00' },
  { name: 'Bottled Water 500 ml', unit: 'bottle', code: 'WATER-500', cost: '9.00', price: '15.00' },
  { name: 'Potato Chips Original 100 g', unit: 'pack', code: 'CHIPS-100G', cost: '42.00', price: '59.00' },
] as const

const monthlyPurchases = [
  [{ product: 0, quantity: 8 }, { product: 3, quantity: 5 }],
  [{ product: 1, quantity: 10 }, { product: 6, quantity: 3 }],
  [{ product: 4, quantity: 12 }, { product: 2, quantity: 4 }],
  [{ product: 7, quantity: 10 }, { product: 5, quantity: 8 }],
  [{ product: 2, quantity: 6 }, { product: 0, quantity: 10 }],
  [{ product: 6, quantity: 12 }, { product: 3, quantity: 8 }],
  [{ product: 5, quantity: 6 }, { product: 1, quantity: 6 }],
  [{ product: 7, quantity: 5 }, { product: 4, quantity: 12 }],
  [{ product: 0, quantity: 14 }, { product: 2, quantity: 3 }],
  [{ product: 3, quantity: 10 }, { product: 7, quantity: 10 }],
  [{ product: 5, quantity: 7 }, { product: 6, quantity: 8 }],
  [{ product: 4, quantity: 15 }, { product: 1, quantity: 6 }],
] as const

async function resetCatalogAndPurchases(client: PoolClient) {
  await client.query('DELETE FROM purchase_items')
  await client.query('DELETE FROM purchases')
  await client.query('DELETE FROM products')
  await client.query('DELETE FROM unit_cost_codes')
  await client.query('DELETE FROM categories')
}

async function seedRealisticData() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    if (process.argv.includes('--reset')) await resetCatalogAndPurchases(client)

    const admin = await client.query(
      `SELECT id FROM users WHERE role = 'admin' AND is_active = true ORDER BY id LIMIT 1`,
    )
    if (!admin.rowCount) throw new Error('Create an active admin account before loading the grocery catalog.')

    let category = await client.query('SELECT id FROM categories WHERE lower(name) = lower($1)', [categoryName])
    if (!category.rowCount) {
      category = await client.query('INSERT INTO categories (name) VALUES ($1) RETURNING id', [categoryName])
    }

    const products: Array<{ id: string; name: string; unit: string; code: string; cost: string; price: string }> = []
    for (const item of productsToSeed) {
      const encodedCode = encodeCostAmount(item.cost)
      let costCode = await client.query('SELECT id FROM unit_cost_codes WHERE code = $1', [encodedCode])
      if (!costCode.rowCount) {
        costCode = await client.query(
          'INSERT INTO unit_cost_codes (code, numerical_value) VALUES ($1, $2) RETURNING id',
          [encodedCode, item.cost],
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
        const reference = `PO-${date.rows[0].month_key}-${String(index + 1).padStart(2, '0')}`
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
    console.log(`Realistic grocery catalog is ready. Added ${createdCount} purchase records.`)
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

seedRealisticData()
  .catch((error: unknown) => {
    console.error('Grocery catalog setup failed')
    console.error(error instanceof Error ? error.message : 'Unknown error')
    process.exitCode = 1
  })
  .finally(() => pool.end())
