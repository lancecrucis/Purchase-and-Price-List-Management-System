import assert from 'node:assert/strict'
import test from 'node:test'
import { canViewCosts, isAdmin } from '../auth/policy.js'
import { productCostColumn } from '../catalog/visibility.js'
import {
  centsToMoney,
  moneyToCents,
  purchaseItemResponse,
  purchaseSummaryResponse,
  snapshotPurchaseItem,
  type ProductForPurchase,
} from '../purchases/logic.js'

test('purchase totals use integer cents without floating point', () => {
  const unitCost = '1234.56'
  const totalCents = moneyToCents(unitCost) * 3n
  assert.equal(centsToMoney(totalCents), '3703.68')
})

test('saved purchase snapshots retain values after catalog values change', () => {
  const product: ProductForPurchase = {
    id: '12',
    product_name: 'Rice',
    unit: 'Bag',
    code: 'A1',
    numerical_value: '87.50',
    selling_price: '99.00',
  }
  const saved = snapshotPurchaseItem(product, 2)
  product.product_name = 'Rice updated'
  product.code = 'B2'
  product.numerical_value = '91.00'
  product.selling_price = '105.00'

  assert.equal(saved.product_name_snapshot, 'Rice')
  assert.equal(saved.unit_cost_code_snapshot, 'A1')
  assert.equal(saved.numerical_unit_cost_snapshot, '87.50')
  assert.equal(saved.selling_price_snapshot, '99.00')
  assert.equal(saved.total_amount, '175.00')
})

test('staff without cost permission receive no numerical or derived cost amounts', () => {
  const item = {
    id: '1',
    numerical_unit_cost_snapshot: '10.00',
    total_amount: '20.00',
    selling_price_snapshot: '30.00',
    quantity: 2,
  }
  const summary = { id: '1', total_amount: '20.00', item_count: 1 }
  assert.deepEqual(purchaseItemResponse(item, false), {
    id: '1', selling_price_snapshot: '30.00', quantity: 2,
  })
  assert.deepEqual(purchaseSummaryResponse(summary, false), { id: '1', item_count: 1 })
  assert.equal(productCostColumn(false), '')
})

test('authorized cost responses include costs and admins always have access', () => {
  assert.equal(isAdmin('admin'), true)
  assert.equal(isAdmin('staff'), false)
  assert.equal(canViewCosts({ role: 'admin', can_view_costs: false }), true)
  assert.equal(canViewCosts({ role: 'staff', can_view_costs: false }), false)
  assert.equal(canViewCosts({ role: 'staff', can_view_costs: true }), true)
  assert.match(productCostColumn(true), /numerical_value/)
})
