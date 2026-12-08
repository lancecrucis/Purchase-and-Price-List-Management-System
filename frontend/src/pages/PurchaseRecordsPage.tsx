import { Fragment, useEffect, useState } from 'react'
import { Pagination } from '../components/Pagination'
import { PurchaseCorrectionDialog } from '../components/PurchaseCorrectionDialog'
import { SortSelect } from '../components/SortSelect'
import { api } from '../lib/api'
import { downloadAllPages } from '../lib/csv'
import { downloadAllPagesXlsx } from '../lib/xlsx'
import { formatManilaDate, formatMoney, sellingLineTotal } from '../lib/format'
import { encodeCostAmount } from '../lib/cost-code'
import type { PageResult, PurchaseCorrection, PurchaseDetail, PurchaseSummary, StaffUser, User } from '../lib/types'

type PurchaseExportItem = {
  reference_number: string
  created_at: string
  staff_name: string
  quantity: number
  unit: string
  product_name: string
  unit_cost_code?: string
  selling_price: string
  unit_cost_amount?: string
  line_total_amount?: string
}

const correctionReasons: Record<PurchaseCorrection['reason'], string> = {
  wrong_product: 'Wrong product',
  wrong_quantity: 'Wrong quantity',
  item_added_or_removed: 'Item added or removed',
  other: 'Other reason',
}

