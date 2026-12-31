import { HashRouter, Navigate, NavLink, Route, Routes } from 'react-router'
import { BookOpen, Flame, HeartPulse, Library, Link2, PawPrint, Skull, Sparkles, WandSparkles, type LucideIcon } from 'lucide-react'
import { spellsInTab, TABS, type SpellTab } from './data/spells'
import { ThemeSwitch } from './components/ThemeSwitch'
import { SpellGroupPage } from './pages/SpellGroupPage'

const TAB_ICONS: Record<SpellTab, LucideIcon> = {
  all: Library,
  buff: Sparkles,
  debuff: Skull,
  control: Link2,
  heal: HeartPulse,
  damage: Flame,
  summon: PawPrint,
  utility: WandSparkles,
}

const COUNTS = Object.fromEntries(TABS.map((t) => [t.id, spellsInTab(t.id).length])) as Record<SpellTab, number>

export default function App() {
  return (
    <HashRouter>
      <div className="flex h-screen">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col px-7 pt-6 pb-5">
          <Routes>
            {TABS.map((t) => (
              // key gives each tab a fresh table with its own saved layout
              <Route key={t.id} path={`/spells/${t.id}`} element={<SpellGroupPage key={t.id} tab={t.id} />} />
            ))}
            <Route path="*" element={<Navigate to="/spells/all" replace />} />
          </Routes>
        </main>
      </div>
    </HashRouter>
  )
}

function Sidebar() {
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-ink-700 bg-ink-900">
      <div className="flex items-center gap-3 px-5 pt-6 pb-7">
        <div className="flex size-9 items-center justify-center rounded-lg bg-gradient-to-br from-gold-400 to-gold-600 text-ink-950 shadow-lg shadow-gold-500/20">
          <BookOpen className="size-5" strokeWidth={2.25} />
        </div>
        <div className="leading-tight">
          <div className="font-display text-[17px] font-bold tracking-wide text-gold-200">Spell binder</div>
          <div className="text-[11px] tracking-wide text-parchment-500">Wrath of the Righteous</div>
        </div>
      </div>

      <nav className="flex flex-col gap-0.5 px-3" aria-label="Spell groups">
        <p className="px-2.5 pb-2 text-[11px] font-semibold tracking-[0.14em] text-parchment-500 uppercase">Spells</p>
        {TABS.map((t) => {
          const Icon = TAB_ICONS[t.id]
          return (
            <NavLink
              key={t.id}
              to={`/spells/${t.id}`}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] font-medium transition-colors ${
                  isActive ? 'bg-gold-500/10 text-gold-200 ring-1 ring-gold-500/25 ring-inset' : 'text-parchment-300 hover:bg-ink-800 hover:text-parchment-100'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`size-4 ${isActive ? 'text-gold-400' : 'text-parchment-500 group-hover:text-parchment-300'}`} />
                  <span className="flex-1">{t.label}</span>
                  <span className={`text-xs tabular-nums ${isActive ? 'text-gold-400' : 'text-parchment-600'}`}>{COUNTS[t.id]}</span>
                </>
              )}
            </NavLink>
          )
        })}
      </nav>

      <div className="mt-auto px-3 pb-3">
        <ThemeSwitch />
      </div>
      <p className="px-5 pb-5 text-[11.5px] leading-5 text-parchment-600">
        Spell data from the{' '}
        <a className="text-parchment-400 hover:text-gold-300 hover:underline" href="https://pathfinderwrathoftherighteous.wiki.fextralife.com" target="_blank" rel="noreferrer">
          Fextralife
        </a>{' '}
        and{' '}
        <a className="text-parchment-400 hover:text-gold-300 hover:underline" href="https://pathfinderkingmaker.fandom.com/wiki/" target="_blank" rel="noreferrer">
          Fandom
        </a>{' '}
        wikis. Groups, stats and amounts are worked out from that text and may contain mistakes.
      </p>
    </aside>
  )
}
