import type { Role, SessionUser } from './session-user.js'

export function isAdmin(role: Role | undefined) {
  return role === 'admin'
}

export function canViewCosts(user: Pick<SessionUser, 'role'>) {
  return user.role === 'admin'
}
