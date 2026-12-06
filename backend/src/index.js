export default function probe(request, response) {
  response.statusCode = 200
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify({
    ok: true,
    hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
    databaseHost: (process.env.DATABASE_URL || '').split('@')[1] || null,
    sessionSecretLength: (process.env.SESSION_SECRET || '').length,
    nodeEnv: process.env.NODE_ENV || null,
    webOrigin: process.env.WEB_ORIGIN || null,
    vercel: process.env.VERCEL || null,
    adminUsername: process.env.ADMIN_USERNAME || null,
  }))
}
