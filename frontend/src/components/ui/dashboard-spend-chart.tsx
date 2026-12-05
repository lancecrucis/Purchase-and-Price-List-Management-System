import { useEffect, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DashboardData } from '../../lib/types'
import { formatMoney } from '../../lib/format'
import { api } from '../../lib/api'

type Period = 'day' | 'month' | 'six_months' | 'twelve_months'
type SpendPoint = { label: string; total_amount: string; purchase_count: number }

export default function SpendChart({ months }: { months: DashboardData['monthly_activity'] }) {
  const [period, setPeriod] = useState<Period>('twelve_months')
  const [points, setPoints] = useState<SpendPoint[]>(months.map((month) => ({ label: new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${month.month}-01T00:00:00Z`)), total_amount: month.total_amount ?? '0', purchase_count: month.purchase_count })))
  useEffect(() => {
    if (period === 'twelve_months') return
    const controller = new AbortController()
    api<{ data: SpendPoint[] }>(`/dashboard/spending?period=${period}`, { signal: controller.signal })
      .then((result) => setPoints(result.data))
      .catch(() => undefined)
    return () => controller.abort()
  }, [period])
  const chartData = points.map((point) => ({ ...point, spend: Number(point.total_amount ?? 0) }))
  const monthTotal = chartData.reduce((sum, month) => sum + month.spend, 0)
  const latestMonth = chartData.at(-1)
  const previousMonth = chartData.at(-2)
  const spendChange = latestMonth && previousMonth
    ? previousMonth.spend === 0
      ? latestMonth.spend === 0 ? 0 : 1
      : (latestMonth.spend - previousMonth.spend) / previousMonth.spend
    : 0
  const trendColor = spendChange > 0.05 ? '#d95368' : spendChange < -0.05 ? '#39845a' : '#c76a9b'
  const trendLabel = spendChange > 0.05 ? 'Spending is up vs previous period' : spendChange < -0.05 ? 'Spending is down vs previous period' : 'Spending is steady vs previous period'

  return <article className="dashboard-panel dashboard-spend-panel">
    <div className="dashboard-panel-heading">
      <div><p className="analytics-eyebrow">SPENDING TREND</p><h2>Purchase spending</h2><p className="dashboard-panel-note">{period === 'day' ? 'Today by hour' : period === 'month' ? 'Last 30 days' : period === 'six_months' ? 'Last 6 months' : 'Last 12 months'}</p></div>
      <div className="dashboard-spend-summary"><label className="spend-period-select"><span>Show</span><select value={period} onChange={(event) => setPeriod(event.target.value as Period)}><option value="day">1 day</option><option value="month">1 month</option><option value="six_months">6 months</option><option value="twelve_months">12 months</option></select></label><strong className="dashboard-period-total">{formatMoney(monthTotal.toFixed(2))}<span>Period total</span></strong>{previousMonth && <span className="dashboard-trend-indicator" style={{ color: trendColor }} aria-label={trendLabel}><i style={{ backgroundColor: trendColor }} />{trendLabel}</span>}</div>
    </div>
    {chartData.length ? <>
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
