import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { pool } from './pool.js'

const version = '001_initial'

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `)

  const applied = await pool.query('SELECT 1 FROM schema_migrations WHERE version = $1', [version])
  if (applied.rowCount) {
    console.log(`Migration ${version} already applied`)
    return
  }

  const migration = await readFile(new URL('../../../database/migrations/001_initial.sql', import.meta.url), 'utf8')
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

migrate()
  .catch((error: unknown) => {
    console.error('Database migration failed')
    console.error(error instanceof Error ? error.message : 'Unknown error')
    process.exitCode = 1
  })
  .finally(() => pool.end())
