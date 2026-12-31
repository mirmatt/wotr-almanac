import { Fragment, useMemo, useState, type ReactNode } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type ColumnSizingState,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown, Columns3, FilterX, RotateCcw, Search, X } from 'lucide-react'
import { usePersistentState } from '../../hooks/usePersistentState'
import { ColumnFilter } from './Filters'
import { Popover } from './Popover'
import { FILTER_FNS } from './types'

interface DataTableProps<T> {
  data: T[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[]
  /** Prefix for the localStorage keys that remember this table's layout. */
  storageKey: string
  /** Column ids visible when the user has not customised the table. */
  defaultVisible: string[]
  defaultSorting?: SortingState
  getRowId: (row: T) => string
  /** Text matched by the search box. */
  searchText: (row: T) => string
  /** Content shown when a row is expanded. */
  renderDetail?: (row: T) => ReactNode
  itemLabel?: string
}

export function DataTable<T>({
  data,
  columns,
  storageKey,
  defaultVisible,
  defaultSorting = [],
  getRowId,
  searchText,
  renderDetail,
  itemLabel = 'rows',
}: DataTableProps<T>) {
  const columnIds = useMemo(() => new Set(columns.map((c) => c.id!)), [columns])
  const defaultVisibility = useMemo<VisibilityState>(
    () => Object.fromEntries(columns.map((c) => [c.id!, defaultVisible.includes(c.id!)])),
    [columns, defaultVisible],
  )
  const [visibility, setVisibility] = usePersistentState<VisibilityState>(`${storageKey}:visibility`, defaultVisibility)
  const [sizing, setSizing] = usePersistentState<ColumnSizingState>(`${storageKey}:sizing`, {})
  const [savedSorting, setSorting] = usePersistentState<SortingState>(`${storageKey}:sorting`, defaultSorting)
  // v2: the filter values changed when the spell data was normalised, so older saved filters are ignored.
  const [savedFilters, setFilters] = usePersistentState<ColumnFiltersState>(`${storageKey}:filters:v2`, [])
  const [search, setSearch] = usePersistentState(`${storageKey}:search`, '')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  // Saved state may name columns that no longer exist (after an update): ignore those.
  const sorting = useMemo(() => savedSorting.filter((s) => columnIds.has(s.id)), [savedSorting, columnIds])
  const filters = useMemo(() => savedFilters.filter((f) => columnIds.has(f.id)), [savedFilters, columnIds])

  const searched = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? data.filter((r) => searchText(r).toLowerCase().includes(q)) : data
  }, [data, search, searchText])

  // Each column gets the filter function matching its filter widget.
  const columnsWithFilters = useMemo(
    () =>
      columns.map((c) => {
        const kind = c.meta?.filter
        return { ...c, enableColumnFilter: !!kind, ...(kind && !c.filterFn ? { filterFn: FILTER_FNS[kind] } : {}) }
      }),
    [columns],
  )

  const table = useReactTable({
    data: searched,
    columns: columnsWithFilters,
    getRowId,
    state: { columnVisibility: { ...defaultVisibility, ...visibility }, columnSizing: sizing, sorting, columnFilters: filters },
    onColumnVisibilityChange: setVisibility,
    onColumnSizingChange: setSizing,
    onSortingChange: setSorting,
    onColumnFiltersChange: setFilters,
    defaultColumn: { minSize: 70, size: 150, maxSize: 900 },
    columnResizeMode: 'onChange',
    enableMultiSort: true,
    isMultiSortEvent: (e) => (e as MouseEvent).shiftKey,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  // Options (with counts) for every multi-select filter.
  const options = useMemo(() => {
    const out: Record<string, [string, number][]> = {}
    for (const col of table.getAllLeafColumns()) {
      const meta = col.columnDef.meta
      if (meta?.filter !== 'multi') continue
      const counts = new Map<string, number>()
      for (const row of table.getCoreRowModel().rows) {
        const v = row.getValue<unknown>(col.id)
        for (const x of Array.isArray(v) ? v : v == null ? [] : [v]) counts.set(String(x), (counts.get(String(x)) ?? 0) + 1)
      }
      const keys = meta.options
        ? meta.options.filter((o) => counts.has(o))
        : [...counts.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      out[col.id] = keys.map((k) => [k, counts.get(k)!])
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, searched, columns])

  const rows = table.getRowModel().rows
  const leafColumns = table.getVisibleLeafColumns()
  const activeFilters = filters.length + (search ? 1 : 0)

  const resetLayout = () => {
    setVisibility(defaultVisibility)
    setSizing({})
    setSorting(defaultSorting)
  }
  const clearFilters = () => {
    setFilters([])
    setSearch('')
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-80 max-w-full">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-parchment-500" />
          <input
            className="h-9 w-full rounded-lg border border-ink-600 bg-ink-850 pr-8 pl-9 text-[13px] text-parchment-100 placeholder:text-parchment-500 transition-colors hover:border-ink-500 focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20 focus:outline-none"
            placeholder={`Search ${itemLabel} by name or text…`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-parchment-400 hover:text-gold-200"
              aria-label="Clear search"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <span className="text-[13px] text-parchment-400">
          <span className="font-semibold text-parchment-100 tabular-nums">{rows.length}</span>
          {rows.length !== data.length && <span className="tabular-nums"> of {data.length}</span>} {itemLabel}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {activeFilters > 0 && (
            <button type="button" onClick={clearFilters} className="btn-ghost">
              <FilterX className="size-4" />
              Clear {activeFilters} filter{activeFilters > 1 ? 's' : ''}
            </button>
          )}
          <Popover
            align="right"
            className="w-64"
            trigger={({ toggle, open }) => (
              <button type="button" onClick={toggle} className="btn" aria-expanded={open}>
                <Columns3 className="size-4" />
                Columns
              </button>
            )}
          >
            <p className="px-2 pt-1 pb-1.5 text-[11px] font-semibold tracking-wider text-parchment-500 uppercase">Visible columns</p>
            <div className="max-h-[60vh] overflow-y-auto">
              {table.getAllLeafColumns().map((col) => (
                <label
                  key={col.id}
                  className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] ${
                    col.getCanHide() ? 'cursor-pointer text-parchment-200 hover:bg-ink-700' : 'text-parchment-500'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="size-3.5 accent-gold-500"
                    checked={col.getIsVisible()}
                    disabled={!col.getCanHide()}
                    onChange={col.getToggleVisibilityHandler()}
                  />
                  {col.columnDef.meta?.label ?? String(col.columnDef.header)}
                </label>
              ))}
            </div>
            <div className="mt-1 flex justify-between border-t border-ink-700 pt-1">
              <button type="button" className="btn-ghost h-7 text-xs" onClick={() => table.toggleAllColumnsVisible(true)}>
                Show all
              </button>
              <button type="button" className="btn-ghost h-7 text-xs" onClick={resetLayout}>
                <RotateCcw className="size-3.5" />
                Reset layout
              </button>
            </div>
          </Popover>
        </div>
      </div>

      {/* table */}
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-ink-700 bg-ink-900">
        <table className="table-fixed border-separate border-spacing-0" style={{ width: table.getTotalSize(), minWidth: '100%' }}>
          <colgroup>
            {leafColumns.map((c) => (
              <col key={c.id} style={{ width: c.getSize() }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-20">
            {table.getHeaderGroups().map((hg) => (
              <Fragment key={hg.id}>
                <tr className="bg-ink-800">
                  {hg.headers.map((header) => {
                    const sorted = header.column.getIsSorted()
                    const canSort = header.column.getCanSort()
                    const SortIcon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronsUpDown
                    return (
                      <th key={header.id} className="group/th relative px-3 pt-3 pb-2 text-left align-bottom" title={header.column.columnDef.meta?.help}>
                        {!header.isPlaceholder && (
                          <button
                            type="button"
                            disabled={!canSort}
                            onClick={header.column.getToggleSortingHandler()}
                            className={`flex max-w-full items-center gap-1.5 text-left text-[11px] font-semibold tracking-[0.08em] uppercase select-none ${
                              sorted ? 'text-gold-300' : 'text-parchment-400'
                            } enabled:cursor-pointer enabled:hover:text-gold-200`}
                            title={canSort ? 'Click to sort, Shift+click to sort by several columns' : undefined}
                          >
                            <span className="truncate">{flexRender(header.column.columnDef.header, header.getContext())}</span>
                            {canSort && (
                              <SortIcon className={`size-3.5 shrink-0 ${sorted ? '' : 'opacity-0 transition-opacity group-hover/th:opacity-60'}`} />
                            )}
                            {sorted && sorting.length > 1 && (
                              <span className="text-[10px] text-gold-400 tabular-nums">{header.column.getSortIndex() + 1}</span>
                            )}
                          </button>
                        )}
                      </th>
                    )
                  })}
                </tr>
                <tr className="bg-ink-800">
                  {hg.headers.map((header) => (
                    <th key={header.id} className="relative border-b border-ink-600 px-3 pt-0 pb-3 text-left align-top font-normal">
                      {header.column.getCanFilter() && <ColumnFilter column={header.column} options={options[header.column.id] ?? []} />}
                      {header.column.getCanResize() && (
                        // the handle spans both header rows (it sits on the filter cell and reaches up)
                        <div
                          onMouseDown={header.getResizeHandler()}
                          onTouchStart={header.getResizeHandler()}
                          onDoubleClick={() => header.column.resetSize()}
                          className="group/rs absolute right-0 bottom-0 z-10 flex h-[calc(100%+2.5rem)] w-3 translate-x-1/2 cursor-col-resize touch-none justify-center select-none"
                          title="Drag to resize, double-click to reset"
                        >
                          <span
                            className={`h-full transition-colors ${
                              header.column.getIsResizing() ? 'w-0.5 bg-gold-400' : 'w-px bg-ink-700 group-hover/rs:w-0.5 group-hover/rs:bg-gold-500'
                            }`}
                          />
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              </Fragment>
            ))}
          </thead>
          <tbody>
            {rows.map((row) => {
              const open = !!expanded[row.id]
              return (
                <Fragment key={row.id}>
                  <tr
                    className={`transition-colors ${renderDetail ? 'cursor-pointer' : ''} ${open ? 'bg-gold-500/[0.07]' : 'hover:bg-ink-800/70'}`}
                    onClick={renderDetail ? () => setExpanded((e) => ({ ...e, [row.id]: !e[row.id] })) : undefined}
                    aria-expanded={renderDetail ? open : undefined}
                  >
                    {row.getVisibleCells().map((cell, i) => (
                      <td
                        key={cell.id}
                        className={`overflow-hidden border-b px-3 py-2.5 align-top text-[13.5px] leading-6 break-words text-parchment-200 ${
                          open ? 'border-b-transparent' : 'border-b-ink-750'
                        } ${i === 0 ? `border-l-2 ${open ? 'border-l-gold-500' : 'border-l-transparent'}` : ''}`}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                  {open && renderDetail && (
                    <tr className="bg-gold-500/[0.07]">
                      <td colSpan={leafColumns.length} className="border-b border-l-2 border-b-ink-700 border-l-gold-500 p-0">
                        {/* sticky so the detail stays in view when the table is scrolled sideways */}
                        <div className="sticky left-0 max-w-[min(100vw-18rem,72rem)] px-5 pt-1 pb-5">{renderDetail(row.original)}</div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            {!rows.length && (
              <tr>
                <td colSpan={leafColumns.length} className="px-4 py-16 text-center text-parchment-400">
                  No {itemLabel} match the current filters.
                  {activeFilters > 0 && (
                    <button type="button" onClick={clearFilters} className="btn-ghost ml-2">
                      Clear filters
                    </button>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
