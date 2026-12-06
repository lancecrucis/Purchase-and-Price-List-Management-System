import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Pagination } from '../components/Pagination'
import { SortSelect } from '../components/SortSelect'
import { api, post, put, remove } from '../lib/api'
import { downloadAllPages } from '../lib/csv'
import { formatMoney } from '../lib/format'
import { encodeCostAmount } from '../lib/cost-code'
import type { Category, CostCode, PageResult, Product, User } from '../lib/types'

type Tab = 'Products' | 'Categories' | 'Product Costs' | 'Code Mapping'
type ProductFormValue = {
  product_name: string
  category_id: string
  unit: string
  numerical_value: string
  selling_price: string
}

const emptyProduct: ProductFormValue = {
  product_name: '', category_id: '', unit: '', numerical_value: '', selling_price: '',
}

export function PriceListPage({ user }: { user: User }) {
  const admin = user.role === 'admin'
  const [tab, setTab] = useState<Tab>('Products')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [sortBy, setSortBy] = useState('recent')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc')
  const [products, setProducts] = useState<PageResult<Product> | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [costCodes, setCostCodes] = useState<CostCode[]>([])
  const [digitMapping, setDigitMapping] = useState<Array<{ digit: number; letter: string }>>([])
  const [confirmMapping, setConfirmMapping] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [showProductForm, setShowProductForm] = useState(false)
  const [productForm, setProductForm] = useState<ProductFormValue>(emptyProduct)
  const [entityForm, setEntityForm] = useState<{ id?: string; name?: string; code?: string; numerical_value?: string } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [debouncedSearch, setDebouncedSearch] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const loadProducts = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), page_size: '25', search: debouncedSearch, sort_by: sortBy, sort_direction: sortDirection })
    const result = await api<PageResult<Product>>(`/products?${params}`)
    setProducts(result)
  }, [page, debouncedSearch, sortBy, sortDirection])

  function changeSort(field: string) {
    const [nextField, nextDirection] = field.split(':')
    setSortBy(nextField)
    setSortDirection(nextDirection as 'asc' | 'desc')
    setPage(1)
  }

  function changeTab(item: Tab) {
    setTab(item)
    setPage(1)
    setError('')
    if (item === 'Products') { setSortBy('recent'); setSortDirection('desc') }
    if (item === 'Product Costs') { setSortBy('unit_cost'); setSortDirection('asc') }
  }

  const loadAdminLists = useCallback(async () => {
    if (!admin) return
    const [categoryResult, costResult, mappingResult] = await Promise.all([
      api<{ data: Category[] }>('/categories'),
      api<{ data: CostCode[] }>('/cost-codes'),
      api<{ data: Array<{ digit: number; letter: string }> }>('/cost-code-mapping'),
    ])
    setCategories(categoryResult.data)
    setCostCodes(costResult.data)
    setDigitMapping(mappingResult.data)
  }, [admin])

  useEffect(() => {
    const timer = window.setTimeout(() => loadProducts().catch(() => setError('Unable to load products.')), 0)
    return () => window.clearTimeout(timer)
  }, [loadProducts])

  useEffect(() => {
    const timer = window.setTimeout(() => loadAdminLists().catch(() => setError('Unable to load price list.')), 0)
    return () => window.clearTimeout(timer)
  }, [loadAdminLists])

  const filteredCategories = useMemo(
    () => categories.filter((category) => category.name.toLowerCase().includes(debouncedSearch.toLowerCase())),
    [categories, debouncedSearch],
  )
  const filteredCodes = useMemo(
    () => costCodes.filter((code) => code.code.toLowerCase().includes(debouncedSearch.toLowerCase())),
    [costCodes, debouncedSearch],
  )
  const sortedCategories = useMemo(() => [...filteredCategories].sort((a, b) => (a.name.localeCompare(b.name) * (sortDirection === 'asc' ? 1 : -1))), [filteredCategories, sortDirection])
  const sortedCodes = useMemo(() => [...filteredCodes].sort((a, b) => {
    const comparison = sortBy === 'unit_cost' ? Number(a.numerical_value) - Number(b.numerical_value) : a.code.localeCompare(b.code)
    return comparison * (sortDirection === 'asc' ? 1 : -1)
  }), [filteredCodes, sortBy, sortDirection])
  const pageSize = 25
  const categoryPageCount = Math.max(1, Math.ceil(filteredCategories.length / pageSize))
  const codePageCount = Math.max(1, Math.ceil(filteredCodes.length / pageSize))

  function startProductEdit(product?: Product) {
    setEditingProduct(product ?? null)
    setShowProductForm(true)
    setProductForm(product ? {
      product_name: product.product_name,
      category_id: product.category_id,
      unit: product.unit,
      numerical_value: product.numerical_value ?? '',
      selling_price: product.selling_price,
    } : emptyProduct)
    setError('')
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (editingProduct) await put(`/products/${editingProduct.id}`, productForm)
      else await post('/products', productForm)
      setEditingProduct(null)
      setShowProductForm(false)
      setProductForm(emptyProduct)
      await loadProducts()
    } catch {
      setError('Could not save the product. Check that all required fields are filled in and the price uses numbers, then try again.')
    } finally {
      setBusy(false)
    }
  }

  async function archiveProduct(product: Product) {
    if (!window.confirm('Delete this product?')) return
    try {
      await remove(`/products/${product.id}`)
      await loadProducts()
    } catch {
      setError('Unable to delete product.')
    }
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!entityForm?.name) return
    setBusy(true)
    setError('')
    try {
      if (entityForm.id) await put(`/categories/${entityForm.id}`, { name: entityForm.name })
      else await post('/categories', { name: entityForm.name })
      setEntityForm(null)
      await loadAdminLists()
    } catch {
      setError('Could not save the category. Check the name and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function saveCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!entityForm?.numerical_value) return
    setBusy(true)
    setError('')
    try {
      const value = { numerical_value: entityForm.numerical_value }
      if (entityForm.id) await put(`/cost-codes/${entityForm.id}`, value)
      else await post('/cost-codes', value)
      setEntityForm(null)
      await loadAdminLists()
    } catch {
      setError('Could not save the product cost. Check the code and amount, then try again.')
    } finally {
      setBusy(false)
    }
  }

  async function saveDigitMapping(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setConfirmMapping(true)
  }

  async function applyDigitMapping() {
    setBusy(true)
    setError('')
    try {
      const result = await put<{ data: Array<{ digit: number; letter: string }> }>('/cost-code-mapping', { mapping: digitMapping })
      setDigitMapping(result.data)
      setConfirmMapping(false)
      await Promise.all([loadAdminLists(), loadProducts()])
    } catch {
      setError('Could not save the mapping. Use one different letter for each digit.')
    } finally {
      setBusy(false)
    }
  }

  async function deleteEntity(kind: 'categories' | 'cost-codes', id: string) {
    if (!window.confirm('Delete this record?')) return
    try {
      await remove(`/${kind}/${id}`)
      await loadAdminLists()
    } catch {
      setError('Unable to delete record.')
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <h1>Price List</h1>
        {tab === 'Products' && admin && <button className="primary-button" type="button" onClick={() => startProductEdit()}>Add product</button>}
        {tab === 'Categories' && admin && <button className="primary-button" type="button" onClick={() => setEntityForm({ name: '' })}>Add category</button>}
      </div>

      <div className="tab-row" role="tablist" aria-label="Price list sections">
        {(['Products', ...(admin ? ['Categories', 'Product Costs', 'Code Mapping'] : [])] as Tab[]).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            className={`tab-button${tab === item ? ' tab-button-active' : ''}`}
            onClick={() => changeTab(item)}
          >{item}</button>
        ))}
      </div>

      <label className="search-field">
        <span className="visually-hidden">Search</span>
        <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder={tab === 'Products' ? `Search name, category, unit or price${admin ? ', cost code' : ''}` : 'Search'} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}

      {tab === 'Products' && <>
        <div className="table-tools"><span>{products?.total ?? 0} products</span><SortSelect value={`${sortBy}:${sortDirection}`} options={[{value:'recent:desc',label:'Recent first'},{value:'product:asc',label:'Product name A–Z'},{value:'product:desc',label:'Product name Z–A'},{value:'selling_price:asc',label:'Price: low to high'},{value:'selling_price:desc',label:'Price: high to low'}]} onChange={changeSort}/><button className="secondary-button" type="button" onClick={() => void downloadAllPages<Product>(`/products?search=${encodeURIComponent(debouncedSearch)}&sort_by=${sortBy}&sort_direction=${sortDirection}`, 'products.csv', [
          { label: 'Product', value: (row) => row.product_name }, { label: 'Category', value: (row) => row.category_name }, { label: 'Unit', value: (row) => row.unit }, ...(admin ? [{ label: 'Cost code', value: (row: Product) => row.unit_cost_code ?? '' }] : []), { label: 'Selling price', value: (row) => row.selling_price }, ...(admin ? [{ label: 'Unit cost', value: (row: Product) => row.numerical_value ?? '' }] : []),
        ])}>Export CSV</button></div>
        {showProductForm && admin ? (
          <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setShowProductForm(false) }}>
          <form className="editor-panel modal-panel" role="dialog" aria-modal="true" aria-labelledby="product-form-title" onSubmit={(event) => void saveProduct(event)}>
            <h2 id="product-form-title">{editingProduct ? 'Edit product' : 'Add product'}</h2>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="form-grid">
              <label>Product<input required value={productForm.product_name} onChange={(event) => setProductForm({ ...productForm, product_name: event.target.value })} /></label>
              <label>Category<select required value={productForm.category_id} onChange={(event) => setProductForm({ ...productForm, category_id: event.target.value })}><option value=""></option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
              <label>Unit<select required value={['kg', 'pack', 'bottle', 'piece'].includes(productForm.unit.toLowerCase()) ? productForm.unit.toLowerCase() : productForm.unit ? 'custom' : ''} onChange={(event) => setProductForm({ ...productForm, unit: event.target.value === 'custom' ? '' : event.target.value })}><option value="">Choose unit</option><option value="kg">kg</option><option value="pack">pack</option><option value="bottle">bottle</option><option value="piece">piece</option><option value="custom">Other (type your own)</option></select>{(!['kg', 'pack', 'bottle', 'piece'].includes(productForm.unit.toLowerCase())) && <input required maxLength={40} aria-label="Custom unit" placeholder="Type a unit, e.g. box" value={productForm.unit} onChange={(event) => setProductForm({ ...productForm, unit: event.target.value })} />}</label>
              <label>Unit cost<input required inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={productForm.numerical_value} onChange={(event) => setProductForm({ ...productForm, numerical_value: event.target.value })} /><span className="form-hint">Product code: <strong>{encodeCostAmount(productForm.numerical_value, digitMapping.map((row) => row.letter)) || 'Enter a cost to preview'}</strong></span></label>
              <label>Selling price<input required inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={productForm.selling_price} onChange={(event) => setProductForm({ ...productForm, selling_price: event.target.value })} /></label>
            </div>
            <div className="button-row"><button className="primary-button" disabled={busy} type="submit">Save</button><button className="secondary-button" type="button" onClick={() => { setShowProductForm(false); setEditingProduct(null) }}>Close</button></div>
          </form>
          </div>
        ) : null}
        <div className="table-frame">
          <table>
            <thead><tr><th>Product</th><th>Category</th><th>Unit</th>{admin && <th>Cost code</th>}<th className="numeric-cell">Selling price</th>{admin && <th className="numeric-cell">Unit cost</th>}{admin && <th className="price-actions-heading">Actions</th>}</tr></thead>
            <tbody>{products?.data.map((product) => <tr key={product.id}>
              <td>{product.product_name}</td><td>{product.category_name}</td><td>{product.unit}</td>{admin && <td>{product.unit_cost_code}</td>}
              <td className="numeric-cell">{formatMoney(product.selling_price)}</td>
              {admin && <td className="numeric-cell">{formatMoney(product.numerical_value ?? '')}</td>}
              {admin && <td className="price-actions-cell"><div className="button-row compact"><button className="text-button" type="button" onClick={() => startProductEdit(product)}>Edit</button><button className="text-button" type="button" onClick={() => void archiveProduct(product)}>Delete</button></div></td>}
            </tr>)}</tbody>
          </table>
        </div>
        {products?.data.length === 0 && <p className="analytics-muted">{debouncedSearch ? `No products match your search. Try another ${admin ? 'name or cost code' : 'name, category, unit or price'}.` : admin ? 'No products yet. Select “Add product” to create your first one.' : 'No products have been added yet. Ask an administrator to add products.'}</p>}
        {products && <Pagination page={products.page} pageSize={products.page_size} total={products.total} onPageChange={setPage} />}
      </>}

      {tab === 'Categories' && admin && <>
        {entityForm && 'name' in entityForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setEntityForm(null) }}><form className="editor-panel narrow-editor modal-panel" role="dialog" aria-modal="true" aria-labelledby="category-form-title" onSubmit={(event) => void saveCategory(event)}><h2 id="category-form-title">{entityForm.id ? 'Edit category' : 'Add category'}</h2>{error && <p className="form-error" role="alert">{error}</p>}<label>Category<input autoFocus required value={entityForm.name ?? ''} onChange={(event) => setEntityForm({ ...entityForm, name: event.target.value })} /></label><div className="button-row"><button className="primary-button" type="submit" disabled={busy}>Save</button><button className="secondary-button" type="button" onClick={() => setEntityForm(null)}>Cancel</button></div></form></div>}
        <div className="table-tools"><span>{filteredCategories.length} categories</span><SortSelect value={`category:${sortDirection}`} options={[{value:'category:asc',label:'Category A–Z'},{value:'category:desc',label:'Category Z–A'}]} onChange={changeSort}/></div><div className="table-frame"><table><thead><tr><th>Category</th><th>Actions</th></tr></thead><tbody>{sortedCategories.slice((page - 1) * pageSize, page * pageSize).map((category) => <tr key={category.id}><td>{category.name}</td><td><div className="button-row compact"><button className="text-button" type="button" onClick={() => setEntityForm({ id: category.id, name: category.name })}>Edit</button><button className="text-button" type="button" onClick={() => void deleteEntity('categories', category.id)}>Delete</button></div></td></tr>)}</tbody></table></div>
        {categoryPageCount > 1 && <Pagination page={page} pageSize={pageSize} total={filteredCategories.length} onPageChange={setPage} />}
      </>}

      {tab === 'Product Costs' && admin && <>
        {entityForm && 'code' in entityForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setEntityForm(null) }}><form className="editor-panel narrow-editor modal-panel" role="dialog" aria-modal="true" aria-labelledby="cost-form-title" onSubmit={(event) => void saveCode(event)}><h2 id="cost-form-title">{entityForm.id ? 'Edit product cost' : 'Add product cost'}</h2>{error && <p className="form-error" role="alert">{error}</p>}<label>Unit cost amount<input autoFocus required inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={entityForm.numerical_value ?? ''} onChange={(event) => setEntityForm({ ...entityForm, numerical_value: event.target.value })} /></label><p className="form-hint">Letter code: <strong>{encodeCostAmount(entityForm.numerical_value) || 'Enter a cost to preview'}</strong></p><div className="button-row"><button className="primary-button" type="submit" disabled={busy}>Save</button><button className="secondary-button" type="button" onClick={() => setEntityForm(null)}>Cancel</button></div></form></div>}
        <div className="table-tools"><span>{filteredCodes.length} product costs</span><SortSelect value={`${sortBy}:${sortDirection}`} options={[{value:'code:asc',label:'Product code A–Z'},{value:'code:desc',label:'Product code Z–A'},{value:'unit_cost:asc',label:'Unit cost: low to high'},{value:'unit_cost:desc',label:'Unit cost: high to low'}]} onChange={changeSort}/></div><div className="table-frame"><table><thead><tr><th>Product code</th><th className="numeric-cell">Unit cost</th><th>Actions</th></tr></thead><tbody>{sortedCodes.slice((page - 1) * pageSize, page * pageSize).map((code) => <tr key={code.id}><td>{code.code}</td><td className="numeric-cell">{formatMoney(code.numerical_value)}</td><td><div className="button-row compact"><button className="text-button" type="button" onClick={() => setEntityForm({ id: code.id, code: code.code, numerical_value: code.numerical_value })}>Edit</button><button className="text-button" type="button" onClick={() => void deleteEntity('cost-codes', code.id)}>Delete</button></div></td></tr>)}</tbody></table></div>
        {codePageCount > 1 && <Pagination page={page} pageSize={pageSize} total={filteredCodes.length} onPageChange={setPage} />}
      </>}

      {tab === 'Code Mapping' && admin && <form className="editor-panel" onSubmit={(event) => void saveDigitMapping(event)}>
        <div><h2>Product code mapping</h2><p className="form-hint">Choose which letter represents each number. Existing product codes update when you save.</p></div>
        <div className="digit-mapping-list">{digitMapping.map((row, index) => <label key={row.digit}><span>{row.digit}</span><span>maps to</span><input required aria-label={`Letter for number ${row.digit}`} maxLength={1} pattern="[A-Za-z]" value={row.letter} onChange={(event) => setDigitMapping((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, letter: event.target.value.toUpperCase() } : item))} /></label>)}</div>
        <p className="form-hint">The decimal point is encoded as a hyphen. Example: 80.50 → {encodeCostAmount('80.50', digitMapping.map((row) => row.letter))}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="button-row"><button className="primary-button" type="submit" disabled={busy}>Save mapping</button></div>
      </form>}
      {confirmMapping && <div className="modal-backdrop"><section className="editor-panel modal-panel confirm-panel" role="alertdialog" aria-modal="true" aria-labelledby="mapping-confirm-title"><h2 id="mapping-confirm-title">Update product codes?</h2><p>Saving this mapping will automatically update existing product and purchase codes. Continue?</p><div className="button-row"><button className="primary-button" type="button" disabled={busy} onClick={() => void applyDigitMapping()}>Confirm and update</button><button className="secondary-button" type="button" disabled={busy} onClick={() => setConfirmMapping(false)}>Cancel</button></div></section></div>}
    </div>
  )
}
