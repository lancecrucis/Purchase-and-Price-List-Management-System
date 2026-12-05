import { Suspense, lazy } from 'react'
import type { DashboardData } from '../../lib/types'
import { formatMoney } from '../../lib/format'

const SpendChart = lazy(() => import('./dashboard-spend-chart'))

type AnalyticsBentoProps = {
  data: DashboardData
  canViewCosts: boolean
}

function TopProducts({ products }: { products: DashboardData['top_products'] }) {
  return <article className="dashboard-panel dashboard-products-panel">
    <div className="dashboard-panel-heading"><div><p className="analytics-eyebrow">BEST MOVERS · 12 MONTHS</p><h2>Top products</h2><p className="dashboard-panel-note">By units purchased</p></div></div>
    {products.length ? <ol className="top-products-list">{products.map((product, index) => <li className="top-product" key={product.product_id}>
      <span className="top-product-rank">{String(index + 1).padStart(2, '0')}</span>
      <div className="top-product-main"><div className="top-product-copy"><strong>{product.product_name}</strong><span>{product.product_code}</span></div><span className="top-product-quantity">{product.quantity_purchased.toLocaleString()} units</span></div>
    </li>)}</ol> : <p className="dashboard-empty">Product rankings will appear after purchases are recorded.</p>}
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
    <TopProducts products={data.top_products} />
  </div>
}
