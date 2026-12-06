export type Role = 'admin' | 'staff'

export type SessionUser = {
  id: string
  username: string
  full_name: string
  role: Role
  can_view_costs: boolean
  must_change_password: boolean
}
