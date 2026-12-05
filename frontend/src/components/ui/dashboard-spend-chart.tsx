import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DashboardData } from '../../lib/types'
import { formatMoney } from '../../lib/format'

const monthLabel = (value: string) => new Intl.DateTimeFormat('en', {
  month: 'short', year: '2-digit', timeZone: 'UTC',
}).format(new Date(`${value}-01T00:00:00Z`))

export default function SpendChart({ months }: { months: DashboardData['monthly_activity'] }) {
  const chartData = months.map((month) => ({ ...month, label: monthLabel(month.month), spend: Number(month.total_amount ?? 0) }))
  const monthTotal = chartData.reduce((sum, month) => sum + month.spend, 0)
  const latestMonth = chartData.at(-1)
  const previousMonth = chartData.at(-2)
  const spendChange = latestMonth && previousMonth
    ? previousMonth.spend === 0
      ? latestMonth.spend === 0 ? 0 : 1
      : (latestMonth.spend - previousMonth.spend) / previousMonth.spend
    : 0
  const trendColor = spendChange > 0.05 ? '#d95368' : spendChange < -0.05 ? '#39845a' : '#c76a9b'
  const trendLabel = spendChange > 0.05 ? 'Spending is up vs last month' : spendChange < -0.05 ? 'Spending is down vs last month' : 'Spending is steady vs last month'

  return <article className="dashboard-panel dashboard-spend-panel">
    <div className="dashboard-panel-heading">
      <div><p className="analytics-eyebrow">SPENDING TREND</p><h2>Monthly purchase spend</h2><p className="dashboard-panel-note">12 months · current month to date</p></div>
      <div className="dashboard-spend-summary"><strong className="dashboard-period-total">{formatMoney(monthTotal.toFixed(2))}<span>12-month total</span></strong>{previousMonth && <span className="dashboard-trend-indicator" style={{ color: trendColor }} aria-label={trendLabel}><i style={{ backgroundColor: trendColor }} />{trendLabel}</span>}</div>
    </div>
    {months.length ? <>
      <div className="dashboard-chart-wrap" aria-label={`Monthly purchase spending: ${chartData.map((month) => `${month.label} ${formatMoney(month.spend.toFixed(2))}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 12, right: 10, bottom: 0, left: 4 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--secondary-text)', fontSize: 11 }} minTickGap={16} />
            <YAxis tickLine={false} axisLine={false} width={62} tick={{ fill: 'var(--secondary-text)', fontSize: 10 }} tickFormatter={(value: number) => value >= 1000 ? `₱${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k` : `₱${value}`} />
            <Tooltip formatter={(value) => [formatMoney(Number(value ?? 0).toFixed(2)), 'Purchase spend']} labelStyle={{ color: '#222' }} contentStyle={{ borderRadius: 10, border: '1px solid #d7dbe5', boxShadow: '0 8px 24px rgb(0 0 0 / 12%)' }} />
            <Area type="monotone" dataKey="spend" stroke={trendColor} strokeWidth={2.5} fill={trendColor} fillOpacity={0.16} activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--raised-surface)' }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="dashboard-chart-foot"><span>Hover over the chart for exact monthly spend</span><span>{months.reduce((sum, month) => sum + month.purchase_count, 0).toLocaleString()} purchase records</span></div>
    </> : <p className="dashboard-empty">No purchase spending has been recorded yet.</p>}
  </article>
}
