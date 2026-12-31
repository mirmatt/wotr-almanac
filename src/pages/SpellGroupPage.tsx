import { useMemo } from 'react'
import { DataTable } from '../components/table/DataTable'
import { spellsInTab, TABS, type Spell, type SpellTab } from '../data/spells'
import { columnsFor } from '../spells/columns'
import { SpellDetail } from '../spells/SpellDetail'

const searchText = (s: Spell) => `${s.name}\n${s.summary}\n${s.description}`
const rowId = (s: Spell) => s.id

export function SpellGroupPage({ tab }: { tab: SpellTab }) {
  const info = TABS.find((t) => t.id === tab)!
  const data = useMemo(() => spellsInTab(tab), [tab])
  const { columns, visible } = useMemo(() => columnsFor(tab), [tab])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5">
      <header>
        <p className="mb-1 text-[11px] font-semibold tracking-[0.14em] text-gold-500 uppercase">Spells</p>
        <h1 className="font-display text-[28px] leading-tight font-bold text-parchment-50">{info.label}</h1>
        <p className="mt-1 text-[14px] text-parchment-400">
          {info.blurb} <span className="text-parchment-500">Click a row for the full description.</span>
        </p>
      </header>
      <DataTable
        data={data}
        columns={columns}
        storageKey={`spells:${tab}`}
        defaultVisible={visible}
        defaultSorting={[
          { id: 'level', desc: false },
          { id: 'name', desc: false },
        ]}
        getRowId={rowId}
        searchText={searchText}
        renderDetail={(s) => <SpellDetail spell={s} />}
        itemLabel="spells"
      />
    </div>
  )
}
