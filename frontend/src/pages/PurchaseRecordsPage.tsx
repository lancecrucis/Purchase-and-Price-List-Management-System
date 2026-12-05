import { Fragment, useEffect, useState } from 'react'
import { Pagination } from '../components/Pagination'
import { SortHeader } from '../components/SortHeader'
import { api } from '../lib/api'
import { downloadAllPages } from '../lib/csv'
import { formatManilaDate, formatMoney } from '../lib/format'
import type { PageResult, PurchaseDetail, PurchaseSummary, StaffUser, User } from '../lib/types'

export function PurchaseRecordsPage({ user }: { user: User }) {
  const [records, setRecords] = useState<PageResult<PurchaseSummary> | null>(null)
  const [staff, setStaff] = useState<StaffUser[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [details, setDetails] = useState<PurchaseDetail | null>(null)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [staffId, setStaffId] = useState('')
  const [page, setPage] = useState(1)
  const [sortBy, setSortBy] = useState('date')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc')
  const [error, setError] = useState('')

  useEffect(() => {
    if (user.role !== 'admin') return
    api<PageResult<StaffUser>>('/users?page=1&page_size=100')
      .then((result) => setStaff(result.data.filter((item) => item.is_active)))
      .catch(() => setError('Could not load staff filters. Refresh the page and try again.'))
  }, [user.role])

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), page_size: '25', sort_by: sortBy, sort_direction: sortDirection })
    if (dateFrom) params.set('date_from', dateFrom)
    if (dateTo) params.set('date_to', dateTo)
    if (staffId && user.role === 'admin') params.set('staff_id', staffId)
    api<PageResult<PurchaseSummary>>(`/purchases?${params}`)
      .then(setRecords)
      .catch(() => setError('Could not load purchase records. Check the date filters and try again.'))
  }, [page, dateFrom, dateTo, staffId, user.role, sortBy, sortDirection])

  function changeSort(field: string) {
    setSortDirection(sortBy === field ? sortDirection === 'asc' ? 'desc' : 'asc' : field === 'date' ? 'desc' : 'asc')
    setSortBy(field)
    setPage(1)
  }

  function exportRecords() {
    const params = new URLSearchParams({ sort_by: sortBy, sort_direction: sortDirection })
    if (dateFrom) params.set('date_from', dateFrom)
    if (dateTo) params.set('date_to', dateTo)
    if (staffId && user.role === 'admin') params.set('staff_id', staffId)
    return downloadAllPages<PurchaseSummary>(`/purchases?${params}`, 'purchase-records.csv', [
      { label: 'Reference number', value: (row) => row.reference_number }, { label: 'Date and time', value: (row) => formatManilaDate(row.created_at) }, { label: 'Staff', value: (row) => row.staff_code_name }, { label: 'Items', value: (row) => row.item_count }, ...(user.can_view_costs ? [{ label: 'Total', value: (row: PurchaseSummary) => row.total_amount }] : []),
    ])
  }

  async function toggleDetails(id: string) {
    if (expandedId === id) {
      setExpandedId(null)
      setDetails(null)
      return
    }
    setExpandedId(id)
    setDetails(null)
    try {
      const result = await api<{ data: PurchaseDetail }>(`/purchases/${id}`)
      setDetails(result.data)
    } catch {
      setError('Could not load the purchase details. Try opening the record again.')
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row"><h1>Purchase Records</h1></div>
      <div className="filter-row">
        <label>From<input type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1) }} /></label>
        <label>To<input type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1) }} /></label>
        {user.role === 'admin' && <label>Staff<select value={staffId} onChange={(event) => { setStaffId(event.target.value); setPage(1) }}><option value="">All staff</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.code_name}</option>)}</select></label>}
      </div>
      <div className="table-tools"><span>{records?.total ?? 0} purchase records</span><button className="secondary-button" type="button" onClick={() => void exportRecords()}>Export CSV</button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="table-frame">
        <table>
          <thead><tr><SortHeader label="Reference number" field="reference" sortBy={sortBy} direction={sortDirection} onSort={changeSort}/><SortHeader label="Date and time" field="date" sortBy={sortBy} direction={sortDirection} onSort={changeSort}/><SortHeader label="Staff" field="staff" sortBy={sortBy} direction={sortDirection} onSort={changeSort}/><SortHeader label="Items" field="items" sortBy={sortBy} direction={sortDirection} onSort={changeSort} align="right"/>{user.can_view_costs && <SortHeader label="Total" field="total" sortBy={sortBy} direction={sortDirection} onSort={changeSort} align="right"/>}</tr></thead>
          <tbody>{records?.data.map((record) => <Fragment key={record.id}>
            <tr key={record.id}>
              <td><button className="text-button record-reference" type="button" aria-expanded={expandedId === record.id} onClick={() => void toggleDetails(record.id)}>{record.reference_number}</button></td>
              <td>{formatManilaDate(record.created_at)}</td>
              <td>{record.staff_code_name ?? ''}</td>
              <td className="numeric-cell">{record.item_count}</td>
              {user.can_view_costs && <td className="numeric-cell">{formatMoney(record.total_amount)}</td>}
            </tr>
            {expandedId === record.id && <tr className="details-row" key={`${record.id}-detail`}><td colSpan={user.can_view_costs ? 5 : 4}>
              {details?.id === record.id && <div className="detail-table-wrap"><table className="detail-table">
                <thead><tr><th>Product</th><th>Unit</th><th>Product code</th><th>Quantity</th><th>Selling price</th>{user.can_view_costs && <><th>Unit cost</th><th>Total</th></>}</tr></thead>
                <tbody>{details.items.map((item) => <tr key={item.id}>
                  <td>{item.product_name_snapshot}</td><td>{item.unit_snapshot}</td><td>{item.unit_cost_code_snapshot}</td>
                  <td className="numeric-cell">{item.quantity}</td><td className="numeric-cell">{formatMoney(item.selling_price_snapshot)}</td>
                  {user.can_view_costs && <><td className="numeric-cell">{formatMoney(item.numerical_unit_cost_snapshot)}</td><td className="numeric-cell">{formatMoney(item.total_amount)}</td></>}
                </tr>)}</tbody>
              </table></div>}
            </td></tr>}
          </Fragment>)}</tbody>
        </table>
      </div>
      {records?.data.length === 0 && <p className="analytics-muted">No purchase records found. Try changing the dates or record a new purchase.</p>}
      {records && <Pagination page={records.page} pageSize={records.page_size} total={records.total} onPageChange={setPage} />}
    </div>
  )
}
