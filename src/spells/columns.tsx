import { createColumnHelper, type ColumnDef } from '@tanstack/react-table'
import { DURATIONS, durationLength, groupLabel, GROUPS, type Spell, type SpellTab } from '../data/spells'
import { amountSort, estimateAmount, lengthSort, listSort } from '../components/table/types'
import { Badge, BadgeList, ClassList, Muted, TypeBadges } from './Badges'

const col = createColumnHelper<Spell>()
const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1)

const BONUS_TYPE_ORDER = [
  'Enhancement', 'Morale', 'Luck', 'Sacred', 'Profane', 'Insight', 'Competence', 'Resistance', 'Deflection',
  'Dodge', 'Armor', 'Shield', 'Natural armor', 'Size', 'Racial', 'Alchemical', 'Circumstance', 'Untyped',
]

/** Columns every group can show. */
const common = {
  name: col.accessor('name', {
    id: 'name',
    header: 'Name',
    size: 185,
    enableHiding: false,
    meta: { filter: 'text' },
    cell: (c) => <span className="font-medium text-parchment-50">{c.getValue()}</span>,
  }),
  level: col.accessor((s) => s.level ?? undefined, {
    id: 'level',
    header: 'Level',
    size: 100,
    sortUndefined: 'last',
    meta: { filter: 'range', help: 'Lowest spell level at which any class gets this spell' },
    cell: (c) => {
      const v = c.getValue()
      return v == null ? <Muted /> : <span className="level-pip">{v}</span>
    },
  }),
  type: col.accessor((s) => s.type.map(capitalize), {
    id: 'type',
    header: 'Type',
    size: 150,
    sortingFn: listSort,
    meta: { filter: 'multi', options: ['Arcane', 'Divine', 'Mythic'], help: 'Arcane, divine, or mythic spellbook only' },
    cell: (c) => <TypeBadges types={c.row.original.type} />,
  }),
  classes: col.accessor((s) => [...s.classes.map((x) => x.class), ...s.mythic.map((m) => `${m.class} (mythic)`)], {
    id: 'classes',
    header: 'Classes',
    size: 240,
    sortingFn: lengthSort,
    meta: {
      label: 'Available to class',
      filter: 'multi',
      help: 'Classes (and mythic paths) that can cast it, with the spell level for each. Sorts by number of classes.',
    },
    cell: (c) => <ClassList spell={c.row.original} />,
  }),
  descriptors: col.accessor('descriptors', {
    id: 'descriptors',
    header: 'Descriptors',
    size: 125,
    sortingFn: listSort,
    meta: { filter: 'multi' },
    cell: (c) => <BadgeList items={c.getValue()} />,
  }),
  area: col.accessor((s) => s.areaKind ?? undefined, {
    id: 'area',
    header: 'Area',
    size: 115,
    sortUndefined: 'last',
    meta: { filter: 'multi', help: 'Shape of the area; hover a cell for the full targeting text' },
    cell: (c) => (c.getValue() ? <span title={c.row.original.area ?? undefined}>{c.getValue()}</span> : <Muted />),
  }),
  duration: col.accessor('duration', {
    id: 'duration',
    header: 'Duration',
    size: 135,
    sortDescFirst: false,
    sortingFn: (a, b) => durationLength(a.original.duration[0]) - durationLength(b.original.duration[0]),
    meta: { filter: 'multi', options: DURATIONS, help: 'How long the spell or its main effect lasts. Sorts by length at caster level 10.' },
    cell: (c) => {
      const v = c.getValue().join(' or ')
      return v === 'Not stated' ? <Muted>{v}</Muted> : v
    },
  }),
  save: col.accessor((s) => s.saves, {
    id: 'save',
    header: 'Save',
    size: 150,
    sortingFn: (a, b) => (a.original.save ?? '~').localeCompare(b.original.save ?? '~'),
    meta: { filter: 'multi', options: ['Fortitude', 'Reflex', 'Will', 'None'], help: 'Saving throw; filter by save type' },
    cell: (c) => c.row.original.save ?? <Muted>None</Muted>,
  }),
  bonusTypes: col.accessor('bonusTypes', {
    id: 'bonusTypes',
    header: 'Buff type',
    size: 135,
    sortingFn: listSort,
    meta: {
      filter: 'multi',
      options: BONUS_TYPE_ORDER,
      help: 'Type of the bonuses the spell grants. Bonuses of the same type do not stack (except dodge and untyped).',
    },
    cell: (c) => <BadgeList items={c.getValue()} tone="gold" />,
  }),
  bonusStats: col.accessor('bonusStats', {
    id: 'bonusStats',
    header: 'Affected stats',
    size: 230,
    sortingFn: listSort,
    meta: { filter: 'multi', help: 'Stats the spell text gives a bonus to, and effects it grants (damage reduction, concealment…)' },
    cell: (c) => <BadgeList items={c.getValue()} tone="green" />,
  }),
  penaltyStats: col.accessor('penaltyStats', {
    id: 'penaltyStats',
    header: 'Affected stats',
    size: 230,
    sortingFn: listSort,
    meta: { filter: 'multi', help: 'Stats the spell text gives a penalty to' },
    cell: (c) => <BadgeList items={c.getValue()} tone="red" />,
  }),
  targetsAllies: col.accessor('targetsAllies', {
    id: 'targetsAllies',
    header: 'Targets allies?',
    size: 140,
    meta: {
      filter: 'boolean',
      booleanLabels: ['Yes', 'No'],
      help: 'Whether allies caught in the area are affected too (friendly fire)',
    },
    cell: (c) => (c.getValue() ? <Badge tone="red">Yes</Badge> : <Muted>No</Muted>),
  }),
  damageTypes: col.accessor('damageTypes', {
    id: 'damageTypes',
    header: 'Damage type',
    size: 150,
    sortingFn: listSort,
    meta: { filter: 'multi' },
    cell: (c) => <BadgeList items={c.getValue()} tone="orange" />,
  }),
  conditions: col.accessor('conditions', {
    id: 'conditions',
    header: 'Conditions',
    size: 200,
    sortingFn: listSort,
    meta: { filter: 'multi', help: 'Conditions the spell can inflict' },
    cell: (c) => <BadgeList items={c.getValue()} tone="red" />,
  }),
  // ----- extra columns, hidden by default
  school: col.accessor((s) => s.school ?? undefined, {
    id: 'school',
    header: 'School',
    size: 130,
    sortUndefined: 'last',
    meta: { filter: 'multi' },
    cell: (c) => c.getValue() ?? <Muted />,
  }),
  castingTime: col.accessor((s) => s.castingTime ?? undefined, {
    id: 'castingTime',
    header: 'Casting time',
    size: 140,
    sortUndefined: 'last',
    meta: { filter: 'multi', options: ['Free action', 'Swift action', 'Standard action', 'Full-round action'] },
    cell: (c) => c.getValue() ?? <Muted />,
  }),
  spellResistance: col.accessor((s) => s.spellResistance ?? undefined, {
    id: 'spellResistance',
    header: 'Spell resistance',
    size: 150,
    sortUndefined: 'last',
    meta: { filter: 'multi', options: ['Yes', 'No', 'Varies'], help: "Whether the target's spell resistance can stop the spell" },
    cell: (c) => c.getValue() ?? <Muted />,
  }),
  groups: col.accessor((s) => s.groups.map(groupLabel), {
    id: 'groups',
    header: 'Groups',
    size: 170,
    sortingFn: listSort,
    meta: { label: 'Also in groups', filter: 'multi', options: GROUPS.map((g) => g.label), help: 'Every group this spell belongs to' },
    cell: (c) => <BadgeList items={c.getValue()} />,
  }),
  summary: col.accessor('summary', {
    id: 'summary',
    header: 'Summary',
    size: 420,
    enableSorting: false,
    meta: { filter: 'text' },
    cell: (c) => <span className="line-clamp-3 text-[13px] leading-5 text-parchment-300">{c.getValue()}</span>,
  }),
}

