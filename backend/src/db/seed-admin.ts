import 'dotenv/config'
import bcrypt from 'bcrypt'
import { z } from 'zod'
import { pool } from './pool.js'

const seedEnv = z.object({
  ADMIN_USERNAME: z.string().trim().min(1).max(80),
  ADMIN_PASSWORD: z.string().min(6).max(200),
  ADMIN_FULL_NAME: z.string().trim().min(1).max(120),
})

async function seedAdmin() {
  const env = seedEnv.parse(process.env)
  const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12)
  const result = await pool.query(
    `INSERT INTO users (username, password_hash, full_name, role, can_view_costs, must_change_password)
     VALUES ($1, $2, $3, 'admin', true, true)
     ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash,
       full_name = EXCLUDED.full_name, is_active = true, can_view_costs = true, must_change_password = true
     WHERE users.role = 'admin'
     RETURNING id`,
    [env.ADMIN_USERNAME, passwordHash, env.ADMIN_FULL_NAME],
  )

  if (!result.rowCount) throw new Error('The configured username already belongs to a non-admin account.')
  console.log('Admin account created or updated for the configured username.')
}

seedAdmin()
  .catch((error: unknown) => {
    console.error('Admin seed failed')
    console.error(error instanceof Error ? error.message : 'Unknown error')
    process.exitCode = 1
  })
  .finally(() => pool.end())
