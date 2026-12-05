import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { formatManilaDate, formatMoney } from '../lib/format'
import type { DashboardData } from '../lib/types'

type Page = 'Dashboard' | 'Price List' | 'Purchase Entry' | 'Purchase Records' | 'Users'

type DashboardPageProps = {
  onNavigate: (page: Page) => void
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api<DashboardData>('/dashboard')
      .then(setDashboard)
      .catch(() => setError('Unable to load dashboard.'))
  }, [])

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <h1>Dashboard</h1>
        <div className="button-row">
          <button className="secondary-button" type="button" onClick={() => onNavigate('Price List')}>Price List</button>
          <button className="primary-button" type="button" onClick={() => onNavigate('Purchase Entry')}>Purchase Entry</button>
        </div>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      <section className="stat-grid" aria-label="Purchase summary">
        <article className="stat-card">
          <span className="stat-label">Total products</span>
          <strong className="stat-value">{dashboard?.total_products ?? ' '}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Purchase records</span>
          <strong className="stat-value">{dashboard?.total_purchase_records ?? ' '}</strong>
        </article>
      </section>

      <section className="content-section">
        <h2>Recent purchases</h2>
        <div className="table-frame">
          <table>
            <thead>
              <tr>
                <th>Reference number</th>
                <th>Date and time</th>
                <th>Staff</th>
                <th>Items</th>
                {dashboard?.recent_purchases.some((purchase) => purchase.total_amount !== undefined) && <th>Total</th>}
              </tr>
            </thead>
            <tbody>
              {dashboard?.recent_purchases.map((purchase) => (
                <tr key={purchase.id}>
                  <td>{purchase.reference_number}</td>
                  <td>{formatManilaDate(purchase.created_at)}</td>
                  <td>{purchase.staff_code_name ?? ''}</td>
                  <td className="numeric-cell">{purchase.item_count}</td>
                  {purchase.total_amount !== undefined && <td className="numeric-cell">{formatMoney(purchase.total_amount)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
