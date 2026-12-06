import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { api, post } from '../lib/api'
import { centsToDecimal, formatMoney, toCents } from '../lib/format'
import { encodeCostAmount } from '../lib/cost-code'
import type { Product, User } from '../lib/types'

type EntryRow = {
  id: string
  product: Product | null
  quantity: string
}

function newRow(): EntryRow {
  return { id: crypto.randomUUID(), product: null, quantity: '1' }
}

type SearchCellProps = {
  onSelect: (product: Product) => void
  inputRef: (element: HTMLInputElement | null) => void
  canViewCosts: boolean
}

function SearchCell({ onSelect, inputRef, canViewCosts }: SearchCellProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Product[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const [searched, setSearched] = useState(false)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const listRef = useRef<HTMLDivElement>(null)
  const loadingMore = useRef(false)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setLoading(true)
      setSearched(Boolean(query.trim()))
      api<{ data: Product[]; total: number; page: number }>(`/products?page=1&page_size=50&search=${encodeURIComponent(query.trim())}`, { signal: controller.signal })
        .then((result) => { setResults(result.data); setTotal(result.total); setPage(1); setActiveIndex(0) })
        .catch(() => { if (!controller.signal.aborted) { setResults([]); setTotal(0) } })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, query.trim() ? 180 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query, open])

  async function loadNextPage() {
    if (loadingMore.current || loading || results.length >= total) return
    loadingMore.current = true
    const nextPage = page + 1
    try {
      const result = await api<{ data: Product[]; total: number; page: number }>(`/products?page=${nextPage}&page_size=50&search=${encodeURIComponent(query.trim())}`)
      setResults((current) => [...current, ...result.data])
      setPage(nextPage)
      setTotal(result.total)
    } finally {
      loadingMore.current = false
    }
  }

  function scrollList() {
    const list = listRef.current
    if (list && list.scrollTop + list.clientHeight >= list.scrollHeight - 48) void loadNextPage()
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false)
    } else if (event.key === 'ArrowDown' && results.length) {
      event.preventDefault()
      setActiveIndex((index) => {
        const next = Math.min(index + 1, results.length - 1)
        requestAnimationFrame(() => listRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' }))
        return next
      })
    } else if (event.key === 'ArrowUp' && results.length) {
      event.preventDefault()
      setActiveIndex((index) => {
        const next = Math.max(index - 1, 0)
        requestAnimationFrame(() => listRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' }))
        return next
      })
    } else if (event.key === 'Enter' && results.length) {
      event.preventDefault()
      onSelect(results[activeIndex] ?? results[0])
    }
  }

  return (
    <div className="product-search-cell">
      <input
        ref={inputRef}
        type="search"
        aria-label="Search products"
        aria-autocomplete="list"
        aria-expanded={open}
        value={query}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={keyDown}
        placeholder="Search name, code, category, unit or price"
      />
      {open && <div className="product-picker" onMouseDown={(event) => event.preventDefault()}>
        <div className="product-picker-heading">{query.trim() ? `${total} matching products` : 'Browse all products'}<span>{results.length} shown</span></div>
        <div className="search-results" role="listbox" ref={listRef} onScroll={scrollList} aria-label="Products">
        {results.map((product, index) => <button
          type="button"
          role="option"
          aria-selected={activeIndex === index}
          className={activeIndex === index ? 'search-result search-result-active' : 'search-result'}
          key={product.id}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => { setOpen(false); onSelect(product) }}
        >
          <span>{product.product_name}</span>
          <span className="search-result-meta">{product.category_name} · {product.unit}{canViewCosts && product.unit_cost_code ? ` · ${product.unit_cost_code}` : ''}</span>
        </button>)}
        {loading && <p className="picker-status">Loading products…</p>}
        {!loading && searched && results.length === 0 && <p className="picker-status">No products found. Try a product name or code.</p>}
        {!loading && !searched && results.length === 0 && <p className="picker-status">No products yet. Add products from the Price List.</p>}
        {!loading && results.length > 0 && results.length < total && <p className="picker-status">Scroll to load more products</p>}
        </div>
        <div className="product-picker-footer">Use ↑ ↓ to move, Enter to choose, Esc to close</div>
      </div>}
    </div>
  )
}

