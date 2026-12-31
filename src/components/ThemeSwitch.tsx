import { Moon, Sun } from 'lucide-react'
import { useTheme } from '../hooks/useTheme'

export function ThemeSwitch() {
  const [theme, toggle] = useTheme()
  const light = theme === 'light'
  const Icon = light ? Sun : Moon
  return (
    <button
      type="button"
      role="switch"
      aria-checked={light}
      aria-label="Light mode"
      onClick={toggle}
      className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium text-parchment-300 transition-colors hover:bg-ink-800 hover:text-parchment-100"
    >
      <Icon className="size-4 text-parchment-500" />
      <span className="flex-1 text-left">{light ? 'Light mode' : 'Dark mode'}</span>
      <span className={`flex h-5 w-9 items-center rounded-full border p-0.5 transition-colors ${light ? 'border-gold-500 bg-gold-500' : 'border-ink-500 bg-ink-700'}`}>
        <span className={`size-3.5 rounded-full transition-transform ${light ? 'translate-x-4 bg-ink-950' : 'bg-parchment-300'}`} />
      </span>
    </button>
  )
}
