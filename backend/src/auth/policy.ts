import type { Role, SessionUser } from './session-user.js'

export function isAdmin(role: Role | undefined) {
  return role === 'admin'
}

export function canViewCosts(user: Pick<SessionUser, 'role' | 'can_view_costs'>) {
  return user.role === 'admin' || user.can_view_costs
}
