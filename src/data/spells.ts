import raw from './spells.json'

export type SpellGroup = 'buff' | 'debuff' | 'control' | 'heal' | 'damage' | 'summon' | 'utility'
export type MagicType = 'arcane' | 'divine' | 'mythic'

/** A bonus or penalty the spell text states explicitly. */
export interface Modifier {
  stat: string
  /** Bonus type (enhancement, morale, …); null for penalties. */
  type: string | null
  value: string | null
  sign: 1 | -1
}

export interface ClassLevel {
  class: string
  level: number
}

/** One spell, as produced by scripts/scrape-spells.mjs. */
export interface Spell {
  id: string
  name: string
  /** Kept in the data but not shown anywhere in the app. Set in scripts/data/overrides.json. */
  disabled: boolean
  url: string
  school: string | null
  /** Lowest level at which any class (or mythic path) gets the spell. */
  level: number | null
  type: MagicType[]
  classes: ClassLevel[]
  mythic: ClassLevel[]
  descriptors: string[]
  area: string | null
  areaKind: string | null
  targetIcon: string | null
  /** One or more alternatives ("1 round/level" or "1 round"), in normalised form. */
  duration: string[]
  save: string | null
  saves: string[]
  /** Whether the target's spell resistance applies: Yes, No or Varies. */
  spellResistance: string | null
  castingTime: string | null
  summary: string
  description: string
  groups: SpellGroup[]
  conditions: string[]
  modifiers: Modifier[]
  /** Stats the spell gives a bonus to, plus effects it grants (DR, concealment…). */
  bonusStats: string[]
  /** Stats the spell gives a penalty to. */
  penaltyStats: string[]
  /** Bonus types of the bonuses (enhancement, morale, untyped…). */
  bonusTypes: string[]
  damageTypes: string[]
  damageAmount: string | null
  healAmount: string | null
  healEffects: string[]
  tempHp: string | null
  summonAmount: string | null
  summoned: string | null
  targetsAllies: boolean
}

/** Every spell the app shows: all but the disabled ones. */
export const spells = (raw as Spell[]).filter((s) => !s.disabled)

export const GROUPS: { id: SpellGroup; label: string; blurb: string }[] = [
  { id: 'buff', label: 'Buff', blurb: 'Spells that strengthen you and your allies.' },
  { id: 'debuff', label: 'Debuff', blurb: 'Spells that weaken enemies: penalties, sickened, shaken, ability damage…' },
  { id: 'control', label: 'Control', blurb: 'Spells that take enemies out of the fight: paralysis, sleep, prone, confusion…' },
  { id: 'heal', label: 'Heal', blurb: 'Spells that restore hit points, remove conditions or bring allies back.' },
  { id: 'damage', label: 'Damage', blurb: 'Spells that deal damage.' },
  { id: 'summon', label: 'Summon', blurb: 'Spells that call creatures to fight for you.' },
  { id: 'utility', label: 'Utility', blurb: 'Travel, dispelling, detection and everything else.' },
]

/** A page of the app: one spell group, or every spell. */
export type SpellTab = SpellGroup | 'all'

export const TABS: { id: SpellTab; label: string; blurb: string }[] = [
  { id: 'all', label: 'All spells', blurb: 'Every spell, whatever its group.' },
  ...GROUPS,
]

export const groupLabel = (group: SpellGroup) => GROUPS.find((g) => g.id === group)!.label

const ROUNDS = { round: 1, minute: 10, hour: 600 }

/** Rough length in rounds at caster level 10, to sort durations from shortest to longest. */
export function durationLength(duration: string): number {
  if (duration === 'Instantaneous') return 0
  if (duration === 'Permanent') return 1e8
  if (duration === 'Varies') return 1e9
  if (duration === 'Not stated') return 1e10
  return duration.split(' + ').reduce((sum, part) => {
    const m = part.match(/^(\d+)(?:d(\d+))?(?:\+(\d+))? (round|minute|hour)s?(?:\/(\d*) ?levels?)?$/)
    if (!m) return sum
    const [, n, die, bonus, unit, perLevels] = m
    const count = Number(n) * (die ? (Number(die) + 1) / 2 : 1) + Number(bonus ?? 0)
    const scale = perLevels === undefined ? 1 : 10 / Number(perLevels || 1)
    return sum + count * scale * ROUNDS[unit as keyof typeof ROUNDS]
  }, 0)
}

/** Every duration in the data, shortest first. */
export const DURATIONS = [...new Set(spells.flatMap((s) => s.duration))].sort(
  (a, b) => durationLength(a) - durationLength(b) || a.localeCompare(b),
)

export const spellsInTab = (tab: SpellTab) => (tab === 'all' ? spells : spells.filter((s) => s.groups.includes(tab)))
