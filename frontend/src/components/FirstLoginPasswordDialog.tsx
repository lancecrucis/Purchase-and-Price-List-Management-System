import { useState, type FormEvent } from 'react'
import { ApiError, post } from '../lib/api'
import type { User } from '../lib/types'

export function FirstLoginPasswordDialog({ onChanged }: { onChanged: (user: User) => void }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.')
      return
    }
    if (newPassword === currentPassword) {
      setError('Choose a new password that is different from the temporary password.')
      return
    }
    setPending(true)
    try {
      const result = await post<{ user: User }>('/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
      })
      onChanged(result.user)
    } catch (changeError) {
      setError(changeError instanceof ApiError ? changeError.message : 'Could not change the password. Check your connection and try again.')
    } finally {
      setPending(false)
    }
  }

  return <div className="password-change-backdrop">
    <section className="editor-panel modal-panel password-change-panel" role="dialog" aria-modal="true" aria-labelledby="first-password-title" aria-describedby="first-password-description">
      <div><h2 id="first-password-title">Choose your password</h2><p id="first-password-description">For your account’s safety, change the temporary password before continuing.</p></div>
      <form className="login-form" onSubmit={(event) => void submit(event)}>
        <label className="login-field">Temporary password<input autoFocus required autoComplete="current-password" type={showPasswords ? 'text' : 'password'} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
        <label className="login-field">New password<input required minLength={6} maxLength={200} autoComplete="new-password" type={showPasswords ? 'text' : 'password'} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /><span className="form-hint">Use at least 6 characters.</span></label>
        <label className="login-field">Confirm new password<input required minLength={6} maxLength={200} autoComplete="new-password" type={showPasswords ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
        <label className="password-change-show"><input type="checkbox" checked={showPasswords} onChange={(event) => setShowPasswords(event.target.checked)} />Show passwords</label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button login-submit" type="submit" disabled={pending}>{pending ? 'Saving password…' : 'Save new password'}</button>
      </form>
    </section>
  </div>
}
