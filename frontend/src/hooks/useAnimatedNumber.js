import { useEffect, useState } from 'react'
import { animate } from 'framer-motion'

export default function useAnimatedNumber(value, duration = 0.75) {
  const target = Number(value ?? 0) || 0
  const [display, setDisplay] = useState(target)

  useEffect(() => {
    const controls = animate(display, target, {
      duration,
      ease: 'easeOut',
      onUpdate: (latest) => setDisplay(latest),
    })
    return () => controls.stop()
    // Re-run only when the target changes; display is intentionally omitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, duration])

  return display
}
