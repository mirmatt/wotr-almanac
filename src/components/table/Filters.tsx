import { useMemo, useState } from 'react'
import type { Column } from '@tanstack/react-table'
import { Check, ChevronDown, X } from 'lucide-react'
import { Popover } from './Popover'

export function ColumnFilter<T>({ column, options }: { column: Column<T, unknown>; options: [string, number][] }) {
  switch (column.columnDef.meta?.filter) {
    case 'text':
      return <TextFilter column={column} />
    case 'multi':
      return <MultiFilter column={column} options={options} />
    case 'range':
      return <RangeFilter column={column} />
    case 'boolean':
      return <BooleanFilter column={column} />
    default:
      return null
  }
}

function TextFilter<T>({ column }: { column: Column<T, unknown> }) {
  const value = (column.getFilterValue() as string) ?? ''
  return (
    <div className="relative">
      <input
        className={`field ${value ? 'border-gold-600 pr-6' : ''}`}
        value={value}
        onChange={(e) => column.setFilterValue(e.target.value || undefined)}
        placeholder="Contains…"
        aria-label={`Filter ${column.id}`}
      />
      {value && <ClearButton onClick={() => column.setFilterValue(undefined)} />}
    </div>
  )
}

function RangeFilter<T>({ column }: { column: Column<T, unknown> }) {
  const [min, max] = (column.getFilterValue() as [number?, number?]) ?? []
  const set = (i: 0 | 1, raw: string) => {
    const next: [number?, number?] = [min, max]
    next[i] = raw === '' ? undefined : Number(raw)
    column.setFilterValue(next)
  }
  const cls = 'field px-1.5 text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none'
  return (
    <div className="flex items-center gap-1">
      <input className={`${cls} ${min != null ? 'border-gold-600' : ''}`} type="number" min={0} max={9} value={min ?? ''} onChange={(e) => set(0, e.target.value)} placeholder="0" aria-label="Minimum" />
      <span className="text-parchment-600">–</span>
      <input className={`${cls} ${max != null ? 'border-gold-600' : ''}`} type="number" min={0} max={9} value={max ?? ''} onChange={(e) => set(1, e.target.value)} placeholder="9" aria-label="Maximum" />
    </div>
  )
}

function BooleanFilter<T>({ column }: { column: Column<T, unknown> }) {
  const [yes, no] = column.columnDef.meta?.booleanLabels ?? ['Yes', 'No']
  const v = column.getFilterValue() as boolean | undefined
  return (
    <select
      className={`field cursor-pointer ${v != null ? 'border-gold-600 text-gold-200' : 'text-parchment-500'}`}
      value={v == null ? '' : String(v)}
      onChange={(e) => column.setFilterValue(e.target.value === '' ? undefined : e.target.value === 'true')}
      aria-label={`Filter ${column.id}`}
    >
      <option value="">Any</option>
      <option value="true">{yes}</option>
      <option value="false">{no}</option>
    </select>
  )
}

function MultiFilter<T>({ column, options }: { column: Column<T, unknown>; options: [string, number][] }) {
  const selected = (column.getFilterValue() as string[]) ?? []
  const [query, setQuery] = useState('')
  const shown = useMemo(() => options.filter(([o]) => o.toLowerCase().includes(query.toLowerCase())), [options, query])
  const toggle = (o: string) => {
    const next = selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o]
    column.setFilterValue(next.length ? next : undefined)
  }

  return (
    <Popover
      className="w-64"
      trigger={({ toggle: t, open }) => (
        <button
          type="button"
          onClick={t}
          className={`field flex cursor-pointer items-center justify-between gap-1 text-left ${selected.length ? 'border-gold-600 text-gold-200' : 'text-parchment-500'}`}
          aria-expanded={open}
        >
          <span className="truncate">{selected.length ? selected.join(', ') : 'Any'}</span>
          {selected.length > 1 && <span className="rounded bg-gold-500/20 px-1 text-[10px] text-gold-200">{selected.length}</span>}
          <ChevronDown className="size-3.5 shrink-0 opacity-70" />
        </button>
      )}
    >
      <div className="flex flex-col gap-1">
        {options.length > 8 && (
          <input className="field h-8 text-[13px]" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" autoFocus />
        )}
        <div className="max-h-72 overflow-y-auto">
          {shown.map(([o, count]) => {
            const on = selected.includes(o)
            return (
              <button
                type="button"
                key={o}
                onClick={() => toggle(o)}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-ink-700 ${on ? 'text-gold-200' : 'text-parchment-200'}`}
              >
                <span className={`flex size-4 shrink-0 items-center justify-center rounded border ${on ? 'border-gold-500 bg-gold-500 text-ink-950' : 'border-ink-500'}`}>
                  {on && <Check className="size-3" strokeWidth={3} />}
                </span>
                <span className="flex-1 truncate">{o}</span>
                <span className="text-xs text-parchment-500 tabular-nums">{count}</span>
              </button>
            )
          })}
          {!shown.length && <p className="px-2 py-3 text-xs text-parchment-500">No options</p>}
        </div>
        {selected.length > 0 && (
          <div className="flex justify-end border-t border-ink-700 pt-1">
            <button type="button" className="btn-ghost h-7 text-xs" onClick={() => column.setFilterValue(undefined)}>
              Clear selection
            </button>
          </div>
        )}
      </div>
    </Popover>
  )
}

function ClearButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="absolute top-1/2 right-1 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-parchment-400 hover:text-gold-200"
      aria-label="Clear filter"
    >
      <X className="size-3.5" />
    </button>
  )
}
