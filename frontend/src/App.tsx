import { useEffect, useState } from 'react'
import { FirstLoginPasswordDialog } from './components/FirstLoginPasswordDialog'
import { api, post } from './lib/api'
import type { User } from './lib/types'
import { DashboardPage } from './pages/DashboardPage'
import { LoginPage } from './pages/LoginPage'
import { PriceListPage } from './pages/PriceListPage'
import { PurchaseEntryPage } from './pages/PurchaseEntryPage'
import { PurchaseRecordsPage } from './pages/PurchaseRecordsPage'
import { UsersPage } from './pages/UsersPage'

type Page = 'Dashboard' | 'Price List' | 'Purchase Entry' | 'Purchase Records' | 'Users'
type Theme = 'light' | 'dark'

const themeStorageKey = 'purchase-system-theme'
const baseNavigation: Page[] = ['Dashboard', 'Price List', 'Purchase Entry', 'Purchase Records']

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [isCheckingSession, setIsCheckingSession] = useState(true)
  const [page, setPage] = useState<Page>('Dashboard')
  const [menuOpen, setMenuOpen] = useState(false)
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  )
  const userId = user?.id

  useEffect(() => {
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (icon) icon.href = theme === 'dark' ? '/purchase-logo-dark.png' : '/purchase-logo.png'
  }, [theme])

  useEffect(() => {
    let active = true
    api<{ user: User }>('/auth/session')
      .then(({ user: currentUser }) => { if (active) setUser(currentUser) })
      .catch(() => { if (active) setUser(null) })
      .finally(() => { if (active) setIsCheckingSession(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!userId) return
    let active = true
    const refresh = () => {
      api<{ user: User }>('/auth/session')
        .then(({ user: currentUser }) => { if (active) setUser(currentUser) })
        .catch(() => { if (active) setUser(null) })
    }
    const timer = window.setTimeout(refresh, 0)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.clearTimeout(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [page, userId])

  async function login(username: string, password: string) {
    const result = await post<{ user: User }>('/auth/login', { username, password })
    setUser(result.user)
    setPage('Dashboard')
  }

  async function logout() {
    await post<void>('/auth/logout', {}).catch(() => undefined)
    setUser(null)
  }

  function toggleTheme() {
    const nextTheme = theme === 'light' ? 'dark' : 'light'
    document.documentElement.dataset.theme = nextTheme
    try {
      window.localStorage.setItem(themeStorageKey, nextTheme)
    } catch {
      // Keep the selection for the current session when browser storage is unavailable.
    }
    setTheme(nextTheme)
  }

  if (isCheckingSession) return <div className="session-screen" />
  if (!user) return <LoginPage onLogin={login} theme={theme} />
  if (user.must_change_password) return <><div className="session-screen" /><FirstLoginPasswordDialog onChanged={setUser} /></>

  const navigation = user.role === 'admin' ? [...baseNavigation, 'Users' as const] : baseNavigation

  return (
    <div className="app-shell">
      <aside id="app-sidebar" className={`sidebar${menuOpen ? ' sidebar-open' : ''}`}>
        <div className="brand">
          <img className="brand-logo" src={theme === 'dark' ? '/purchase-logo-dark.png' : '/purchase-logo.png'} alt="" />
          <span className="brand-copy">
            <span className="brand-name">Purchase &amp; Price Manager</span>
          </span>
        </div>
        <nav className="main-navigation" aria-label="Main navigation">
          {navigation.map((item) => (
            <button
              className={`navigation-item${page === item ? ' navigation-item-active' : ''}`}
              type="button"
              aria-current={page === item ? 'page' : undefined}
              key={item}
              onClick={() => { setPage(item); setMenuOpen(false) }}
            >
              {item === 'Users' ? 'Staff' : item}
            </button>
          ))}
        </nav>
        <button className="navigation-item navigation-logout" type="button" onClick={() => void logout()}>
          Log out
        </button>
      </aside>
      {menuOpen && <button className="sidebar-backdrop" type="button" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}

      <div className="workspace">
        <header className="topbar">
          <button className="mobile-menu-button" type="button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} aria-controls="app-sidebar" onClick={() => setMenuOpen((open) => !open)}>
            {menuOpen ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg> : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>}
          </button>
          <button
            className="theme-toggle"
            type="button"
            aria-pressed={theme === 'dark'}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            onClick={toggleTheme}
          >
            {theme === 'light' ? 'Dark theme' : 'Light theme'}
          </button>
        </header>

        <main className="main-content" key={page}>
          {page === 'Dashboard' && <DashboardPage canViewCosts={user.can_view_costs} />}
          {page === 'Price List' && <PriceListPage user={user} />}
          {page === 'Purchase Entry' && <PurchaseEntryPage user={user} />}
          {page === 'Purchase Records' && <PurchaseRecordsPage user={user} />}
          {page === 'Users' && user.role === 'admin' && <UsersPage />}
        </main>
      </div>
    </div>
  )
}
