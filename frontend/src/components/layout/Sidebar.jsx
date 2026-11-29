import { NavLink } from 'react-router-dom'
import {
  IndianRupee,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  FileBarChart2,
  LayoutDashboard,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  WalletCards,
} from 'lucide-react'

const GROUPS = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/orders', label: 'Orders', icon: ClipboardList },
      { to: '/payments', label: 'Payments', icon: CreditCard },
      { to: '/refunds', label: 'Refunds', icon: RotateCcw },
      { to: '/settlements', label: 'Settlements', icon: WalletCards },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { to: '/reconciliation', label: 'Reconciliation', icon: RefreshCw },
      { to: '/discrepancies', label: 'Discrepancies', icon: ShieldCheck },
      { to: '/reports', label: 'Reports', icon: FileBarChart2 },
    ],
  },
  {
    label: 'System',
    items: [{ to: '/settings', label: 'Settings', icon: Settings }],
  },
]

function NavItem({ item, collapsed }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.end}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        `group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-all duration-150 ${
          collapsed ? 'justify-center px-0' : ''
        } ${isActive ? 'bg-white/10 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]' : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'}`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r bg-accent-500" />}
          <Icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'text-accent-400' : 'text-slate-500 group-hover:text-slate-300'}`} strokeWidth={1.9} />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </>
      )}
    </NavLink>
  )
}

export default function Sidebar({ collapsed, onToggle, mobileOpen, onMobileClose }) {
  return (
    <>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-navy-950/50 backdrop-blur-sm lg:hidden" onClick={onMobileClose} />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col bg-navy-950 text-white shadow-sidebar transition-[width,transform] duration-300 ease-out lg:translate-x-0 ${
          collapsed ? 'w-[76px]' : 'w-[252px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className={`flex h-16 shrink-0 items-center border-b border-white/[0.07] ${collapsed ? 'justify-center px-3' : 'justify-between px-5'}`}>
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-600 shadow-[0_6px_18px_rgba(37,99,235,0.35)]">
              <ShieldCheck className="h-[19px] w-[19px]" strokeWidth={2.1} />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold tracking-tight">SettleFlow</p>
                <p className="truncate text-[10px] uppercase tracking-[0.16em] text-slate-500">Reconciliation</p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onMobileClose}
            className="focus-ring rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5">
          {GROUPS.map((group, groupIndex) => (
            <div key={group.label} className={groupIndex ? 'mt-6' : ''}>
              {!collapsed && (
                <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600">{group.label}</p>
              )}
              {collapsed && groupIndex > 0 && <div className="mx-3 mb-4 border-t border-white/[0.07]" />}
              <div className="space-y-1">
                {group.items.map((item) => (
                  <NavItem key={item.to} item={item} collapsed={collapsed} />
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/[0.07] p-3">
          {!collapsed && (
            <div className="mb-2 rounded-xl border border-white/[0.07] bg-white/[0.04] px-3 py-3">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                <IndianRupee className="h-3.5 w-3.5 text-accent-400" />
                Settlement workspace
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">All figures are live from the reconciliation database.</p>
            </div>
          )}
          <button
            type="button"
            onClick={onToggle}
            className={`focus-ring hidden w-full items-center rounded-lg px-3 py-2.5 text-xs font-medium text-slate-500 transition hover:bg-white/[0.06] hover:text-white lg:flex ${collapsed ? 'justify-center px-0' : 'justify-between'}`}
          >
            {!collapsed && <span>Collapse sidebar</span>}
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
      </aside>
    </>
  )
}
