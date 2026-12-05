import type { DashboardData, PurchaseSummary } from '../../lib/types'
import { formatManilaDate, formatMoney } from '../../lib/format'

type AnalyticsBentoProps = {
  data: DashboardData
  canViewCosts: boolean
}

const monthLabel = (value: string) => new Intl.DateTimeFormat('en', {
  month: 'short', timeZone: 'UTC',
}).format(new Date(`${value}-01T00:00:00Z`))

function monthChange(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 'No change' : 'New activity'
  const change = Math.round(((current - previous) / previous) * 100)
  return `${change > 0 ? '+' : ''}${change}% vs previous month`
}

function Sparkline({ values, labels, label }: { values: number[]; labels: string[]; label: string }) {
  const max = Math.max(...values, 1)
  const min = Math.min(...values, 0)
  const span = max - min || 1
  const points = values.map((value, index) => {
    const x = values.length < 2 ? 50 : 4 + (index / (values.length - 1)) * 92
    const y = 48 - ((value - min) / span) * 40
    return `${x},${y}`
  }).join(' ')

  return (
    <svg className="h-20 w-full overflow-visible" viewBox="0 0 100 52" preserveAspectRatio="none" role="img" aria-label={label}>
      {[8, 18, 28, 38, 48].map((y) => <line key={y} x1="2" x2="98" y1={y} y2={y} className="chart-gridline" />)}
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {values.map((value, index) => {
        const x = values.length < 2 ? 50 : 4 + (index / (values.length - 1)) * 92
        const y = 48 - ((value - min) / span) * 40
        return <circle key={`${index}-${value}`} className="chart-point" cx={x} cy={y} r="2.2" fill="currentColor" tabIndex={0}>
          <title>{`${labels[index]}: ${formatMoney(value.toFixed(2))}`}</title>
        </circle>
      })}
    </svg>
  )
}

function RecentPurchases({ purchases }: { purchases: PurchaseSummary[] }) {
  if (!purchases.length) return <p className="analytics-muted">No purchases have been recorded yet.</p>

  return (
    <ul className="analytics-list">
      {purchases.map((purchase) => (
        <li key={purchase.id} className="analytics-list-item">
          <div className="analytics-list-copy">
            <strong>{purchase.reference_number}</strong>
            <span>{formatManilaDate(purchase.created_at)} · {purchase.item_count} items</span>
          </div>
          {purchase.total_amount !== undefined && <span className="analytics-amount">{formatMoney(purchase.total_amount)}</span>}
        </li>
      ))}
    </ul>
  )
}

export function AnalyticsBento({ data, canViewCosts }: AnalyticsBentoProps) {
  const months = data.monthly_activity
  const current = months.at(-1)
  const previous = months.at(-2)
  const monthSpend = months.reduce((sum, month) => sum + Number(month.total_amount ?? 0), 0)
  const monthPurchases = months.reduce((sum, month) => sum + month.purchase_count, 0)
  const spendSeries = months.map((month) => Number(month.total_amount ?? 0))
  const countSeries = months.map((month) => month.purchase_count)
  const maxCount = Math.max(...countSeries, 1)

  return (
    <section className="analytics-grid" aria-label="Purchase analytics for the last six months">
      {canViewCosts && <article className="analytics-card analytics-card-spend">
        <div className="analytics-card-heading">
          <div><p className="analytics-eyebrow">Last six months</p><h2>Purchase spend</h2></div>
          <span className="analytics-trend">{current && previous ? monthChange(Number(current.total_amount ?? 0), Number(previous.total_amount ?? 0)) : ''}</span>
        </div>
        <strong className="analytics-value">{formatMoney(monthSpend.toFixed(2))}</strong>
        <Sparkline values={spendSeries} labels={months.map((month) => monthLabel(month.month))} label={`Monthly purchase spend: ${months.map((m) => `${monthLabel(m.month)} ${formatMoney(m.total_amount ?? '0')}`).join(', ')}`} />
        <div className="analytics-month-labels">{months.map((month) => <span key={month.month}>{monthLabel(month.month)}</span>)}</div>
      </article>}

      <article className="analytics-card analytics-card-activity">
        <div className="analytics-card-heading">
          <div><p className="analytics-eyebrow">Last six months</p><h2>Purchase activity</h2></div>
          <span className="analytics-trend">{current && previous ? monthChange(current.purchase_count, previous.purchase_count) : ''}</span>
        </div>
        <strong className="analytics-value">{monthPurchases.toLocaleString()} <span className="analytics-value-unit">purchases</span></strong>
        <div className="analytics-bars" role="img" aria-label={`Monthly purchase counts: ${months.map((m) => `${monthLabel(m.month)} ${m.purchase_count}`).join(', ')}`}>
          {months.map((month) => <div className="analytics-bar-column" key={month.month} tabIndex={0} title={`${monthLabel(month.month)}: ${month.purchase_count} purchases`}>
            <span className="analytics-bar-value">{month.purchase_count}</span>
            <div className="analytics-bar-track"><div className="analytics-bar" style={{ height: `${Math.max(month.purchase_count ? 8 : 0, (month.purchase_count / maxCount) * 100)}%` }} /></div>
            <span className="analytics-month-name">{monthLabel(month.month)}</span>
          </div>)}
        </div>
      </article>

      <article className="analytics-card analytics-recent-card analytics-card-recent">
        <div className="analytics-card-heading"><div><p className="analytics-eyebrow">Latest activity</p><h2>Recent purchases</h2></div></div>
        <RecentPurchases purchases={data.recent_purchases} />
      </article>

      <article className="analytics-card analytics-summary-card analytics-card-summary">
        <p className="analytics-eyebrow">Catalog and records</p>
        <div className="analytics-summary-row"><span>Active products</span><strong>{data.total_products.toLocaleString()}</strong></div>
        <div className="analytics-summary-row"><span>All-time purchase records</span><strong>{data.total_purchase_records.toLocaleString()}</strong></div>
        {!canViewCosts && <p className="analytics-muted">Spend totals are only available to users with cost access.</p>}
      </article>
    </section>
  )
}
