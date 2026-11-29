import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, ChevronDown, LogOut, Menu, Search, ShieldAlert, UserRound } from 'lucide-react'
import { globalSearch } from '../../api/search'
import { fetchDiscrepancies } from '../../api/reconciliation'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import useDebounce from '../../hooks/useDebounce'
import { formatCurrency, formatRelative, initials } from '../../utils/format'
import { StatusBadge } from '../ui/Badge'

const TITLES = {
  '/': 'Overview',
  '/orders': 'Merchant Orders',
  '/payments': 'Payment Transactions',
  '/refunds': 'Refund Management',
  '/settlements': 'Bank Settlements',
  '/reconciliation': 'Reconciliation Center',
  '/discrepancies': 'Discrepancies',
  '/reports': 'Financial Reports',
  '/settings': 'Settings',
}

const GROUP_LABELS = {
  orders: 'Orders',
  payments: 'Payments',
  settlements: 'Settlements',
  discrepancies: 'Discrepancies',
}

export default function Topbar({ onMenuClick }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [searchData, setSearchData] = useState(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [userOpen, setUserOpen] = useState(false)
  const [notifications, setNotifications] = useState({ items: [], total: 0 })
  const debouncedQuery = useDebounce(query, 260)
  const searchRef = useRef(null)
  const notificationRef = useRef(null)
  const userRef = useRef(null)

  const pageTitle = TITLES[location.pathname] || 'Workspace'

  useEffect(() => {
    fetchDiscrepancies({ page_size: 4 })
      .then((data) => setNotifications({ items: data.items, total: data.total }))
      .catch(() => {})
  }, [location.pathname])

  useEffect(() => {
    if (debouncedQuery.trim().length < 2) {
      setSearchData(null)
      setSearching(false)
      return undefined
    }
    let active = true
    setSearching(true)
    globalSearch(debouncedQuery.trim())
      .then((data) => {
        if (active) setSearchData(data)
      })
      .catch(() => {
        if (active) setSearchData({ total: 0 })
      })
      .finally(() => {
        if (active) setSearching(false)
      })
    return () => {
      active = false
    }
  }, [debouncedQuery])

  useEffect(() => {
    const handleOutside = (event) => {
      if (searchRef.current && !searchRef.current.contains(event.target)) setSearchOpen(false)
      if (notificationRef.current && !notificationRef.current.contains(event.target)) setNotificationsOpen(false)
      if (userRef.current && !userRef.current.contains(event.target)) setUserOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  const handleLogout = () => {
    logout()
    toast.info('Signed out', 'You have been securely logged out.')
    navigate('/login', { replace: true })
  }

  const goToResult = (href) => {
    navigate(href)
    setQuery('')
    setSearchData(null)
    setSearchOpen(false)
  }

  const today = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date())

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-white/95 px-4 backdrop-blur-md sm:px-6">
      <button
        type="button"
        onClick={onMenuClick}
        className="focus-ring rounded-lg p-2 text-ink-500 transition hover:bg-slate-100 hover:text-ink-900 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="hidden min-w-0 shrink-0 lg:block">
        <div className="flex items-center gap-1.5 text-[11px] text-ink-400">
          <span>Workspace</span>
          <span>/</span>
          <span className="text-ink-500">{pageTitle}</span>
        </div>
        <p className="mt-0.5 text-sm font-semibold tracking-tight text-ink-900">{pageTitle}</p>
      </div>

      <div ref={searchRef} className="relative mx-auto w-full max-w-md">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setSearchOpen(true)
            }}
            onFocus={() => setSearchOpen(true)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                const first = Object.values(searchData || {}).find((group) => Array.isArray(group) && group.length)?.[0]
                if (first) goToResult(first.href)
              }
              if (event.key === 'Escape') setSearchOpen(false)
            }}
            placeholder="Search orders, payments, settlements…"
            className="h-9 w-full rounded-lg border border-line bg-slate-50/80 pl-9 pr-12 text-sm text-ink-900 placeholder:text-ink-400 transition focus:border-accent-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent-100"
          />
          <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-white px-1.5 py-0.5 text-[10px] font-medium text-ink-400 sm:block">⌘K</kbd>
        </div>

        <AnimatePresence>
          {searchOpen && query.trim().length >= 2 && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.16 }}
              className="absolute left-0 right-0 top-11 z-50 max-h-[420px] overflow-y-auto rounded-xl border border-line bg-white p-2 shadow-lift"
            >
              {searching && <p className="px-3 py-4 text-xs text-ink-400">Searching records…</p>}
              {!searching && searchData?.total === 0 && (
                <p className="px-3 py-4 text-xs text-ink-400">No records match “{query}”.</p>
              )}
              {!searching && searchData && searchData.total > 0 &&
                Object.entries(searchData)
                  .filter(([key, value]) => key !== 'total' && Array.isArray(value) && value.length)
                  .map(([key, items]) => (
                    <div key={key} className="mb-1 last:mb-0">
                      <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-400">{GROUP_LABELS[key] || key}</p>
                      {items.map((item) => (
                        <button
                          key={`${key}-${item.id}`}
                          type="button"
                          onClick={() => goToResult(item.href)}
                          className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-slate-50"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-semibold text-ink-900">{item.label}</span>
                            <span className="block truncate text-[11px] text-ink-400">{item.subtitle}</span>
                          </span>
                          <StatusBadge status={item.status} dot={false} />
                        </button>
                      ))}
                    </div>
                  ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        <p className="hidden text-xs text-ink-400 xl:block">{today}</p>

        <div ref={notificationRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setNotificationsOpen((open) => !open)
              setUserOpen(false)
            }}
            className="focus-ring relative rounded-lg p-2 text-ink-500 transition hover:bg-slate-100 hover:text-ink-900"
            aria-label="Notifications"
          >
            <Bell className="h-[18px] w-[18px]" />
            {notifications.total > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-solid px-1 text-[9px] font-bold text-white">
                {notifications.total > 9 ? '9+' : notifications.total}
              </span>
            )}
          </button>
          <AnimatePresence>
            {notificationsOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.16 }}
                className="absolute right-0 top-11 z-50 w-[min(330px,calc(100vw-32px))] rounded-xl border border-line bg-white shadow-lift"
              >
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <p className="text-sm font-semibold text-ink-900">Discrepancy alerts</p>
                  <span className="rounded-full bg-danger-bg px-2 py-0.5 text-[10px] font-semibold text-danger-text">{notifications.total} open</span>
                </div>
                <div className="max-h-80 overflow-y-auto">
                  {notifications.items.length ? (
                    notifications.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          navigate('/discrepancies')
                          setNotificationsOpen(false)
                        }}
                        className="flex w-full items-start gap-3 border-b border-line px-4 py-3 text-left transition last:border-0 hover:bg-slate-50"
                      >
                        <span className="mt-0.5 rounded-lg bg-danger-bg p-1.5 text-danger-text">
                          <ShieldAlert className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-ink-900">{item.discrepancy_type.replaceAll('_', ' ')}</span>
                          <span className="mt-0.5 block truncate text-[11px] text-ink-500">{item.transaction_reference}</span>
                          <span className="mt-1 block text-[10px] text-ink-400">
                            {formatCurrency(item.difference)} · {formatRelative(item.detected_at)}
                          </span>
                        </span>
                      </button>
                    ))
                  ) : (
                    <p className="px-4 py-6 text-center text-xs text-ink-400">No discrepancies to show.</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigate('/discrepancies')
                    setNotificationsOpen(false)
                  }}
                  className="w-full border-t border-line px-4 py-2.5 text-xs font-semibold text-accent-600 transition hover:bg-slate-50"
                >
                  View all discrepancies
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div ref={userRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setUserOpen((open) => !open)
              setNotificationsOpen(false)
            }}
            className="focus-ring flex items-center gap-2 rounded-lg p-1 pr-2 transition hover:bg-slate-100"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-900 text-[11px] font-semibold text-white">
              {initials(user?.full_name || 'Demo User')}
            </span>
            <span className="hidden text-left md:block">
              <span className="block max-w-[120px] truncate text-xs font-semibold text-ink-900">{user?.full_name || 'User'}</span>
              <span className="block text-[10px] text-ink-400">{user?.role || 'Analyst'}</span>
            </span>
            <ChevronDown className="hidden h-3.5 w-3.5 text-ink-400 md:block" />
          </button>
          <AnimatePresence>
            {userOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.16 }}
                className="absolute right-0 top-12 z-50 w-60 rounded-xl border border-line bg-white p-1.5 shadow-lift"
              >
                <div className="border-b border-line px-3 py-2.5">
                  <p className="truncate text-xs font-semibold text-ink-900">{user?.full_name}</p>
                  <p className="truncate text-[11px] text-ink-400">{user?.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigate('/settings')
                    setUserOpen(false)
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-ink-700 transition hover:bg-slate-50"
                >
                  <UserRound className="h-3.5 w-3.5 text-ink-400" /> Profile & settings
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-danger-text transition hover:bg-danger-bg"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign out
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  )
}
