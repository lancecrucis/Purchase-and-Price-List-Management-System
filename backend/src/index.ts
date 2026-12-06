import express from 'express'
import type { Express, Request, Response } from 'express'

type AppModule = { app: Express }

let cached: Promise<Express> | null = null

function loadApp(): Promise<Express> {
  if (!cached) {
    cached = import('./app.js')
      .then((module: AppModule) => module.app)
      .catch((error: unknown) => {
        cached = null
        throw error
      })
  }
  return cached
}

function message(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return String(error)
}

const boot = express()

boot.use((request: Request, response: Response) => {
  void loadApp().then(
    (app) => app(request, response),
    (error: unknown) => {
      const text = message(error)
      console.error('BACKEND_BOOT_FAILED', text)
      response.status(500).json({
        error: { code: 'BOOT_FAIL', message: text },
      })
    },
  )
})

export default boot
