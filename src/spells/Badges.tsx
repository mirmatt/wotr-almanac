import type { ReactNode } from 'react'
import type { MagicType, Spell } from '../data/spells'

type Tone = 'neutral' | 'red' | 'green' | 'orange' | 'gold' | 'blue' | 'purple'

const TONES: Record<Tone, string> = {
  neutral: 'bg-ink-700/70 text-parchment-200 ring-ink-500/60',
  red: 'bg-red-500/10 text-red-200 ring-red-400/25',
  green: 'bg-emerald-500/10 text-emerald-200 ring-emerald-400/25',
  orange: 'bg-orange-500/10 text-orange-200 ring-orange-400/25',
  gold: 'bg-gold-500/10 text-gold-200 ring-gold-400/30',
  blue: 'bg-sky-500/10 text-sky-200 ring-sky-400/25',
  purple: 'bg-violet-500/10 text-violet-200 ring-violet-400/25',
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11.5px] leading-4 font-medium whitespace-nowrap ring-1 ring-inset ${TONES[tone]}`}>
      {children}
    </span>
  )
}

/** Placeholder for an empty cell. */
export function Muted({ children = '—' }: { children?: ReactNode }) {
  return <span className="text-parchment-600">{children}</span>
}

export function BadgeList({ items, tone }: { items: string[]; tone?: Tone }) {
  if (!items.length) return <Muted />
  return (
    <span className="flex min-h-6 flex-wrap items-center gap-1">
      {items.map((i) => (
        <Badge key={i} tone={tone}>
          {i}
        </Badge>
      ))}
    </span>
  )
}

const TYPE_DOT: Record<MagicType, string> = {
  arcane: 'bg-sky-400 shadow-[0_0_6px] shadow-sky-400/60',
  divine: 'bg-gold-400 shadow-[0_0_6px] shadow-gold-400/60',
  mythic: 'bg-violet-400 shadow-[0_0_6px] shadow-violet-400/60',
}

export function TypeBadges({ types }: { types: MagicType[] }) {
  return (
    <span className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-0.5">
      {types.map((t) => (
        <span key={t} className="inline-flex items-center gap-1.5 text-[12.5px] text-parchment-200 capitalize">
          <span className={`size-1.5 rounded-full ${TYPE_DOT[t]}`} />
          {t}
        </span>
      ))}
    </span>
  )
}

const CLASS_ORDER = [
  'Alchemist', 'Arcanist', 'Bard', 'Bloodrager', 'Cleric', 'Druid', 'Hunter', 'Inquisitor', 'Magus',
  'Oracle', 'Paladin', 'Ranger', 'Shaman', 'Skald', 'Sorcerer', 'Warpriest', 'Witch', 'Wizard',
]

/** "Cleric 2", "Wizard 3"… as wrapping chips; mythic paths in violet. */
export function ClassList({ spell }: { spell: Spell }) {
  const all = [
    ...spell.classes.map((x) => ({ ...x, mythic: false })),
    ...spell.mythic.map((m) => ({ ...m, mythic: true })),
  ].sort((a, b) => Number(a.mythic) - Number(b.mythic) || CLASS_ORDER.indexOf(a.class) - CLASS_ORDER.indexOf(b.class))
  if (!all.length) return <Muted />
  return (
    <span className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[12.5px]">
      {all.map((x) => (
        <span key={x.class + x.mythic} className="whitespace-nowrap">
          <span className={x.mythic ? 'text-violet-300' : 'text-parchment-300'}>{x.class}</span>
          <span className="ml-1 font-semibold text-gold-400 tabular-nums">{x.level}</span>
        </span>
      ))}
    </span>
  )
}
