export type Role = 'admin' | 'staff'

export type User = {
  id: string
  username: string
  full_name: string
  role: Role
  can_view_costs: boolean
  must_change_password: boolean
}

export type PageResult<T> = {
  data: T[]
  page: number
  page_size: number
  total: number
}

export type Category = { id: string; name: string; created_at?: string }
export type CostCode = { id: string; code: string; numerical_value: string }

export type Product = {
  id: string
  product_name: string
  category_id: string
  category_name: string
  unit: string
  unit_cost_code_id: string
  unit_cost_code?: string
  selling_price: string
  numerical_value?: string
}

export type PurchaseSummary = {
  id: string
  reference_number: string
  created_at: string
  staff_name?: string
  item_count: number
  total_amount?: string
}

export type PurchaseItem = {
  id: string
  product_id: string
  product_name_snapshot: string
  unit_snapshot: string
  unit_cost_code_snapshot?: string
  numerical_unit_cost_snapshot?: string
  selling_price_snapshot: string
  quantity: number
  total_amount?: string
}

export type PurchaseDetail = PurchaseSummary & {
  items: PurchaseItem[]
  corrected_at: string | null
  revision: number
}

export type PurchaseCorrection = {
  id: string
  reason: 'wrong_product' | 'wrong_quantity' | 'item_added_or_removed' | 'other'
  other_reason: string | null
  before_items: PurchaseItem[]
  after_items: PurchaseItem[]
  before_total: string
  after_total: string
  revision: number
  created_at: string
  admin_name: string
}

export type StaffUser = User & {
  email: string | null
  phone_number: string | null
  is_active: boolean
  created_at: string
}

export type DashboardData = {
  total_products: number
  total_purchase_records: number
  today_purchase_count: number
  all_time_spend?: string
  today_spend?: string
  top_products: Array<{
    product_id: string
    product_name: string
    product_code?: string
    quantity_purchased: number
  }>
  recent_purchases: PurchaseSummary[]
  monthly_activity: Array<{
    month: string
    purchase_count: number
    total_amount?: string
  }>
}
