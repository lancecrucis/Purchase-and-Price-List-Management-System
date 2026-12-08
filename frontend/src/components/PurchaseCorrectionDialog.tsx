import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import { centsToDecimal, formatMoney, toCents } from '../lib/format'
import type { Product, PurchaseDetail } from '../lib/types'

type EditRow = {
  key: string
  productId: string
  name: string
  unit: string
  unitCost: string
  sellingPrice: string
  quantity: string
}

type Reason = 'wrong_product' | 'wrong_quantity' | 'item_added_or_removed' | 'other'
const reasons: Array<{ value: Reason; label: string }> = [
  { value: 'wrong_product', label: 'Wrong product' },
  { value: 'wrong_quantity', label: 'Wrong quantity' },
  { value: 'item_added_or_removed', label: 'Item added or removed' },
  { value: 'other', label: 'Other reason' },
]

export function PurchaseCorrectionDialog({ purchase, onClose, onSaved }: {
  purchase: PurchaseDetail
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [rows, setRows] = useState<EditRow[]>(() => purchase.items.map((item) => ({
    key: item.id,
    productId: item.product_id,
    name: item.product_name_snapshot,
    unit: item.unit_snapshot,
    unitCost: item.numerical_unit_cost_snapshot ?? '',
    sellingPrice: item.selling_price_snapshot,
    quantity: String(item.quantity),
  })))
  const [pickerKey, setPickerKey] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<Product[]>([])
  const [searching, setSearching] = useState(false)
  const [reason, setReason] = useState<Reason | ''>('')
  const [otherReason, setOtherReason] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (pickerKey === null) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setSearching(true)
      const path = search.trim()
        ? `/products/search?q=${encodeURIComponent(search.trim())}`
        : '/products?page=1&page_size=20'
      api<{ data: Product[] }>(path, { signal: controller.signal })
        .then((result) => setResults(result.data))
        .catch(() => { if (!controller.signal.aborted) setResults([]) })
        .finally(() => { if (!controller.signal.aborted) setSearching(false) })
    }, search.trim() ? 180 : 0)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [pickerKey, search])

  function chooseProduct(product: Product) {
    if (rows.some((row) => row.productId === product.id && row.key !== pickerKey)) {
      setError('That product is already on this receipt.')
      return
    }
    const original = purchase.items.find((item) => item.product_id === product.id)
    const selected: EditRow = {
      key: pickerKey === 'new' ? crypto.randomUUID() : pickerKey!,
      productId: product.id,
      name: original?.product_name_snapshot ?? product.product_name,
      unit: original?.unit_snapshot ?? product.unit,
      unitCost: original?.numerical_unit_cost_snapshot ?? product.numerical_value ?? '',
      sellingPrice: original?.selling_price_snapshot ?? product.selling_price,
      quantity: pickerKey === 'new' ? '1' : rows.find((row) => row.key === pickerKey)?.quantity ?? '1',
    }
    setRows((current) => pickerKey === 'new'
      ? [...current, selected]
      : current.map((row) => row.key === pickerKey ? selected : row))
    setPickerKey(null)
    setSearch('')
    setError('')
  }

  const validRows = rows.length > 0 && rows.every((row) =>
    row.unitCost && /^[1-9]\d*$/.test(row.quantity) && Number(row.quantity) <= 2147483647,
  )
  const previewCents = validRows
    ? rows.reduce((sum, row) => sum + toCents(row.unitCost) * BigInt(row.quantity), 0n)
    : null
  const unchanged = rows.length === purchase.items.length && rows.every((row, index) =>
    row.productId === purchase.items[index].product_id && Number(row.quantity) === purchase.items[index].quantity,
  )

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!validRows || unchanged || !reason || (reason === 'other' && !otherReason.trim())) return
    setPending(true)
    setError('')
    try {
      await api(`/purchases/${purchase.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          expected_revision: purchase.revision,
          items: rows.map((row) => ({ product_id: row.productId, quantity: Number(row.quantity) })),
          reason,
          ...(reason === 'other' ? { other_reason: otherReason.trim() } : {}),
        }),
      })
      await onSaved()
    } catch (saveError) {
      setError(saveError instanceof ApiError ? saveError.message : 'Could not save the correction. Try again.')
    } finally {
      setPending(false)
    }
  }

  return <div className="modal-backdrop correction-backdrop">
    <form className="editor-panel modal-panel correction-dialog" role="dialog" aria-modal="true" aria-labelledby="correction-title" onSubmit={(event) => void save(event)}>
      <div><h2 id="correction-title">Edit receipt {purchase.reference_number}</h2><p className="form-hint">The original receipt and reason will stay in the correction history.</p></div>
      <div className="correction-items">
        {rows.map((row) => <div className="correction-item" key={row.key}>
          <div className="correction-item-product"><strong>{row.name}</strong><span className="form-hint">{row.unit} · Unit cost {formatMoney(row.unitCost)}</span></div>
          <label>Quantity<input type="number" min="1" max="2147483647" step="1" required value={row.quantity} onChange={(event) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, quantity: event.target.value } : item))} /></label>
          <button className="secondary-button" type="button" disabled={pending} onClick={() => { setPickerKey(row.key); setSearch('') }}>Change product</button>
          <button className="secondary-button" type="button" disabled={pending || rows.length === 1} onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}>Remove</button>
        </div>)}
      </div>
      <button className="secondary-button correction-add" type="button" disabled={pending || rows.length >= 100} onClick={() => { setPickerKey('new'); setSearch('') }}>Add product</button>
      {pickerKey !== null && <div className="correction-picker">
        <label>Find a product<input autoFocus type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search product name or code" /></label>
        <div className="correction-picker-results">
          {results.map((product) => <button type="button" key={product.id} onClick={() => chooseProduct(product)}>{product.product_name}<span>{product.category_name} · {product.unit} · {formatMoney(product.numerical_value)}</span></button>)}
          {searching && <p className="form-hint">Searching…</p>}
          {!searching && results.length === 0 && <p className="form-hint">No products found.</p>}
        </div>
        <button className="text-button" type="button" onClick={() => setPickerKey(null)}>Cancel product selection</button>
      </div>}
      <fieldset className="correction-reasons"><legend>Reason for correction</legend>
        {reasons.map((option) => <label key={option.value}><input type="radio" name="correction-reason" value={option.value} checked={reason === option.value} onChange={() => setReason(option.value)} required />{option.label}</label>)}
      </fieldset>
      {reason === 'other' && <label className="correction-other">Describe the reason<textarea required maxLength={500} value={otherReason} onChange={(event) => setOtherReason(event.target.value)} /></label>}
      <div className="correction-review"><span>Original total <strong>{formatMoney(purchase.total_amount)}</strong></span><span>Corrected total <strong>{previewCents === null ? '—' : formatMoney(centsToDecimal(previewCents))}</strong></span></div>
      {unchanged && <p className="form-hint">Change a product or quantity to save a correction.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="button-row"><button className="primary-button" type="submit" disabled={pending || !validRows || unchanged || !reason || (reason === 'other' && !otherReason.trim())}>{pending ? 'Saving…' : 'Save correction'}</button><button className="secondary-button" type="button" disabled={pending} onClick={onClose}>Cancel</button></div>
    </form>
  </div>
}
