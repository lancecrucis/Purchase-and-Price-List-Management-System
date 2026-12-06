import 'dotenv/config'
import bcrypt from 'bcrypt'
import { z } from 'zod'
import { pool } from './pool.js'

const resetEnv = z.object({
  ADMIN_USERNAME: z.string().trim().min(1).max(80),
  ADMIN_PASSWORD: z.string().min(6).max(200),
})

async function resetAdminPassword() {
  const env = resetEnv.parse(process.env)
  const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12)
  const result = await pool.query(
    `UPDATE users SET password_hash = $1, must_change_password = true
     WHERE username = $2 AND role = 'admin' AND is_active = true`,
    [passwordHash, env.ADMIN_USERNAME],
  )

  if (result.rowCount !== 1) {
    throw new Error('No active admin account matches ADMIN_USERNAME.')
  }

  console.log('Configured admin password reset.')
}

resetAdminPassword()
  .catch((error: unknown) => {
    console.error('Admin password reset failed')
    console.error(error instanceof Error ? error.message : 'Unknown error')
    process.exitCode = 1
  })
  .finally(() => pool.end())