export function PurchaseRecordsPage({ user }: { user: User }) {
  const [records, setRecords] = useState<PageResult<PurchaseSummary> | null>(null)
  const [staff, setStaff] = useState<StaffUser[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [details, setDetails] = useState<PurchaseDetail | null>(null)
  const [corrections, setCorrections] = useState<PurchaseCorrection[]>([])
  const [editing, setEditing] = useState<PurchaseDetail | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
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
  }, [page, dateFrom, dateTo, staffId, user.role, sortBy, sortDirection, refreshKey])

  function changeSort(field: string) {
    const [nextField, nextDirection] = field.split(':')
    setSortDirection(nextDirection as 'asc' | 'desc')
    setSortBy(nextField)
    setPage(1)
  }

  function exportRecords() {
    const params = new URLSearchParams()
    if (dateFrom) params.set('date_from', dateFrom)
    if (dateTo) params.set('date_to', dateTo)
    if (staffId && user.role === 'admin') params.set('staff_id', staffId)
    return downloadAllPages<PurchaseExportItem>(`/purchases/export-items?${params}`, 'purchase-items.csv', [
      { label: 'Purchase reference', value: (row) => row.reference_number },
      { label: 'Date and time', value: (row) => formatManilaDate(row.created_at) },
      { label: 'Staff name', value: (row) => row.staff_name },
      { label: 'Quantity', value: (row) => row.quantity },
      { label: 'Unit', value: (row) => row.unit },
      { label: 'Product', value: (row) => row.product_name },
      ...(user.can_view_costs ? [{ label: 'Encoded unit cost', value: (row: PurchaseExportItem) => row.unit_cost_code }] : []),
      ...(user.can_view_costs ? [{ label: 'Numeric unit cost', value: (row: PurchaseExportItem) => row.unit_cost_amount }] : []),
      { label: 'Selling price', value: (row) => row.selling_price },
      ...(user.can_view_costs ? [
        { label: 'Encoded line total', value: (row: PurchaseExportItem) => encodeCostAmount(row.line_total_amount) },
        { label: 'Numeric line total', value: (row: PurchaseExportItem) => row.line_total_amount },
      ] : []),
    ])
  }

  function exportExcel() {
    const params = new URLSearchParams()
    if (dateFrom) params.set('date_from', dateFrom)
    if (dateTo) params.set('date_to', dateTo)
    if (staffId && user.role === 'admin') params.set('staff_id', staffId)
    return downloadAllPagesXlsx<PurchaseExportItem>(`/purchases/export-items?${params}`, 'purchase-items.xlsx', 'Purchase items', [
      { label: 'Purchase reference', width: 21, value: (row) => row.reference_number },
      { label: 'Date and time', width: 23, value: (row) => formatManilaDate(row.created_at) },
      { label: 'Staff name', width: 21, value: (row) => row.staff_name },
      { label: 'Quantity', width: 11, value: (row) => row.quantity },
      { label: 'Unit', width: 12, value: (row) => row.unit },
      { label: 'Product', width: 30, value: (row) => row.product_name },
      ...(user.can_view_costs ? [{ label: 'Encoded unit cost', width: 17, value: (row: PurchaseExportItem) => row.unit_cost_code }] : []),
      ...(user.can_view_costs ? [{ label: 'Numeric unit cost', width: 17, value: (row: PurchaseExportItem) => Number(row.unit_cost_amount ?? 0), numberFormat: '₱#,##0.00' }] : []),
      { label: 'Selling price', width: 16, value: (row) => Number(row.selling_price), numberFormat: '₱#,##0.00' },
      ...(user.can_view_costs ? [
        { label: 'Encoded line total', width: 18, value: (row: PurchaseExportItem) => encodeCostAmount(row.line_total_amount) },
        { label: 'Numeric line total', width: 17, value: (row: PurchaseExportItem) => Number(row.line_total_amount ?? 0), numberFormat: '₱#,##0.00' },
      ] : [
        { label: 'Selling line total', width: 18, value: (row: PurchaseExportItem) => Number(sellingLineTotal(row.selling_price, row.quantity)), numberFormat: '₱#,##0.00' },
      ]),
    ], user.can_view_costs
      ? { columnLabel: 'Numeric line total', value: (row) => row.line_total_amount }
      : { columnLabel: 'Selling line total', value: (row) => sellingLineTotal(row.selling_price, row.quantity) })
  }

  async function toggleDetails(id: string) {
    if (expandedId === id) {
      setExpandedId(null)
      setDetails(null)
      setCorrections([])
      return
    }
    setExpandedId(id)
    setDetails(null)
    setCorrections([])
    try {
      const [detailResult, historyResult] = await Promise.all([
        api<{ data: PurchaseDetail }>(`/purchases/${id}`),
        user.role === 'admin'
          ? api<{ data: PurchaseCorrection[] }>(`/purchases/${id}/corrections`)
          : Promise.resolve({ data: [] as PurchaseCorrection[] }),
      ])
      setDetails(detailResult.data)
      setCorrections(historyResult.data)
    } catch {
      setError('Could not load the purchase details. Try opening the record again.')
    }
  }

  async function correctionSaved() {
    if (!editing) return
    setEditing(null)
    setRefreshKey((key) => key + 1)
    try {
      const [detailResult, historyResult] = await Promise.all([
        api<{ data: PurchaseDetail }>(`/purchases/${editing.id}`),
        api<{ data: PurchaseCorrection[] }>(`/purchases/${editing.id}/corrections`),
      ])
      setDetails(detailResult.data)
      setCorrections(historyResult.data)
    } catch {
      setError('Correction saved. Reload the page to see the updated receipt.')
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row"><h1>Purchase Records</h1></div>
      <div className="filter-row">
        <label>From<input type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1) }} /></label>
        <label>To<input type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1) }} /></label>
        {user.role === 'admin' && <label>Staff<select value={staffId} onChange={(event) => { setStaffId(event.target.value); setPage(1) }}><option value="">All staff</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}</select></label>}
      </div>
      <div className="table-tools"><span>{records?.total ?? 0} purchase records</span><SortSelect value={`${sortBy}:${sortDirection}`} options={[{value:'date:desc',label:'Newest first'},{value:'date:asc',label:'Oldest first'},{value:'staff:asc',label:'Staff name A–Z'},...(user.can_view_costs ? [{value:'total:desc',label:'Total: high to low'},{value:'total:asc',label:'Total: low to high'}] : [])]} onChange={changeSort}/><button className="secondary-button" type="button" onClick={() => void exportRecords()}>Export CSV</button><button className="secondary-button" type="button" onClick={() => void exportExcel().catch(() => setError('Could not create the Excel file. Try again.'))}>Excel for printing</button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="table-frame">
        <table>
          <thead><tr><th>Reference number</th><th>Date and time</th><th>Staff</th><th className="numeric-cell">Items</th>{user.can_view_costs && <><th>Letter total</th><th className="numeric-cell">Number total</th></>}</tr></thead>
          <tbody>{records?.data.map((record) => <Fragment key={record.id}>
            <tr key={record.id}>
              <td><button className="text-button record-reference" type="button" aria-expanded={expandedId === record.id} onClick={() => void toggleDetails(record.id)}>{record.reference_number}</button></td>
              <td>{formatManilaDate(record.created_at)}</td>
              <td>{record.staff_name ?? ''}</td>
              <td className="numeric-cell">{record.item_count}</td>
              {user.can_view_costs && <><td>{encodeCostAmount(record.total_amount)}</td><td className="numeric-cell">{formatMoney(record.total_amount)}</td></>}
            </tr>
            {expandedId === record.id && <tr className="details-row" key={`${record.id}-detail`}><td colSpan={user.can_view_costs ? 6 : 4}>
              {details?.id === record.id && <article className="purchase-receipt">
                <header className="purchase-receipt-heading"><div><span>PURCHASE RECEIPT</span><strong>{record.reference_number}</strong>{details.corrected_at && <span className="receipt-corrected">Corrected</span>}</div><div className="purchase-receipt-actions"><div><span>{formatManilaDate(record.created_at)}</span><strong>{record.staff_name ?? ''}</strong></div>{user.role === 'admin' && <button className="secondary-button no-print" type="button" onClick={() => setEditing(details)}>Edit receipt</button>}<button className="secondary-button no-print" type="button" onClick={() => window.print()}>Print receipt</button></div></header>
                <div className="detail-table-wrap"><table className="detail-table">
                <thead><tr><th>QTY</th><th>BOX/PC</th><th>PRODUCTS</th>{user.can_view_costs && <th>UNIT COST</th>}<th>SELLING PRICE</th>{user.can_view_costs && <th>TOTAL AMOUNT</th>}</tr></thead>
                <tbody>{details.items.map((item) => <tr key={item.id}>
                  <td className="numeric-cell">{item.quantity}</td><td>{item.unit_snapshot}</td><td>{item.product_name_snapshot}</td>
                  {user.can_view_costs && <td><div className="encoded-cost-cell"><strong>{item.unit_cost_code_snapshot}</strong><span>{formatMoney(item.numerical_unit_cost_snapshot)}</span></div></td>}
                  <td className="numeric-cell">{formatMoney(item.selling_price_snapshot)}</td>
                  {user.can_view_costs && <td><div className="encoded-cost-cell"><strong>{encodeCostAmount(item.total_amount)}</strong><span>{formatMoney(item.total_amount)}</span></div></td>}
                </tr>)}</tbody>
                </table></div>
                {user.can_view_costs && <footer className="purchase-receipt-total"><span>Total amount</span><div className="encoded-cost-cell"><strong>{encodeCostAmount(details.total_amount)}</strong><span>{formatMoney(details.total_amount)}</span></div></footer>}
                {user.role === 'admin' && corrections.length > 0 && <section className="correction-history no-print"><h3>Correction history</h3>{corrections.map((correction) => <details key={correction.id}><summary>Revision {correction.revision} · {correctionReasons[correction.reason]} · {correction.admin_name} · {formatManilaDate(correction.created_at)}</summary><p>{correction.other_reason || correctionReasons[correction.reason]}</p><p>Original total {formatMoney(correction.before_total)} → Corrected total {formatMoney(correction.after_total)}</p><div className="correction-history-changes"><div><strong>Before</strong><ul>{correction.before_items.map((item, index) => <li key={index}>{item.quantity} × {item.product_name_snapshot} · {formatMoney(item.numerical_unit_cost_snapshot)}</li>)}</ul></div><div><strong>After</strong><ul>{correction.after_items.map((item, index) => <li key={index}>{item.quantity} × {item.product_name_snapshot} · {formatMoney(item.numerical_unit_cost_snapshot)}</li>)}</ul></div></div></details>)}</section>}
              </article>}
            </td></tr>}
          </Fragment>)}</tbody>
        </table>
      </div>
      {records?.data.length === 0 && <p className="analytics-muted">No purchase records found. Try changing the dates or record a new purchase.</p>}
      {records && <Pagination page={records.page} pageSize={records.page_size} total={records.total} onPageChange={setPage} />}
      {editing && <PurchaseCorrectionDialog key={`${editing.id}-${editing.revision}`} purchase={editing} onClose={() => setEditing(null)} onSaved={correctionSaved} />}
    </div>
  )
}
