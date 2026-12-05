import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Pagination } from '../components/Pagination'
import { ApiError, api, post, put, remove } from '../lib/api'
import { downloadAllPages } from '../lib/csv'
import type { PageResult, StaffUser } from '../lib/types'

type UserForm = {
  username: string
  full_name: string
  email: string
  phone_number: string
  password: string
  can_view_costs: boolean
}

const emptyForm: UserForm = { username: '', full_name: '', email: '', phone_number: '', password: '', can_view_costs: false }

export function UsersPage() {
  const [result, setResult] = useState<PageResult<StaffUser> | null>(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<StaffUser | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<UserForm>(emptyForm)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [statusPendingId, setStatusPendingId] = useState<string | null>(null)
  const [staffToDeactivate, setStaffToDeactivate] = useState<StaffUser | null>(null)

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
      full_name: user.full_name,
      email: user.email ?? '',
      phone_number: user.phone_number ?? '',
      password: '',
      can_view_costs: user.can_view_costs,
    } : emptyForm)
    setShowPassword(false)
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
      try {
        await loadUsers()
      } catch {
        setError('User saved, but the list could not refresh. Reload the page to see the change.')
      }
    } catch (saveError) {
      if (saveError instanceof ApiError && saveError.code === 'CONFLICT') {
        setError('That username is already in use. Choose another username.')
      } else if (saveError instanceof ApiError && saveError.code === 'INVALID_INPUT') {
        setError('Check the fields. Passwords must be at least 12 characters.')
      } else if (saveError instanceof TypeError) {
        setError('Could not connect to the server. Check your connection and try again.')
      } else {
        setError('Unable to save user. Please check the details and try again.')
      }
    } finally {
      setPending(false)
    }
  }

  async function toggleStatus(user: StaffUser) {
    if (user.is_active) {
      setStaffToDeactivate(user)
      return
    }
    await updateStatus(user, true)
  }

  async function updateStatus(user: StaffUser, active: boolean) {
    setStatusPendingId(user.id)
    setError('')
    try {
      if (active) await put(`/users/${user.id}`, { is_active: true })
      else await remove(`/users/${user.id}`)
      await loadUsers()
      setStaffToDeactivate(null)
    } catch {
      setError(`Unable to ${active ? 'reactivate' : 'deactivate'} staff member. Try again.`)
    } finally {
      setStatusPendingId(null)
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row"><h1>Users</h1><button className="primary-button" type="button" onClick={() => startEdit()}>Add staff</button></div>
      <label className="search-field"><span className="visually-hidden">Search</span><input placeholder="Search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /></label>
      {error && !showForm && <p className="form-error" role="alert">{error}</p>}

      {showForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !pending) setShowForm(false) }}><form className="editor-panel modal-panel" role="dialog" aria-modal="true" aria-labelledby="staff-form-title" onSubmit={(event) => void save(event)}>
        <h2 id="staff-form-title">{editing ? 'Edit staff' : 'Add staff'}</h2>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-grid">
          <label>Full name<input required maxLength={120} autoComplete="name" value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} /></label>
          <label>Username<input required maxLength={80} autoComplete="username" autoCapitalize="none" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} /></label>
          <label>Email (optional)<input type="email" maxLength={254} autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          <label>Phone number (optional)<input type="tel" maxLength={40} autoComplete="tel" value={form.phone_number} onChange={(event) => setForm({ ...form, phone_number: event.target.value })} /></label>
          <label>{editing ? 'New password (optional)' : 'Password'}<div className="login-password-field"><input type={showPassword ? 'text' : 'password'} autoComplete="new-password" required={!editing} minLength={12} maxLength={200} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /><button className="password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'Hide' : 'Show'}</button></div><span className="form-hint">Use at least 12 characters{editing ? '; leave blank to keep the current password.' : '.'}</span></label>
          <label className="checkbox-label"><input type="checkbox" checked={form.can_view_costs} onChange={(event) => setForm({ ...form, can_view_costs: event.target.checked})} />Can view costs</label>
        </div>
        <div className="button-row"><button className="primary-button" disabled={pending} type="submit">Save</button><button className="secondary-button" type="button" onClick={() => { setShowForm(false); setEditing(null); setShowPassword(false) }}>Cancel</button></div>
      </form></div>}

      {staffToDeactivate && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && statusPendingId !== staffToDeactivate.id) setStaffToDeactivate(null) }}><section className="editor-panel modal-panel confirm-panel" role="alertdialog" aria-modal="true" aria-labelledby="deactivate-title" aria-describedby="deactivate-description">
        <h2 id="deactivate-title">Deactivate staff member?</h2>
        <p id="deactivate-description">{staffToDeactivate.full_name} will no longer be able to sign in. You can reactivate this account later using the Status switch.</p>
        <div className="button-row"><button className="primary-button" type="button" disabled={statusPendingId === staffToDeactivate.id} onClick={() => void updateStatus(staffToDeactivate, false)}>Deactivate</button><button className="secondary-button" type="button" disabled={statusPendingId === staffToDeactivate.id} onClick={() => setStaffToDeactivate(null)}>Cancel</button></div>
      </section></div>}

      <div className="table-tools"><span>{result?.total ?? 0} staff accounts</span><button className="secondary-button" type="button" onClick={() => void downloadAllPages<StaffUser>(`/users?search=${encodeURIComponent(debouncedSearch)}`, 'staff.csv', [{ label: 'Username', value: (row) => row.username }, { label: 'Full name', value: (row) => row.full_name }, { label: 'Email', value: (row) => row.email ?? '' }, { label: 'Phone number', value: (row) => row.phone_number ?? '' }, { label: 'Can view costs', value: (row) => row.can_view_costs ? 'Yes' : 'No' }, { label: 'Status', value: (row) => row.is_active ? 'Active' : 'Inactive' }])}>Export CSV</button></div>
      <div className="table-frame"><table>
        <thead><tr><th>Username</th><th>Full name</th><th>Contact details</th><th>Costs</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{result?.data.map((user) => <tr key={user.id}>
          <td>{user.username}</td><td>{user.full_name}</td><td><div className="staff-contact"><span>{user.email || 'No email'}</span><span>{user.phone_number || 'No phone number'}</span></div></td><td>{user.can_view_costs ? 'On' : 'Off'}</td>
          <td><button className="status-switch" type="button" role="switch" aria-checked={user.is_active} aria-label={`${user.is_active ? 'Deactivate' : 'Reactivate'} ${user.full_name}`} disabled={statusPendingId === user.id} onClick={() => void toggleStatus(user)}><span className="status-switch-track"><span /></span><span>{user.is_active ? 'Active' : 'Inactive'}</span></button></td>
          <td><button className="text-button" type="button" onClick={() => startEdit(user)}>Edit</button></td>
        </tr>)}</tbody>
      </table></div>
      {result && <Pagination page={result.page} pageSize={result.page_size} total={result.total} onPageChange={setPage} />}
    </div>
  )
}
