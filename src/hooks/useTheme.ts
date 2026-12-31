import { useLayoutEffect } from 'react'
import { usePersistentState } from './usePersistentState'

export type Theme = 'dark' | 'light'

/** Colour theme, saved in the browser. index.html applies the saved value before first paint. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = usePersistentState<Theme>('theme', 'dark')

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))]
}
