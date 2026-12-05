import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Pagination } from '../components/Pagination'
import { api, post, put, remove } from '../lib/api'
import type { PageResult, StaffUser } from '../lib/types'

type UserForm = {
  username: string
  code_name: string
  password: string
  can_view_costs: boolean
}

const emptyForm: UserForm = { username: '', code_name: '', password: '', can_view_costs: false }

export function UsersPage() {
  const [result, setResult] = useState<PageResult<StaffUser> | null>(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<StaffUser | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<UserForm>(emptyForm)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const loadUsers = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), page_size: '25', search: debouncedSearch })
    setResult(await api<PageResult<StaffUser>>(`/users?${params}`))
  }, [page, debouncedSearch])

  useEffect(() => {
    const timer = window.setTimeout(() => loadUsers().catch(() => setError('Unable to load users.')), 0)
    return () => window.clearTimeout(timer)
  }, [loadUsers])

  function startEdit(user?: StaffUser) {
    setEditing(user ?? null)
    setShowForm(true)
    setForm(user ? {
      username: user.username,
      code_name: user.code_name,
      password: '',
      can_view_costs: user.can_view_costs,
    } : emptyForm)
    setError('')
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      if (editing) {
        const { password, ...fields } = form
        await put(`/users/${editing.id}`, password ? { ...fields, password } : fields)
      } else {
        await post('/users', form)
      }
      setEditing(null)
      setShowForm(false)
      setForm(emptyForm)
      await loadUsers()
    } catch {
      setError('Unable to save user.')
    } finally {
      setPending(false)
    }
  }

  async function deactivate(user: StaffUser) {
    if (!window.confirm('Deactivate this user?')) return
    try {
      await remove(`/users/${user.id}`)
      await loadUsers()
    } catch {
      setError('Unable to deactivate user.')
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row"><h1>Users</h1><button className="primary-button" type="button" onClick={() => startEdit()}>Add staff</button></div>
      <label className="search-field"><span className="visually-hidden">Search</span><input placeholder="Search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}

      {showForm && <form className="editor-panel" onSubmit={(event) => void save(event)}>
        <h2>{editing ? 'Edit staff' : 'Add staff'}</h2>
        <div className="form-grid">
          <label>Username<input required value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} /></label>
          <label>Code name<input required value={form.code_name} onChange={(event) => setForm({ ...form, code_name: event.target.value })} /></label>
          <label>Password<input type="password" autoComplete="new-password" required={!editing} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
          <label className="checkbox-label"><input type="checkbox" checked={form.can_view_costs} onChange={(event) => setForm({ ...form, can_view_costs: event.target.checked})} />Can view costs</label>
        </div>
        <div className="button-row"><button className="primary-button" disabled={pending} type="submit">Save</button><button className="secondary-button" type="button" onClick={() => { setShowForm(false); setEditing(null) }}>Close</button></div>
      </form>}

      <div className="table-frame"><table>
        <thead><tr><th>Username</th><th>Code name</th><th>Costs</th><th>Status</th><th></th></tr></thead>
        <tbody>{result?.data.map((user) => <tr key={user.id}>
          <td>{user.username}</td><td>{user.code_name}</td><td>{user.can_view_costs ? 'On' : 'Off'}</td><td>{user.is_active ? 'Active' : 'Inactive'}</td>
          <td><div className="button-row compact"><button className="text-button" type="button" onClick={() => startEdit(user)}>Edit</button>{user.is_active && <button className="text-button" type="button" onClick={() => void deactivate(user)}>Deactivate</button>}</div></td>
        </tr>)}</tbody>
      </table></div>
      {result && <Pagination page={result.page} pageSize={result.page_size} total={result.total} onPageChange={setPage} />}
    </div>
  )
}