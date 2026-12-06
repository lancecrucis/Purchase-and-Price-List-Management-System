import type { Request, Response } from 'express'

export default function probe(request: Request, response: Response): void {
  void request
  const secret = process.env.SESSION_SECRET
  response.status(200).json({
    ok: true,
    env: {
      hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
      databaseHost: (process.env.DATABASE_URL ?? '').split('@')[1]?.split('/')[0] ?? null,
      hasSessionSecret: Boolean(secret),
      sessionSecretLength: secret?.length ?? 0,
      nodeEnv: process.env.NODE_ENV ?? null,
      webOrigin: process.env.WEB_ORIGIN ?? null,
      vercel: process.env.VERCEL ?? null,
      adminUsername: process.env.ADMIN_USERNAME ?? null,
    },
  })
}
