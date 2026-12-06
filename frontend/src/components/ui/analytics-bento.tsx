import { Suspense, lazy, useRef, useState } from 'react'
import type { DashboardData } from '../../lib/types'
import { formatMoney } from '../../lib/format'
import { api } from '../../lib/api'

const SpendChart = lazy(() => import('./dashboard-spend-chart'))

type AnalyticsBentoProps = {
  data: DashboardData
  canViewCosts: boolean
}

type ProductPeriod = 'day' | 'month' | 'six_months' | 'year'
type TopProduct = DashboardData['top_products'][number]

const productPeriods: Array<{ value: ProductPeriod; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'month', label: 'Month' },
  { value: 'six_months', label: '6 months' },
  { value: 'year', label: 'Year' },
]

function TopProducts({ products, canViewCosts }: { products: DashboardData['top_products']; canViewCosts: boolean }) {
  const [period, setPeriod] = useState<ProductPeriod>('year')
  const [productsByPeriod, setProductsByPeriod] = useState<Partial<Record<ProductPeriod, TopProduct[]>>>({ year: products })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(0)

  async function changePeriod(nextPeriod: ProductPeriod) {
    setPeriod(nextPeriod)
    setError('')
    const currentRequestId = ++requestId.current
    if (productsByPeriod[nextPeriod]) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const result = await api<{ data: TopProduct[] }>(`/dashboard/top-products?period=${nextPeriod}`)
      if (currentRequestId === requestId.current) setProductsByPeriod((current) => ({ ...current, [nextPeriod]: result.data }))
    } catch {
      if (currentRequestId === requestId.current) setError('Unable to load products for this period.')
    } finally {
      if (currentRequestId === requestId.current) setLoading(false)
    }
  }

  const visibleProducts = productsByPeriod[period] ?? []

  return <article className="dashboard-panel dashboard-products-panel">
    <div className="dashboard-panel-heading"><div><h2>Top products</h2><p className="dashboard-panel-note">By units purchased</p></div>
      <label className="top-products-period"><span>Period</span><select value={period} onChange={(event) => void changePeriod(event.target.value as ProductPeriod)} aria-label="Top products period">{productPeriods.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
    </div>
    {loading ? <p className="dashboard-empty" role="status">Loading products…</p> : error ? <p className="dashboard-empty" role="alert">{error}</p> : visibleProducts.length ? <ol className="top-products-list">{visibleProducts.map((product, index) => <li className="top-product" key={product.product_id}>
      <span className="top-product-rank">{String(index + 1).padStart(2, '0')}</span>
      <div className="top-product-main"><div className="top-product-copy"><strong>{product.product_name}</strong>{canViewCosts && product.product_code && <span>{product.product_code}</span>}</div><span className="top-product-quantity">{product.quantity_purchased.toLocaleString()} units</span></div>
    </li>)}</ol> : <p className="dashboard-empty">No purchases were recorded in this period.</p>}
  </article>
}

export function AnalyticsBento({ data, canViewCosts }: AnalyticsBentoProps) {
  return <div className="dashboard-layout">
    <section className={`dashboard-kpis${canViewCosts ? '' : ' dashboard-kpis-limited'}`} aria-label="Business purchasing summary">
      <article className="dashboard-kpi"><span>Active products</span><strong>{data.total_products.toLocaleString()}</strong><small>Products available to purchase</small></article>
      {canViewCosts && <article className="dashboard-kpi"><span>All-time purchase spend</span><strong>{formatMoney(data.all_time_spend ?? '0')}</strong><small>Recorded product purchase costs</small></article>}
      {canViewCosts && <article className="dashboard-kpi dashboard-kpi-today"><span>Purchase spend today</span><strong>{formatMoney(data.today_spend ?? '0')}</strong><small>{data.today_purchase_count.toLocaleString()} purchase records today</small></article>}
      {!canViewCosts && <article className="dashboard-kpi"><span>Purchases today</span><strong>{data.today_purchase_count.toLocaleString()}</strong><small>Purchase records created today</small></article>}
      <article className="dashboard-kpi"><span>All-time purchase records</span><strong>{data.total_purchase_records.toLocaleString()}</strong><small>Recorded purchases</small></article>
    </section>
    {canViewCosts && <Suspense fallback={<article className="dashboard-panel dashboard-spend-panel dashboard-chart-loading">Loading spending chart…</article>}><SpendChart months={data.monthly_activity} /></Suspense>}
    <TopProducts products={data.top_products} canViewCosts={canViewCosts} />
  </div>
}
