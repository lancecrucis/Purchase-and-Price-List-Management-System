import 'dotenv/config'
import { pool } from './pool.js'

async function prepareHandoff() {
  if (process.env.CONFIRM_FRESH_DATABASE !== 'YES') {
    throw new Error('Set CONFIRM_FRESH_DATABASE=YES to confirm the catalog and purchase data should be erased.')
  }

  const database = await pool.query<{ name: string }>('SELECT current_database() AS name')
  console.log(`Target database: ${database.rows[0]?.name ?? '(unknown)'}`)
  if (process.env.EXPECTED_DATABASE_NAME && database.rows[0]?.name !== process.env.EXPECTED_DATABASE_NAME) {
    throw new Error('The connected database name does not match EXPECTED_DATABASE_NAME; no data was changed.')
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('LOCK TABLE purchase_items, purchases, products, unit_cost_codes, categories IN ACCESS EXCLUSIVE MODE')
    const admins = await client.query("SELECT id FROM users WHERE role = 'admin' AND is_active = true ORDER BY id")
    const staff = await client.query("SELECT id FROM users WHERE role = 'staff' AND is_active = true ORDER BY id")
    if (admins.rowCount !== 1) throw new Error(`Expected one active admin account; found ${admins.rowCount}. Set admin credentials and run db:seed first.`)
    if (staff.rowCount) throw new Error(`Found ${staff.rowCount} active staff account(s). Fresh handoff requires removing them first; no catalog or purchase data was changed.`)

    await client.query('DELETE FROM purchase_items')
    await client.query('DELETE FROM purchases')
    await client.query('DELETE FROM products')
    await client.query('DELETE FROM unit_cost_codes')
    await client.query('DELETE FROM categories')
    await client.query("UPDATE users SET can_view_costs = (role = 'admin'), must_change_password = (role = 'admin')")
    await client.query('ALTER SEQUENCE purchase_reference_seq RESTART WITH 1')
    await client.query('COMMIT')
    console.log('Fresh handoff data prepared. Admin account retained; sample catalog and purchase history cleared.')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

prepareHandoff()
  .catch((error: unknown) => {
    console.error('Handoff preparation failed')
    console.error(error instanceof Error ? error.message : 'Unknown error')
    process.exitCode = 1
  })
  .finally(() => pool.end())
