import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { api, post } from '../lib/api'
import { centsToDecimal, formatMoney, toCents } from '../lib/format'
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
}

function SearchCell({ onSelect, inputRef }: SearchCellProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Product[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const [searched, setSearched] = useState(false)

  useEffect(() => {
    const value = query.trim()
    if (!value) {
      const timer = window.setTimeout(() => { setResults([]); setSearched(false) }, 0)
      return () => window.clearTimeout(timer)
    }

    const timer = window.setTimeout(() => {
      api<{ data: Product[] }>(`/products/search?q=${encodeURIComponent(value)}`)
        .then(({ data }) => { setResults(data); setActiveIndex(0); setSearched(true) })
        .catch(() => { setResults([]); setSearched(true) })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [query])

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && results.length) {
      event.preventDefault()
      setActiveIndex((index) => Math.min(index + 1, results.length - 1))
    } else if (event.key === 'ArrowUp' && results.length) {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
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
        aria-expanded={results.length > 0}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={keyDown}
        placeholder="Search products"
      />
      {results.length > 0 && <div className="search-results" role="listbox">
        {results.map((product, index) => <button
          type="button"
          role="option"
          aria-selected={activeIndex === index}
          className={activeIndex === index ? 'search-result search-result-active' : 'search-result'}
          key={product.id}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onSelect(product)}
        >
          <span>{product.product_name}</span>
          <span className="search-result-meta">{product.category_name} · {product.unit_cost_code}</span>
        </button>)}
      </div>}
      {searched && results.length === 0 && <p className="search-empty">No products found. Try a product name or code.</p>}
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
      {savedReference && <p className="saved-reference" role="status">Purchase saved. Reference: {savedReference}{canViewCosts && savedTotal ? ` · Total: ${formatMoney(savedTotal)}` : ''}</p>}

      <div className="table-frame purchase-entry-frame">
        <table className="purchase-entry-table">
          <thead><tr>
            <th>QTY</th><th>UNIT</th><th>PRODUCT</th><th>PRODUCT CODE</th>
            {canViewCosts && <th>UNIT COST</th>}
            <th>SELLING PRICE</th>{canViewCosts && <th>TOTAL</th>}<th></th>
          </tr></thead>
          <tbody>{rows.map((row) => {
            const rowTotal = row.product && Number(row.quantity)
              ? centsToDecimal(toCents(row.product.numerical_value ?? '0') * BigInt(Number(row.quantity)))
              : undefined
            return <tr key={row.id}>
              <td><input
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
              /></td>
              <td>{row.product?.unit ?? ''}</td>
              <td>{row.product ? row.product.product_name : <SearchCell inputRef={(element) => { searchRefs.current[row.id] = element }} onSelect={(product) => selectProduct(row.id, product)} />}</td>
              <td>{row.product?.unit_cost_code ?? ''}</td>
              {canViewCosts && <td className="numeric-cell">{row.product ? formatMoney(row.product.numerical_value) : ''}</td>}
              <td className="numeric-cell">{row.product ? formatMoney(row.product.selling_price) : ''}</td>
              {canViewCosts && <td className="numeric-cell">{rowTotal ? formatMoney(rowTotal) : ''}</td>}
              <td><button className="text-button" type="button" aria-label="Remove product" onClick={() => removeRow(row.id)}>Remove</button></td>
            </tr>
          })}</tbody>
        </table>
      </div>

      <p className="form-hint">Search by product name or code. Select a product, enter its quantity, then use “Add row” for another item.</p>

      <div className="purchase-entry-footer">
        <button className="secondary-button" type="button" onClick={addRow}>Add row</button>
        {canViewCosts && <div className="grand-total"><span>Grand total</span><strong>{formatMoney(centsToDecimal(totalCents))}</strong></div>}
        <button className="primary-button" type="button" disabled={pending || !rows.some((row) => row.product && Number(row.quantity) > 0)} onClick={() => void savePurchase()}>{pending ? 'Saving' : 'Save purchase'}</button>
      </div>
    </div>
  )
}
