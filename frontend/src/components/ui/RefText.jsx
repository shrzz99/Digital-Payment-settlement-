import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

/** A monospace reference with a full-value tooltip and click-to-copy feedback. */
export default function RefText({ value, strong = false, className = '' }) {
  const [copied, setCopied] = useState(false)
  const text = value === null || value === undefined || value === '' ? '' : String(value)

  if (!text) return <span className={`font-mono text-xs text-ink-400 ${className}`}>—</span>

  const handleCopy = async (event) => {
    event.stopPropagation()
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    } catch {
      // Clipboard access can be blocked by the browser; the full value stays in the tooltip.
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`${text} — click to copy`}
      aria-label={`Copy ${text}`}
      className={`focus-ring group/ref inline-flex max-w-[148px] items-center gap-1 rounded text-left font-mono text-xs transition-colors hover:text-accent-700 sm:max-w-[180px] ${
        strong ? 'font-semibold text-ink-900' : 'text-ink-600'
      } ${className}`}
    >
      <span className="min-w-0 truncate">{text}</span>
      {copied ? (
        <Check className="h-3 w-3 shrink-0 text-success-text" />
      ) : (
        <Copy className="h-3 w-3 shrink-0 text-ink-400 opacity-0 transition-opacity group-hover/ref:opacity-100 group-focus-visible/ref:opacity-100" />
      )}
    </button>
  )
}