// ----- group-specific "effect" and "amount" columns
const effectCol = (
  accessor: (s: Spell) => string[] | string | null,
  help: string,
  tone?: 'red' | 'green',
  filter: 'multi' | 'text' = 'multi',
) =>
  col.accessor(
    (s) => {
      const v = accessor(s)
      return Array.isArray(v) ? v : (v ?? undefined)
    },
    {
      id: 'effect',
      header: 'Effect',
      size: 230,
      sortUndefined: 'last',
      sortingFn: (a, b, id) => {
        const str = (v: unknown) => (Array.isArray(v) ? v.join(', ') : String(v ?? ''))
        return str(a.getValue(id)).localeCompare(str(b.getValue(id)))
      },
      meta: { filter, help },
      cell: (c) => {
        const v = c.getValue()
        if (Array.isArray(v)) return <BadgeList items={v} tone={tone} />
        return v ?? <Muted />
      },
    },
  )

const amountCol = (accessor: (s: Spell) => string | null, help: string) =>
  col.accessor((s) => accessor(s) ?? undefined, {
    id: 'amount',
    header: 'Amount',
    size: 170,
    sortUndefined: 'last',
    sortingFn: amountSort,
    meta: { filter: 'text', help: `${help} Sorting uses the average at caster level 10.` },
    cell: (c) => {
      const v = c.getValue()
      if (!v) return <Muted />
      const est = estimateAmount(v)
      return (
        <span className="font-mono text-[12.5px] text-parchment-100" title={est != null ? `≈ ${Math.round(est)} on average at caster level 10` : undefined}>
          {v}
        </span>
      )
    },
  })

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyCol = ColumnDef<Spell, any>

