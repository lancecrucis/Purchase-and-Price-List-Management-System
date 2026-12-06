import type { Express, Request, Response } from 'express'

async function load(): Promise<Express> {
  const { app } = await import('./app.js')
  return app
}

const fallback = (_request: Request, response: Response) => {
  response.status(500).json({
    error: {
      code: 'BOOT_FAIL',
      message: 'Backend failed to load.',
    },
  })
}

const app = await load().catch((error: unknown) => {
  const message = error instanceof Error
    ? `${error.name}: ${error.message}\n${error.stack ?? ''}`
    : String(error)
  console.error('BACKEND_BOOT_FAILED', message)
  const failed: Express = ((_request: Request, response: Response) => {
    response.status(500).json({
      error: {
        code: 'BOOT_FAIL',
        message,
      },
    })
  }) as unknown as Express
  return failed
})

export default app ?? fallback
