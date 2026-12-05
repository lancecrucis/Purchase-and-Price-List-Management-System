import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { DashboardData } from '../lib/types'
import { AnalyticsBento } from '../components/ui/analytics-bento'

type Page = 'Dashboard' | 'Price List' | 'Purchase Entry' | 'Purchase Records' | 'Users'

type DashboardPageProps = {
  onNavigate: (page: Page) => void
  canViewCosts: boolean
}

export function DashboardPage({ onNavigate, canViewCosts }: DashboardPageProps) {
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

      {!error && !dashboard && <p className="dashboard-loading" role="status">Loading your purchasing summary…</p>}
      {dashboard && <AnalyticsBento data={dashboard} canViewCosts={canViewCosts} />}
    </div>
  )
}
