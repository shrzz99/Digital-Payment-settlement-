import { Loader2 } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router-dom'
import AppShell from './components/layout/AppShell'
import { useAuth } from './context/AuthContext'
import Dashboard from './pages/Dashboard'
import Discrepancies from './pages/Discrepancies'
import Login from './pages/Login'
import Orders from './pages/Orders'
import Payments from './pages/Payments'
import ReconciliationCenter from './pages/ReconciliationCenter'
import Refunds from './pages/Refunds'
import Reports from './pages/Reports'
import Settings from './pages/Settings'
import Settlements from './pages/Settlements'

function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas">
      <div className="flex flex-col items-center gap-3 text-ink-500">
        <Loader2 className="h-6 w-6 animate-spin text-accent-600" />
        <p className="text-xs font-medium">Loading workspace…</p>
      </div>
    </div>
  )
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth()
  if (loading) return <FullPageLoader />
  if (!isAuthenticated) return <Navigate to="/login" replace />
  return children
}

function PublicOnlyRoute({ children }) {
  const { isAuthenticated, loading } = useAuth()
  if (loading) return <FullPageLoader />
  if (isAuthenticated) return <Navigate to="/" replace />
  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnlyRoute><Login /></PublicOnlyRoute>} />
      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="orders" element={<Orders />} />
        <Route path="payments" element={<Payments />} />
        <Route path="refunds" element={<Refunds />} />
        <Route path="settlements" element={<Settlements />} />
        <Route path="reconciliation" element={<ReconciliationCenter />} />
        <Route path="discrepancies" element={<Discrepancies />} />
        <Route path="reports" element={<Reports />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
