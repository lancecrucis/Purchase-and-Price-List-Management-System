import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { pool } from './pool.js'

const migrations = ['001_initial', '002_staff_details', '003_remove_code_name', '004_encode_existing_costs', '005_cost_digit_mapping', '006_admin_first_login_password', '007_purchase_corrections'] as const

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `)

  for (const version of migrations) {
    const applied = await pool.query('SELECT 1 FROM schema_migrations WHERE version = $1', [version])
    if (applied.rowCount) {
      console.log(`Migration ${version} already applied`)
      continue
    }

    const migration = await readFile(new URL('../../../database/migrations/' + version + '.sql', import.meta.url), 'utf8')
    const client = await pool.connect()

    try {
      await client.query('BEGIN')
      await client.query(migration)
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version])
      await client.query('COMMIT')
      console.log(`Migration ${version} applied`)
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }
  await pool.query("UPDATE users SET can_view_costs = (role = 'admin')")
}

migrate()
  .catch((error: unknown) => {
    console.error('Database migration failed')
    console.error(error instanceof Error ? error.message : 'Unknown error')
    process.exitCode = 1
  })
  .finally(() => pool.end())
