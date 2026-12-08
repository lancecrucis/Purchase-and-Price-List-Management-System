import assert from 'node:assert/strict'
import bcrypt from 'bcrypt'
import test from 'node:test'
import type { Server } from 'node:http'

const databaseUrl = process.env.TEST_DATABASE_URL

test('admin and staff purchase workflow enforces access and preserves snapshots', {
  skip: !databaseUrl,
}, async () => {
  process.env.DATABASE_URL = databaseUrl
  process.env.SESSION_SECRET = process.env.TEST_SESSION_SECRET ?? 'test-session-secret-for-integration-only'
  process.env.NODE_ENV = 'test'

  const [{ app }, { pool }] = await Promise.all([
    import('../app.js'),
    import('../db/pool.js'),
  ])

  const server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, () => resolve(instance))
  })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const baseUrl = `http://127.0.0.1:${address.port}`
  const unique = `workflow-${Date.now()}`
  const password = 'WorkflowTestPass123!'
  const passwordHash = await bcrypt.hash(password, 4)

  await pool.query(
    `INSERT INTO users (username, password_hash, full_name, role, can_view_costs)
     VALUES ($1, $2, $3, 'admin', true) RETURNING id`,
    [`${unique}-admin`, passwordHash, `${unique} owner`],
  )

  async function request(path: string, options: RequestInit = {}, cookie?: string) {
    const headers = new Headers(options.headers)
    if (cookie) headers.set('Cookie', cookie)
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    const response = await fetch(`${baseUrl}/api${path}`, { ...options, headers })
    const payload = response.status === 204 ? null : await response.json() as Record<string, unknown>
    return { response, payload }
  }

  async function login(username: string) {
    const { response } = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    })
    assert.equal(response.status, 200)
    const setCookie = response.headers.getSetCookie()[0]
    assert.ok(setCookie)
    return setCookie.split(';', 1)[0]
  }

  try {
    const adminCookie = await login(`${unique}-admin`)

    const categoryResponse = await request('/categories', {
      method: 'POST', body: JSON.stringify({ name: `${unique} category` }),
    }, adminCookie)
    assert.equal(categoryResponse.response.status, 201)
    const categoryId = (categoryResponse.payload?.data as { id: string }).id

    const codeResponse = await request('/cost-codes', {
      method: 'POST', body: JSON.stringify({ code: `${unique}-code`, numerical_value: '10.25' }),
    }, adminCookie)
    assert.equal(codeResponse.response.status, 201)
    const costCodeId = (codeResponse.payload?.data as { id: string }).id

    const productResponse = await request('/products', {
      method: 'POST',
      body: JSON.stringify({
        product_name: `${unique} product`,
        category_id: categoryId,
        unit: 'Box',
        numerical_value: '10.25',
        selling_price: '16.00',
      }),
    }, adminCookie)
    assert.equal(productResponse.response.status, 201)
    const productId = (productResponse.payload?.data as { id: string }).id
    const dashboardBefore = await request('/dashboard', {}, adminCookie)
    const purchaseCountBefore = (dashboardBefore.payload as { total_purchase_records: number }).total_purchase_records

    const adminPurchase = await request('/purchases', {
      method: 'POST', body: JSON.stringify({ items: [{ product_id: productId, quantity: 3 }] }),
    }, adminCookie)
    assert.equal(adminPurchase.response.status, 201)
    const adminPurchaseData = adminPurchase.payload?.data as { id: string; reference_number: string; total_amount: string }
    assert.match(adminPurchaseData.reference_number, /^PO-\d{8}-\d{4,}$/)
    assert.equal(adminPurchaseData.total_amount, '30.75')

    const updatedCode = await request(`/cost-codes/${costCodeId}`, {
      method: 'PUT', body: JSON.stringify({ code: `${unique}-code`, numerical_value: '20.50' }),
    }, adminCookie)
    assert.equal(updatedCode.response.status, 200)
    const updatedProduct = await request(`/products/${productId}`, {
      method: 'PUT',
      body: JSON.stringify({
        product_name: `${unique} product updated`,
        category_id: categoryId,
        unit: 'Each',
        numerical_value: '20.50',
        selling_price: '22.00',
      }),
    }, adminCookie)
    assert.equal(updatedProduct.response.status, 200)

    const adminDetails = await request(`/purchases/${adminPurchaseData.id}`, {}, adminCookie)
    const detailData = adminDetails.payload?.data as {
      total_amount: string
      items: Array<{ product_name_snapshot: string; unit_snapshot: string; selling_price_snapshot: string; numerical_unit_cost_snapshot: string; total_amount: string }>
    }
    assert.equal(detailData.total_amount, '30.75')
    assert.equal(detailData.items[0].product_name_snapshot, `${unique} product`)
    assert.equal(detailData.items[0].unit_snapshot, 'Box')
    assert.equal(detailData.items[0].selling_price_snapshot, '16.00')
    assert.equal(detailData.items[0].numerical_unit_cost_snapshot, '10.25')
    assert.equal(detailData.items[0].total_amount, '30.75')

    const adminDashboard = await request('/dashboard', {}, adminCookie)
    assert.equal(adminDashboard.response.status, 200)
    const adminDashboardData = adminDashboard.payload as {
      total_purchase_records: number
      monthly_activity: Array<{ month: string; purchase_count: number; total_amount?: string }>
    }
    assert.equal(adminDashboardData.total_purchase_records, purchaseCountBefore + 1)
    assert.equal(adminDashboardData.monthly_activity.length, 12)
    assert.match(adminDashboardData.monthly_activity[11].month, /^\d{4}-\d{2}$/)
    assert.equal(adminDashboardData.monthly_activity[11].purchase_count, 1)
    assert.equal(adminDashboardData.monthly_activity[11].total_amount, '30.75')

    const staffCreate = await request('/users', {
      method: 'POST',
      body: JSON.stringify({
        username: `${unique}-staff`,
        full_name: `${unique} staff member`,
        password,
        can_view_costs: false,
      }),
    }, adminCookie)
    assert.equal(staffCreate.response.status, 201)
    const staffId = (staffCreate.payload?.data as { id: string }).id
    const staffCookie = await login(`${unique}-staff`)

    const staffProducts = await request(`/products/search?q=${unique}`, {}, staffCookie)
    assert.equal(staffProducts.response.status, 200)
    const staffProduct = (staffProducts.payload?.data as Array<Record<string, unknown>>)[0]
    assert.ok(staffProduct)
    assert.equal(Object.hasOwn(staffProduct, 'numerical_value'), false)
    assert.equal(Object.hasOwn(staffProduct, 'unit_cost_code'), false)

    const deniedProducts = await request('/products', {
      method: 'POST', body: JSON.stringify({}),
    }, staffCookie)
    assert.equal(deniedProducts.response.status, 403)
    const deniedCategories = await request('/categories', {}, staffCookie)
    assert.equal(deniedCategories.response.status, 403)
    const deniedUsers = await request('/users', {}, staffCookie)
    assert.equal(deniedUsers.response.status, 403)

    const staffPurchase = await request('/purchases', {
      method: 'POST', body: JSON.stringify({ items: [{ product_id: productId, quantity: 2 }] }),
    }, staffCookie)
    assert.equal(staffPurchase.response.status, 201)
    const staffPurchaseData = staffPurchase.payload?.data as Record<string, unknown> & { id: string }
    assert.equal(Object.hasOwn(staffPurchaseData, 'total_amount'), false)
    const staffDashboard = await request('/dashboard', {}, staffCookie)
    const staffDashboardData = staffDashboard.payload as {
      monthly_activity: Array<{ month: string; purchase_count: number; total_amount?: string }>
    }
    assert.equal(staffDashboard.response.status, 200)
    assert.equal(staffDashboardData.monthly_activity.length, 12)
    assert.equal(staffDashboardData.monthly_activity.reduce((sum, month) => sum + month.purchase_count, 0), 1)
    assert.equal(Object.hasOwn(staffDashboardData.monthly_activity[11], 'total_amount'), false)

    const staffRecords = await request('/purchases', {}, staffCookie)
    const staffRows = staffRecords.payload?.data as Array<Record<string, unknown>>
    assert.equal(staffRows.length, 1)
    assert.equal(Object.hasOwn(staffRows[0], 'total_amount'), false)
    const staffDetails = await request(`/purchases/${staffPurchaseData.id}`, {}, staffCookie)
    const staffDetail = staffDetails.payload?.data as Record<string, unknown> & { items: Array<Record<string, unknown>> }
    assert.equal(Object.hasOwn(staffDetail, 'total_amount'), false)
    assert.equal(Object.hasOwn(staffDetail.items[0], 'unit_cost_code_snapshot'), false)
    assert.equal(Object.hasOwn(staffDetail.items[0], 'numerical_unit_cost_snapshot'), false)
    assert.equal(Object.hasOwn(staffDetail.items[0], 'total_amount'), false)

    const staffExport = await request('/purchases/export-items', {}, staffCookie)
    const exportedItem = (staffExport.payload?.data as Array<Record<string, unknown>>)[0]
    assert.equal(Object.hasOwn(exportedItem, 'unit_cost_code'), false)
    assert.equal(Object.hasOwn(exportedItem, 'unit_cost_amount'), false)
    assert.equal(Object.hasOwn(exportedItem, 'line_total_amount'), false)

    const crossUserDetail = await request(`/purchases/${adminPurchaseData.id}`, {}, staffCookie)
    assert.equal(crossUserDetail.response.status, 404)

    const deniedCorrection = await request(`/purchases/${staffPurchaseData.id}`, {
      method: 'PATCH', body: JSON.stringify({
        expected_revision: 0, items: [{ product_id: productId, quantity: 3 }], reason: 'wrong_quantity',
      }),
    }, staffCookie)
    assert.equal(deniedCorrection.response.status, 403)
    const corrected = await request(`/purchases/${staffPurchaseData.id}`, {
      method: 'PATCH', body: JSON.stringify({
        expected_revision: 0, items: [{ product_id: productId, quantity: 3 }], reason: 'wrong_quantity',
      }),
    }, adminCookie)
    assert.equal(corrected.response.status, 200)
    assert.equal((corrected.payload?.data as { total_amount: string }).total_amount, '61.50')
    const correctedStaffDetail = await request(`/purchases/${staffPurchaseData.id}`, {}, staffCookie)
    const correctedStaffData = correctedStaffDetail.payload?.data as Record<string, unknown> & { items: Array<Record<string, unknown>> }
    assert.equal(correctedStaffData.items[0].quantity, 3)
    assert.ok(correctedStaffData.corrected_at)
    assert.equal(Object.hasOwn(correctedStaffData, 'total_amount'), false)
    assert.equal(Object.hasOwn(correctedStaffData.items[0], 'numerical_unit_cost_snapshot'), false)
    const deniedHistory = await request(`/purchases/${staffPurchaseData.id}/corrections`, {}, staffCookie)
    assert.equal(deniedHistory.response.status, 403)
    const history = await request(`/purchases/${staffPurchaseData.id}/corrections`, {}, adminCookie)
    const historyRows = history.payload?.data as Array<{ before_total: string; after_total: string; reason: string }>
    assert.equal(historyRows.length, 1)
    assert.equal(historyRows[0].before_total, '41.00')
    assert.equal(historyRows[0].after_total, '61.50')
    assert.equal(historyRows[0].reason, 'wrong_quantity')
    const staleCorrection = await request(`/purchases/${staffPurchaseData.id}`, {
      method: 'PATCH', body: JSON.stringify({
        expected_revision: 0, items: [{ product_id: productId, quantity: 4 }], reason: 'wrong_quantity',
      }),
    }, adminCookie)
    assert.equal(staleCorrection.response.status, 409)

    const replacementProduct = await request('/products', {
      method: 'POST', body: JSON.stringify({
        product_name: `${unique} replacement`, category_id: categoryId, unit: 'Each',
        numerical_value: '5.00', selling_price: '9.00',
      }),
    }, adminCookie)
    assert.equal(replacementProduct.response.status, 201)
    const replacementId = (replacementProduct.payload?.data as { id: string }).id
    const replaced = await request(`/purchases/${staffPurchaseData.id}`, {
      method: 'PATCH', body: JSON.stringify({
        expected_revision: 1, items: [{ product_id: replacementId, quantity: 1 }],
        reason: 'other', other_reason: 'Staff reported a mistaken product.',
      }),
    }, adminCookie)
    assert.equal(replaced.response.status, 200)
    assert.equal((replaced.payload?.data as { total_amount: string }).total_amount, '5.00')
    const replacedStaffDetail = await request(`/purchases/${staffPurchaseData.id}`, {}, staffCookie)
    assert.equal((replacedStaffDetail.payload?.data as { items: Array<{ product_name_snapshot: string }> }).items[0].product_name_snapshot, `${unique} replacement`)
    const finalHistory = await request(`/purchases/${staffPurchaseData.id}/corrections`, {}, adminCookie)
    assert.equal((finalHistory.payload?.data as unknown[]).length, 2)

    const attemptedCostGrant = await request(`/users/${staffId}`, {
      method: 'PUT', body: JSON.stringify({ can_view_costs: true }),
    }, adminCookie)
    assert.equal(attemptedCostGrant.response.status, 400)
    const refreshedProducts = await request(`/products/search?q=${unique}`, {}, staffCookie)
    assert.equal(refreshedProducts.response.status, 200)
    assert.equal(Object.hasOwn((refreshedProducts.payload?.data as Array<Record<string, unknown>>)[0], 'numerical_value'), false)
    assert.equal(Object.hasOwn((refreshedProducts.payload?.data as Array<Record<string, unknown>>)[0], 'unit_cost_code'), false)
    const visiblePurchase = await request('/purchases', {
      method: 'POST', body: JSON.stringify({ items: [{ product_id: productId, quantity: 1 }] }),
    }, staffCookie)
    assert.equal(visiblePurchase.response.status, 201)
    assert.equal(Object.hasOwn((visiblePurchase.payload?.data) as Record<string, unknown>, 'total_amount'), false)

    const revokedCosts = await request(`/users/${staffId}`, {
      method: 'PUT', body: JSON.stringify({ can_view_costs: false }),
    }, adminCookie)
    assert.equal(revokedCosts.response.status, 400)
    const refreshedDetails = await request(`/purchases/${staffPurchaseData.id}`, {}, staffCookie)
    const refreshedDetail = refreshedDetails.payload?.data as Record<string, unknown> & { items: Array<Record<string, unknown>> }
    assert.equal(Object.hasOwn(refreshedDetail, 'total_amount'), false)
    assert.equal(Object.hasOwn(refreshedDetail.items[0], 'numerical_unit_cost_snapshot'), false)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await pool.end()
  }
})
