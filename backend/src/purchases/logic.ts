export type ProductForPurchase = {
  id: string
  product_name: string
  unit: string
  code: string
  numerical_value: string
  selling_price: string
}

export type PurchaseItemSnapshot = {
  product_id: string
  product_name_snapshot: string
  unit_snapshot: string
  unit_cost_code_snapshot: string
  numerical_unit_cost_snapshot: string
  selling_price_snapshot: string
  quantity: number
  total_amount: string
}

export function moneyToCents(value: string): bigint {
  const [whole = '0', fraction = ''] = value.split('.')
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
}

export function centsToMoney(value: bigint): string {
  const whole = value / 100n
  const fraction = String(value % 100n).padStart(2, '0')
  return `${whole}.${fraction}`
}

export function snapshotPurchaseItem(product: ProductForPurchase, quantity: number): PurchaseItemSnapshot {
  const totalCents = moneyToCents(product.numerical_value) * BigInt(quantity)
  return {
    product_id: product.id,
    product_name_snapshot: product.product_name,
    unit_snapshot: product.unit,
    unit_cost_code_snapshot: product.code,
    numerical_unit_cost_snapshot: product.numerical_value,
    selling_price_snapshot: product.selling_price,
    quantity,
    total_amount: centsToMoney(totalCents),
  }
}

export function purchaseItemResponse<T extends Record<string, unknown>>(row: T, canViewCosts: boolean) {
  if (canViewCosts) return row
  return Object.fromEntries(Object.entries(row).filter(([key]) =>
    key !== 'unit_cost_code_snapshot' && key !== 'unit_cost_code' &&
    key !== 'numerical_unit_cost_snapshot' && key !== 'unit_cost_amount' &&
    key !== 'line_total_amount' && key !== 'total_amount'))
}

export function purchaseSummaryResponse<T extends Record<string, unknown>>(row: T, canViewCosts: boolean) {
  if (canViewCosts) return row
  return Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'total_amount'))
}
