import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Sparkles, Workflow } from 'lucide-react'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

const FEATURES = [
  { icon: Workflow, title: 'Reference-first matching', text: 'Gateway, order and bank references validated together.' },
  { icon: ShieldCheck, title: 'Decimal-exact finance', text: 'Every fee, tax and settlement calculated without float drift.' },
  { icon: Sparkles, title: 'Actionable exceptions', text: 'Every discrepancy carries a clear business explanation.' },
]

export default function Login() {
  const [email, setEmail] = useState('demo@settlements.io')
  const [password, setPassword] = useState('Demo@1234')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(email.trim(), password)
      toast.success('Welcome back', 'You are signed in to the reconciliation workspace.')
      navigate('/', { replace: true })
    } catch (requestError) {
      setError(requestError.normalizedMessage || 'Unable to sign in with those credentials.')
    } finally {
      setLoading(false)
    }
  }

  const fillDemo = () => {
    setEmail('demo@settlements.io')
    setPassword('Demo@1234')
    setError('')
    toast.info('Demo credentials filled', 'Click “Sign in to workspace” to continue.')
  }

  return (
    <div className="flex min-h-screen bg-white">
      <div className="relative hidden w-[46%] shrink-0 flex-col overflow-hidden bg-navy-950 px-12 py-12 text-white lg:flex xl:px-16">
        <div className="absolute inset-0 opacity-[0.14]" style={{ backgroundImage: 'radial-gradient(circle at 20% 20%, #60A5FA 0, transparent 42%), radial-gradient(circle at 80% 70%, #2563EB 0, transparent 38%)' }} />
        <div className="absolute inset-0 opacity-[0.05]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px)', backgroundSize: '48px 48px' }} />

        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-600 shadow-[0_8px_24px_rgba(37,99,235,0.4)]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[17px] font-semibold tracking-tight">SettleFlow</p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">Reconciliation Platform</p>
          </div>
        </div>

        <div className="relative mt-auto mb-auto max-w-lg py-12">
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent-400"
          >
            Financial operations, clarified
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.05 }}
            className="mt-4 text-[42px] font-semibold leading-[1.12] tracking-[-0.035em] xl:text-[48px]"
          >
            See exactly where
            <br />
            every rupee lands.
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1 }}
            className="mt-5 max-w-md text-sm leading-relaxed text-slate-400"
          >
            Reconcile merchant orders, gateway captures, refunds, fees and bank settlements in one precise, auditable workspace.
          </motion.p>

          <div className="mt-10 space-y-3">
            {FEATURES.map((feature, index) => {
              const Icon = feature.icon
              return (
                <motion.div
                  key={feature.title}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.4, delay: 0.16 + index * 0.07 }}
                  className="flex items-start gap-3.5 rounded-xl border border-white/[0.07] bg-white/[0.035] px-4 py-3.5"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-accent-400">
                    <Icon className="h-4 w-4" strokeWidth={1.9} />
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-slate-100">{feature.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{feature.text}</p>
                  </div>
                </motion.div>
              )
            })}
          </div>
        </div>

        <div className="relative flex items-center justify-between border-t border-white/[0.08] pt-5 text-[11px] text-slate-500">
          <span>Internal finance workspace · Demo environment</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> All systems operational</span>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center px-5 py-12 sm:px-10">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="w-full max-w-[420px]"
        >
          <div className="mb-9 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-950 text-white">
              <ShieldCheck className="h-[18px] w-[18px]" />
            </div>
            <span className="text-base font-semibold tracking-tight text-ink-900">SettleFlow</span>
          </div>

          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent-600">Secure sign in</p>
          <h2 className="mt-2 text-[28px] font-semibold tracking-[-0.03em] text-ink-900">Welcome back</h2>
          <p className="mt-2 text-sm text-ink-500">Sign in to access your settlement reconciliation workspace.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <Input
              label="Email address"
              type="email"
              icon={Mail}
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <div className="relative">
              <Input
                label="Password"
                type={showPassword ? 'text' : 'password'}
                icon={LockKeyhole}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="focus-ring absolute right-2 top-[30px] rounded-lg p-1.5 text-ink-400 transition hover:text-ink-700"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {error && (
              <div className="rounded-lg border border-danger-bg bg-danger-bg px-3.5 py-3 text-xs leading-relaxed text-danger-text">
                {error}
              </div>
            )}

            <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading} iconRight={ArrowRight}>
              Sign in to workspace
            </Button>
          </form>

          <div className="mt-7 rounded-xl border border-line bg-canvas px-4 py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-900">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> Jury demonstration account
                </p>
                <p className="mt-1 font-mono text-[11px] text-ink-500">demo@settlements.io · Demo@1234</p>
              </div>
              <Button type="button" size="sm" variant="subtle" onClick={fillDemo}>
                Use demo
              </Button>
            </div>
          </div>

          <p className="mt-7 text-center text-[11px] leading-relaxed text-ink-400">
            Protected by JWT authentication and securely hashed passwords.
            <br />
            Synthetic data only — no real financial information.
          </p>
        </motion.div>
      </div>
    </div>
  )
}
