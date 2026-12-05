import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Pagination } from '../components/Pagination'
import { api, post, put, remove } from '../lib/api'
import { formatMoney } from '../lib/format'
import type { Category, CostCode, PageResult, Product, User } from '../lib/types'

type Tab = 'Products' | 'Categories' | 'Cost Codes'
type ProductFormValue = {
  product_name: string
  category_id: string
  unit: string
  unit_cost_code_id: string
  selling_price: string
}

const emptyProduct: ProductFormValue = {
  product_name: '', category_id: '', unit: '', unit_cost_code_id: '', selling_price: '',
}

export function PriceListPage({ user }: { user: User }) {
  const admin = user.role === 'admin'
  const [tab, setTab] = useState<Tab>('Products')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [products, setProducts] = useState<PageResult<Product> | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [costCodes, setCostCodes] = useState<CostCode[]>([])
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
    const params = new URLSearchParams({ page: String(page), page_size: '25', search: debouncedSearch })
    const result = await api<PageResult<Product>>(`/products?${params}`)
    setProducts(result)
  }, [page, debouncedSearch])

  const loadAdminLists = useCallback(async () => {
    if (!admin) return
    const [categoryResult, costResult] = await Promise.all([
      api<{ data: Category[] }>('/categories'),
      api<{ data: CostCode[] }>('/cost-codes'),
    ])
    setCategories(categoryResult.data)
    setCostCodes(costResult.data)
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
      unit_cost_code_id: product.unit_cost_code_id,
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
      setError('Unable to save product.')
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
      setError('Unable to save category.')
    } finally {
      setBusy(false)
    }
  }

  async function saveCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!entityForm?.code || !entityForm.numerical_value) return
    setBusy(true)
    setError('')
    try {
      const value = { code: entityForm.code, numerical_value: entityForm.numerical_value }
      if (entityForm.id) await put(`/cost-codes/${entityForm.id}`, value)
      else await post('/cost-codes', value)
      setEntityForm(null)
      await loadAdminLists()
    } catch {
      setError('Unable to save cost code.')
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
        {tab === 'Cost Codes' && admin && <button className="primary-button" type="button" onClick={() => setEntityForm({ code: '', numerical_value: '' })}>Add cost code</button>}
      </div>

      <div className="tab-row" role="tablist" aria-label="Price list sections">
        {(['Products', ...(admin ? ['Categories', 'Cost Codes'] : [])] as Tab[]).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            className={`tab-button${tab === item ? ' tab-button-active' : ''}`}
            onClick={() => { setTab(item); setPage(1); setError('') }}
          >{item}</button>
        ))}
      </div>

      <label className="search-field">
        <span className="visually-hidden">Search</span>
        <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search" />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}

      {tab === 'Products' && <>
        {showProductForm && admin ? (
          <form className="editor-panel" onSubmit={(event) => void saveProduct(event)}>
            <h2>{editingProduct ? 'Edit product' : 'Add product'}</h2>
            <div className="form-grid">
              <label>Product<input required value={productForm.product_name} onChange={(event) => setProductForm({ ...productForm, product_name: event.target.value })} /></label>
              <label>Category<select required value={productForm.category_id} onChange={(event) => setProductForm({ ...productForm, category_id: event.target.value })}><option value=""></option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
              <label>Unit<input required value={productForm.unit} onChange={(event) => setProductForm({ ...productForm, unit: event.target.value })} /></label>
              <label>Cost code<select required value={productForm.unit_cost_code_id} onChange={(event) => setProductForm({ ...productForm, unit_cost_code_id: event.target.value })}><option value=""></option>{costCodes.map((code) => <option key={code.id} value={code.id}>{code.code}</option>)}</select></label>
              <label>Selling price<input required inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={productForm.selling_price} onChange={(event) => setProductForm({ ...productForm, selling_price: event.target.value })} /></label>
            </div>
            <div className="button-row"><button className="primary-button" disabled={busy} type="submit">Save</button><button className="secondary-button" type="button" onClick={() => { setShowProductForm(false); setEditingProduct(null) }}>Close</button></div>
          </form>
        ) : null}
        <div className="table-frame">
          <table>
            <thead><tr><th>Product</th><th>Category</th><th>Unit</th><th>Code</th><th>Selling price</th>{user.can_view_costs && <th>Unit cost</th>}{admin && <th></th>}</tr></thead>
            <tbody>{products?.data.map((product) => <tr key={product.id}>
              <td>{product.product_name}</td><td>{product.category_name}</td><td>{product.unit}</td><td>{product.unit_cost_code}</td>
              <td className="numeric-cell">{formatMoney(product.selling_price)}</td>
              {user.can_view_costs && <td className="numeric-cell">{formatMoney(product.numerical_value)}</td>}
              {admin && <td><div className="button-row compact"><button className="text-button" type="button" onClick={() => startProductEdit(product)}>Edit</button><button className="text-button" type="button" onClick={() => void archiveProduct(product)}>Delete</button></div></td>}
            </tr>)}</tbody>
          </table>
        </div>
        {products && <Pagination page={products.page} pageSize={products.page_size} total={products.total} onPageChange={setPage} />}
      </>}

      {tab === 'Categories' && admin && <>
        {entityForm && 'name' in entityForm && <form className="editor-panel narrow-editor" onSubmit={(event) => void saveCategory(event)}><h2>{entityForm.id ? 'Edit category' : 'Add category'}</h2><label>Category<input required value={entityForm.name ?? ''} onChange={(event) => setEntityForm({ ...entityForm, name: event.target.value })} /></label><div className="button-row"><button className="primary-button" type="submit" disabled={busy}>Save</button><button className="secondary-button" type="button" onClick={() => setEntityForm(null)}>Close</button></div></form>}
        <div className="table-frame"><table><thead><tr><th>Category</th><th></th></tr></thead><tbody>{filteredCategories.slice((page - 1) * pageSize, page * pageSize).map((category) => <tr key={category.id}><td>{category.name}</td><td><div className="button-row compact"><button className="text-button" type="button" onClick={() => setEntityForm({ id: category.id, name: category.name })}>Edit</button><button className="text-button" type="button" onClick={() => void deleteEntity('categories', category.id)}>Delete</button></div></td></tr>)}</tbody></table></div>
        {categoryPageCount > 1 && <Pagination page={page} pageSize={pageSize} total={filteredCategories.length} onPageChange={setPage} />}
      </>}

      {tab === 'Cost Codes' && admin && <>
        {entityForm && 'code' in entityForm && <form className="editor-panel narrow-editor" onSubmit={(event) => void saveCode(event)}><h2>{entityForm.id ? 'Edit cost code' : 'Add cost code'}</h2><label>Code<input required value={entityForm.code ?? ''} onChange={(event) => setEntityForm({ ...entityForm, code: event.target.value })} /></label><label>Numerical value<input required inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={entityForm.numerical_value ?? ''} onChange={(event) => setEntityForm({ ...entityForm, numerical_value: event.target.value })} /></label><div className="button-row"><button className="primary-button" type="submit" disabled={busy}>Save</button><button className="secondary-button" type="button" onClick={() => setEntityForm(null)}>Close</button></div></form>}
        <div className="table-frame"><table><thead><tr><th>Code</th><th>Numerical value</th><th></th></tr></thead><tbody>{filteredCodes.slice((page - 1) * pageSize, page * pageSize).map((code) => <tr key={code.id}><td>{code.code}</td><td className="numeric-cell">{formatMoney(code.numerical_value)}</td><td><div className="button-row compact"><button className="text-button" type="button" onClick={() => setEntityForm({ id: code.id, code: code.code, numerical_value: code.numerical_value })}>Edit</button><button className="text-button" type="button" onClick={() => void deleteEntity('cost-codes', code.id)}>Delete</button></div></td></tr>)}</tbody></table></div>
        {codePageCount > 1 && <Pagination page={page} pageSize={pageSize} total={filteredCodes.length} onPageChange={setPage} />}
      </>}
    </div>
  )
}