interface GroupTable {
  columns: AnyCol[]
  /** Columns shown by default, from columns.md. */
  visible: string[]
}

const extras = [common.school, common.castingTime, common.spellResistance, common.groups, common.summary]
const base = ['name', 'level', 'type', 'classes', 'descriptors']

export function columnsFor(tab: SpellTab): GroupTable {
  switch (tab) {
    case 'all':
      return {
        columns: [
          ...pick(base), { ...common.groups, meta: { ...common.groups.meta, label: 'Groups' } },
          common.area, common.duration, common.save, common.damageTypes, common.conditions,
          common.bonusTypes,
          // both are headed "Affected stats" on their own pages, so tell them apart here
          { ...common.bonusStats, header: 'Stats raised' },
          { ...common.penaltyStats, header: 'Stats lowered' },
          common.school, common.castingTime, common.spellResistance, common.summary,
        ],
        visible: [...base, 'groups', 'area', 'duration', 'save'],
      }
    case 'buff':
      return {
        columns: [...pick(base), common.area, common.duration, common.bonusTypes, common.bonusStats, ...extras],
        visible: [...base, 'area', 'duration', 'bonusTypes', 'bonusStats'],
      }
    case 'debuff':
      return {
        columns: [...pick(base), common.area, common.duration, common.save, common.penaltyStats, common.conditions, ...extras],
        visible: [...base, 'area', 'duration', 'save', 'penaltyStats'],
      }
    case 'control':
      return {
        columns: [
          ...pick(base), common.area, common.duration, common.save, common.targetsAllies,
          effectCol((s) => s.conditions, 'Conditions the spell inflicts', 'red'),
          common.penaltyStats, ...extras,
        ],
        visible: [...base, 'area', 'duration', 'save', 'targetsAllies', 'effect'],
      }
    case 'heal':
      return {
        columns: [
          ...pick(base), common.area, common.duration, common.save,
          effectCol((s) => s.healEffects, 'What the spell restores or removes', 'green'),
          amountCol((s) => s.healAmount, 'Hit points healed.'),
          ...extras,
        ],
        visible: [...base, 'area', 'duration', 'save', 'effect', 'amount'],
      }
    case 'damage':
      return {
        columns: [
          ...pick(base), common.damageTypes, common.area, common.duration, common.save, common.targetsAllies,
          effectCol((s) => s.conditions, 'Conditions the spell can inflict on top of the damage', 'red'),
          amountCol((s) => s.damageAmount, 'Damage dealt.'),
          ...extras,
        ],
        visible: [...base, 'damageTypes', 'area', 'duration', 'save', 'targetsAllies', 'effect', 'amount'],
      }
    case 'summon':
      return {
        columns: [
          ...pick(base), common.duration,
          effectCol((s) => s.summoned, 'Creature summoned', undefined, 'text'),
          amountCol((s) => s.summonAmount, 'Number of creatures.'),
          common.area, ...extras,
        ],
        visible: [...base, 'duration', 'effect', 'amount'],
      }
    case 'utility':
      return {
        columns: [...pick(base), common.area, common.duration, common.save, ...extras],
        visible: [...base, 'area', 'duration', 'save', 'summary'],
      }
  }
}

function pick(ids: string[]): AnyCol[] {
  return ids.map((id) => common[id as keyof typeof common] as AnyCol)
}
