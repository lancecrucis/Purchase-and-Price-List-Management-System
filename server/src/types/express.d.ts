import type { SessionUser } from '../auth/session-user.js'

declare module 'express-session' {
  interface SessionData {
    user?: SessionUser
  }
}

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser
    }
  }
}

export {}
