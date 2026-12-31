import type { FilterFn, RowData, SortingFn } from '@tanstack/react-table'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type FilterKind = 'text' | 'multi' | 'range' | 'boolean'

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Label shown in the column picker (defaults to the header text). */
    label?: string
    /** Short explanation shown as the header tooltip. */
    help?: string
    /** Which filter widget the column gets. Omit for no filter. */
    filter?: FilterKind
    /** Fixed option order for `multi` filters; otherwise options come from the data. */
    options?: string[]
    /** Text for true/false in `boolean` filters. */
    booleanLabels?: [string, string]
  }
}

/** Matches when the cell value (scalar or array) contains any of the selected options. */
export const multiFilter: FilterFn<any> = (row, columnId, selected: string[]) => {
  if (!selected?.length) return true
  const v = row.getValue<unknown>(columnId)
  const values = Array.isArray(v) ? v : v == null ? [] : [v]
  return values.some((x) => selected.includes(String(x)))
}
multiFilter.autoRemove = (v: string[] | undefined) => !v?.length

/** [min, max] inclusive; either end may be undefined. */
export const rangeFilter: FilterFn<any> = (row, columnId, [min, max]: [number?, number?]) => {
  const v = row.getValue<number | undefined>(columnId)
  if (v == null) return min == null && max == null
  return (min == null || v >= min) && (max == null || v <= max)
}
rangeFilter.autoRemove = (v: [number?, number?] | undefined) => !v || (v[0] == null && v[1] == null)

export const booleanFilter: FilterFn<any> = (row, columnId, value: boolean | undefined) =>
  value == null || row.getValue<boolean>(columnId) === value
booleanFilter.autoRemove = (v: boolean | undefined) => v == null

export const textFilter: FilterFn<any> = (row, columnId, value: string) => {
  if (!value) return true
  const v = row.getValue<unknown>(columnId)
  const s = Array.isArray(v) ? v.join(' ') : String(v ?? '')
  return s.toLowerCase().includes(value.toLowerCase())
}
textFilter.autoRemove = (v: string | undefined) => !v

/**
 * Rough average of an amount like "1d6/CL (max 10d6)" or "1d8 +1/CL (max +5)"
 * evaluated at caster level 10, so amounts can be sorted meaningfully.
 */
export function estimateAmount(amount: string | null | undefined, casterLevel = 10): number | undefined {
  if (!amount) return undefined
  // "8d6 + 24d6": separate rolls (spaces on both sides, unlike the bonus in "1d8 +1/CL")
  const rolls = amount.split(' + ')
  if (rolls.length > 1) return rolls.reduce((sum, r) => sum + (estimateAmount(r, casterLevel) ?? 0), 0)
  const a = amount.replace(/\s+/g, ' ')
  const dice = a.match(/^(\d+)d(\d+)([+-]\d+)?/)
  const flat = a.match(/^(\d+)/)
  const perDiv = (s: string | undefined) => (s ? Number(s) : 1)
  let base: number
  if (dice) base = (Number(dice[1]) * (Number(dice[2]) + 1)) / 2 + Number(dice[3] ?? 0)
  else if (flat) base = Number(flat[1])
  else return undefined

  // "XdY/CL" or "XdY/2 CL": the dice scale with level
  const scale = a.match(/^[^ +]*\/(\d )?CL/)
  if (scale) base *= casterLevel / perDiv(scale[1]?.trim())

  const max = a.match(/\(max \+?(\d+)(?:d(\d+))?/)
  // "+N/CL": a bonus that scales with level, capped by "(max +M)"
  const plus = a.match(/\+(\d+)\/(\d )?CL/)
  if (plus) {
    let bonus = (Number(plus[1]) * casterLevel) / perDiv(plus[2]?.trim())
    if (max && /\(max \+/.test(a)) bonus = Math.min(bonus, Number(max[1]))
    return base + bonus
  }
  if (max) {
    const cap = max[2] ? (Number(max[1]) * (Number(max[2]) + 1)) / 2 : Number(max[1])
    base = Math.min(base, cap)
  }
  return base
}

export const amountSort: SortingFn<any> = (a, b, columnId) => {
  const x = estimateAmount(a.getValue<string>(columnId)) ?? -1
  const y = estimateAmount(b.getValue<string>(columnId)) ?? -1
  return x - y
}

export const lengthSort: SortingFn<any> = (a, b, columnId) =>
  (a.getValue<unknown[]>(columnId)?.length ?? 0) - (b.getValue<unknown[]>(columnId)?.length ?? 0)

export const listSort: SortingFn<any> = (a, b, columnId) => {
  const x = (a.getValue<string[]>(columnId) ?? []).join(', ')
  const y = (b.getValue<string[]>(columnId) ?? []).join(', ')
  if (!x && y) return 1
  if (x && !y) return -1
  return x.localeCompare(y)
}

export const FILTER_FNS: Record<FilterKind, FilterFn<any>> = {
  text: textFilter,
  multi: multiFilter,
  range: rangeFilter,
  boolean: booleanFilter,
}
