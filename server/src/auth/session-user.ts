export type Role = 'admin' | 'staff'

export type SessionUser = {
  id: string
  username: string
  code_name: string
  role: Role
  can_view_costs: boolean
}