export function PurchaseEntryPage({ user }: { user: User }) {
  const [rows, setRows] = useState<EntryRow[]>([newRow()])
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [savedReference, setSavedReference] = useState('')
  const [savedTotal, setSavedTotal] = useState<string | undefined>()
  const quantityRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const searchRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const canViewCosts = user.can_view_costs

  function focusQuantity(id: string) {
    requestAnimationFrame(() => quantityRefs.current[id]?.focus())
  }

  function addRow() {
    const row = newRow()
    setRows((existing) => [...existing, row])
    requestAnimationFrame(() => searchRefs.current[row.id]?.focus())
  }

  function selectProduct(rowId: string, product: Product) {
    const existing = rows.find((row) => row.product?.id === product.id)
    if (existing) {
      focusQuantity(existing.id)
      return
    }

    setRows((current) => current.map((row) => row.id === rowId ? { ...row, product } : row))
    setError('')
    focusQuantity(rowId)
  }

  function updateQuantity(id: string, quantity: string) {
    if (quantity && !/^\d+$/.test(quantity)) return
    setRows((current) => current.map((row) => row.id === id ? { ...row, quantity } : row))
  }

  function removeRow(id: string) {
    setRows((current) => {
      const next = current.filter((row) => row.id !== id)
      return next.length ? next : [newRow()]
    })
  }

  async function savePurchase() {
    const items = rows.filter((row) => row.product && Number(row.quantity) > 0)
    if (!items.length) return
    setPending(true)
    setError('')
    setSavedReference('')
    setSavedTotal(undefined)
    try {
      const result = await post<{ data: { reference_number: string; total_amount?: string } }>('/purchases', {
        items: items.map((row) => ({ product_id: row.product!.id, quantity: Number(row.quantity) })),
      })
      setSavedReference(result.data.reference_number)
      setSavedTotal(result.data.total_amount)
      setRows([newRow()])
    } catch {
      setError('Could not save the purchase. Check the quantities and try again.')
    } finally {
      setPending(false)
    }
  }

  const totalCents = rows.reduce((total, row) => {
    if (!row.product || !Number(row.quantity)) return total
    return total + toCents(row.product.numerical_value ?? '0') * BigInt(Number(row.quantity))
  }, 0n)

  return (
    <div className="page-stack">
      <div className="page-heading-row"><h1>Purchase Entry</h1></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {savedReference && <p className="saved-reference" role="status">Purchase saved. Reference: {savedReference}{canViewCosts && savedTotal ? ` · Total: ${formatMoney(savedTotal)} (${encodeCostAmount(savedTotal)})` : ''}</p>}

      <div className="table-frame purchase-entry-frame">
        <table className="purchase-entry-table">
          <thead><tr>
            <th>QTY</th><th>BOX/PC</th><th>PRODUCTS</th>
            {canViewCosts && <th>UNIT COST</th>}
            <th>SELLING PRICE</th>{canViewCosts && <th>TOTAL AMOUNT</th>}<th></th>
          </tr></thead>
          <tbody>{rows.map((row) => {
            const rowTotal = row.product && Number(row.quantity)
              ? centsToDecimal(toCents(row.product.numerical_value ?? '0') * BigInt(Number(row.quantity)))
              : undefined
            return <tr key={row.id}>
              <td data-label="Quantity"><div className="quantity-control">
                <button className="quantity-stepper" type="button" aria-label="Decrease quantity" disabled={Number(row.quantity) <= 1} onClick={() => updateQuantity(row.id, String(Math.max(1, Number(row.quantity || 1) - 1)))}>−</button>
                <input
                  ref={(element) => { quantityRefs.current[row.id] = element }}
                  className="quantity-input numeric-cell"
                  aria-label="Quantity"
                  type="number"
                  min="1"
                  max="2147483647"
                  step="1"
                  value={row.quantity}
                  onChange={(event) => updateQuantity(row.id, event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      addRow()
                    }
                  }}
                />
                <button className="quantity-stepper" type="button" aria-label="Increase quantity" disabled={Number(row.quantity) >= 2147483647} onClick={() => updateQuantity(row.id, String(Math.min(2147483647, Number(row.quantity || 0) + 1)))}>+</button>
              </div></td>
              <td data-label="Unit" className="purchase-unit-cell">{row.product?.unit ?? <span className="purchase-cell-placeholder">—</span>}</td>
              <td data-label="Product" className="purchase-product-cell">{row.product ? <div className="purchase-selected-product"><strong>{row.product.product_name}</strong><button className="text-button" type="button" onClick={() => { setRows((current) => current.map((item) => item.id === row.id ? { ...item, product: null } : item)); requestAnimationFrame(() => searchRefs.current[row.id]?.focus()) }}>Change</button></div> : <SearchCell canViewCosts={canViewCosts} inputRef={(element) => { searchRefs.current[row.id] = element }} onSelect={(product) => selectProduct(row.id, product)} />}</td>
              {canViewCosts && <td data-label="Unit cost"><div className="encoded-cost-cell"><strong>{row.product?.unit_cost_code ?? ''}</strong><span>{row.product ? formatMoney(row.product.numerical_value) : ''}</span></div></td>}
              <td data-label="Selling price" className="numeric-cell">{row.product ? formatMoney(row.product.selling_price) : <span className="purchase-cell-placeholder">—</span>}</td>
              {canViewCosts && <td data-label="Total amount"><div className="encoded-cost-cell"><strong>{rowTotal ? encodeCostAmount(rowTotal) : ''}</strong><span>{rowTotal ? formatMoney(rowTotal) : ''}</span></div></td>}
              <td data-label="" className="purchase-remove-cell"><button className="text-button" type="button" aria-label="Remove row" onClick={() => removeRow(row.id)}>Remove row</button></td>
            </tr>
          })}</tbody>
        </table>
      </div>

      <p className="form-hint">Search by name, code, category, unit or price. Select a product, enter its quantity, then use “Add row” for another item.</p>

      <div className="purchase-entry-footer">
        <button className="secondary-button" type="button" onClick={addRow}>Add row</button>
        <div className="purchase-entry-actions">
          {canViewCosts && <div className="grand-total"><span>Grand total</span><strong>{formatMoney(centsToDecimal(totalCents))}</strong></div>}
          <button className="primary-button" type="button" disabled={pending || !rows.some((row) => row.product && Number(row.quantity) > 0)} onClick={() => void savePurchase()}>{pending ? 'Saving' : 'Save purchase'}</button>
        </div>
      </div>
    </div>
  )
}
