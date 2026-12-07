import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Columns,
  Download,
  ChevronLeft,
  ChevronRight,
  Inbox,
  CheckSquare,
  X
} from 'lucide-react';
import {
  computeSelectionMetrics,
  dedupeSelectionKeys,
  mergeSelectionKeys,
  removeSelectionKeys,
  toggleSelectionKey,
} from '../../utils/qrSelection';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  exportValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  align?: 'left' | 'center' | 'right';
  defaultVisible?: boolean;
  className?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  rowKey: (row: T, index: number) => string | number;
  loading?: boolean;
  loadingText?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  searchPlaceholder?: string;
  searchableKeys?: (row: T) => string[];
  externalSearch?: string;
  onExternalSearchChange?: (val: string) => void;
  toolbarFilters?: React.ReactNode;
  toolbarActions?: React.ReactNode;
  exportFilename?: string;
  onExport?: () => void;
  pageSizeOptions?: number[];
  defaultPageSize?: number;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  renderMobileCard?: (row: T, index: number) => React.ReactNode;
  title?: string;
  subtitle?: string;
  selectable?: boolean;
  selectedKeys?: string[];
  onSelectionChange?: (keys: string[]) => void;
  isRowSelectable?: (row: T) => boolean;
  selectionLabel?: string;
}

export function DataTable<T>({
  data,
  columns,
  rowKey,
  loading = false,
  loadingText = 'Loading operational records...',
  emptyTitle = 'No matching records found',
  emptyDescription = 'Try clearing active filters or register a new record.',
  searchPlaceholder = 'Filter table records...',
  searchableKeys,
  externalSearch,
  onExternalSearchChange,
  toolbarFilters,
  toolbarActions,
  exportFilename,
  onExport,
  pageSizeOptions = [10, 25, 50, 100],
  defaultPageSize = 10,
  onRowClick,
  rowClassName,
  renderMobileCard,
  title,
  subtitle,
  selectable = false,
  selectedKeys = [],
  onSelectionChange,
  isRowSelectable,
  selectionLabel = 'QR Codes',
}: DataTableProps<T>) {
  const [internalSearch, setInternalSearch] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [showColMenu, setShowColMenu] = useState(false);

  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    columns.forEach((c) => {
      map[c.key] = c.defaultVisible !== false;
    });
    return map;
  });

  const searchTerm = externalSearch !== undefined ? externalSearch : internalSearch;
  const setSearchTerm = (val: string) => {
    setPage(1);
    if (onExternalSearchChange) onExternalSearchChange(val);
    else setInternalSearch(val);
  };

  const toggleSort = (col: DataTableColumn<T>) => {
    if (!col.sortable) return;
    if (sortKey !== col.key) {
      setSortKey(col.key);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortKey(null);
    }
    setPage(1);
  };

  const filteredData = useMemo(() => {
    if (!searchTerm.trim() || !searchableKeys) return data;
    const q = searchTerm.toLowerCase().trim();
    return data.filter((row) =>
      searchableKeys(row).some((field) => String(field || '').toLowerCase().includes(q))
    );
  }, [data, searchTerm, searchableKeys]);

  const sortedData = useMemo(() => {
    if (!sortKey) return filteredData;
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return filteredData;

    const copy = [...filteredData];
    copy.sort((a, b) => {
      const va = col.sortValue ? col.sortValue(a) : (a as any)[col.key];
      const vb = col.sortValue ? col.sortValue(b) : (b as any)[col.key];
      const sa = va ?? '';
      const sb = vb ?? '';
      if (typeof sa === 'number' && typeof sb === 'number') {
        return sortDir === 'asc' ? sa - sb : sb - sa;
      }
      const cmp = String(sa).localeCompare(String(sb), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filteredData, sortKey, sortDir, columns]);

  const totalRows = sortedData.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pagedData = sortedData.slice(startIdx, startIdx + pageSize);

  const activeColumns = columns.filter((c) => visibleCols[c.key] !== false);

  const normalizedSelectedKeys = useMemo(
    () => (selectable ? dedupeSelectionKeys(selectedKeys) : []),
    [selectable, selectedKeys],
  );
  const selectedKeySet = useMemo(() => new Set(normalizedSelectedKeys), [normalizedSelectedKeys]);

  const rowEligible = (row: T) => (isRowSelectable ? isRowSelectable(row) : true);

  const pageEligibleKeys = useMemo(() => {
    if (!selectable) return [];
    const keys: string[] = [];
    pagedData.forEach((row, idx) => {
      if (rowEligible(row)) {
        keys.push(String(rowKey(row, startIdx + idx)));
      }
    });
    return dedupeSelectionKeys(keys);
  }, [selectable, pagedData, startIdx, rowKey, isRowSelectable]);

  const allResultEligibleKeys = useMemo(() => {
    if (!selectable) return [];
    const keys: string[] = [];
    sortedData.forEach((row, idx) => {
      if (rowEligible(row)) {
        keys.push(String(rowKey(row, idx)));
      }
    });
    return dedupeSelectionKeys(keys);
  }, [selectable, sortedData, rowKey, isRowSelectable]);

  const pageMetrics = useMemo(
    () => computeSelectionMetrics(pageEligibleKeys, normalizedSelectedKeys),
    [pageEligibleKeys, normalizedSelectedKeys],
  );
  const allResultsMetrics = useMemo(
    () => computeSelectionMetrics(allResultEligibleKeys, normalizedSelectedKeys),
    [allResultEligibleKeys, normalizedSelectedKeys],
  );

  const masterCheckboxRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (masterCheckboxRef.current) {
      masterCheckboxRef.current.indeterminate = pageMetrics.someSelectedOnScope;
    }
  }, [pageMetrics.someSelectedOnScope]);

  const handleToggleRowKey = (key: string, checked: boolean) => {
    if (!onSelectionChange) return;
    onSelectionChange(toggleSelectionKey(normalizedSelectedKeys, key, checked));
  };

  const handleTogglePage = (checked: boolean) => {
    if (!onSelectionChange || pageEligibleKeys.length === 0) return;
    if (checked) {
      onSelectionChange(mergeSelectionKeys(normalizedSelectedKeys, pageEligibleKeys));
    } else {
      onSelectionChange(removeSelectionKeys(normalizedSelectedKeys, pageEligibleKeys));
    }
  };

  const handleSelectAllResults = () => {
    if (!onSelectionChange || allResultEligibleKeys.length === 0) return;
    onSelectionChange(mergeSelectionKeys(normalizedSelectedKeys, allResultEligibleKeys));
  };

  const handleClearSelection = () => {
    if (!onSelectionChange) return;
    onSelectionChange([]);
  };

  const handleDefaultCsvExport = () => {
    if (onExport) {
      onExport();
      return;
    }
    const exportCols = activeColumns.filter((c) => c.exportValue || c.sortValue);
    const colsToUse = exportCols.length > 0 ? exportCols : activeColumns;
    const headers = colsToUse.map((c) => `"${c.header.replace(/"/g, '""')}"`).join(',');
    const rows = sortedData.map((row) =>
      colsToUse
        .map((c) => {
          const raw = c.exportValue
            ? c.exportValue(row)
            : c.sortValue
            ? c.sortValue(row)
            : (row as any)[c.key] ?? '';
          return `"${String(raw).replace(/"/g, '""')}"`;
        })
        .join(',')
    );
    const csv = [headers, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportFilename || 'export'}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="card overflow-hidden">
      {(title || searchableKeys || onExternalSearchChange || toolbarFilters || toolbarActions || exportFilename || onExport) && (
        <div className="p-3.5 sm:px-4 border-b border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#111C2E] space-y-3">
          {(title || toolbarActions) && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              {title && (
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-white">{title}</h2>
                  {subtitle && <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">{subtitle}</p>}
                </div>
              )}
              {toolbarActions && <div className="flex flex-wrap items-center gap-2">{toolbarActions}</div>}
            </div>
          )}

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            {searchableKeys || onExternalSearchChange ? (
              <div className="relative flex-1 md:max-w-md w-full">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="input pl-8 py-1.5 md:h-8 text-xs"
                />
              </div>
            ) : (
              <div className="hidden md:block" />
            )}

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              {toolbarFilters}

              {/* Mobile sort control for card layout */}
              {columns.some((c) => c.sortable) && (
                <div className="flex md:hidden items-center gap-1.5 flex-1 min-w-[160px]">
                  <select
                    aria-label="Sort records by"
                    value={sortKey || ''}
                    onChange={(e) => {
                      const nextKey = e.target.value || null;
                      setSortKey(nextKey);
                      setSortDir('asc');
                      setPage(1);
                    }}
                    className="input py-1 text-xs flex-1"
                  >
                    <option value="">Default Order</option>
                    {columns
                      .filter((c) => c.sortable)
                      .map((c) => (
                        <option key={c.key} value={c.key}>
                          Sort: {c.header}
                        </option>
                      ))}
                  </select>
                  {sortKey && (
                    <button
                      type="button"
                      onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                      aria-label={`Sort direction ${sortDir === 'asc' ? 'ascending' : 'descending'}`}
                      className="btn btn-sm btn-secondary shrink-0"
                    >
                      {sortDir === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              )}

              <div className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setShowColMenu((v) => !v)}
                  className="btn btn-sm btn-secondary text-[11px] h-8"
                  title="Toggle visible columns"
                >
                  <Columns className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400" />
                  <span>Columns</span>
                </button>
                {showColMenu && (
                  <>
                    <div className="fixed inset-0 z-20" onClick={() => setShowColMenu(false)} />
                    <div className="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] rounded-lg shadow-xl p-2 z-30 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400 px-2 py-1">
                        Visible Columns
                      </div>
                      {columns.map((c) => (
                        <label
                          key={c.key}
                          className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 dark:hover:bg-[#17243A] text-xs text-[#172033] dark:text-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={visibleCols[c.key] !== false}
                            onChange={() =>
                              setVisibleCols((prev) => ({
                                ...prev,
                                [c.key]: prev[c.key] === false,
                              }))
                            }
                            className="rounded border-slate-300 dark:border-[#24344D] text-[#2563EB] focus:ring-[#2563EB]"
                          />
                          <span className="truncate">{c.header}</span>
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {(exportFilename || onExport) && (
                <button
                  type="button"
                  onClick={handleDefaultCsvExport}
                  className="btn btn-sm btn-secondary text-[11px] md:h-8"
                  title="Export filtered rows to CSV"
                >
                  <Download className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {selectable && !loading && (normalizedSelectedKeys.length > 0 || pageEligibleKeys.length > 0) && (
        <div className="px-3.5 sm:px-4 py-2 border-b border-[#E2E8F0] dark:border-[#24344D] bg-slate-50/90 dark:bg-[#162238] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="md:hidden inline-flex items-center gap-2 min-h-[36px] pr-1 cursor-pointer select-none text-[#172033] dark:text-slate-200 font-medium">
              <input
                type="checkbox"
                checked={pageMetrics.allSelectedOnScope && pageEligibleKeys.length > 0}
                disabled={pageEligibleKeys.length === 0}
                onChange={(e) => handleTogglePage(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-[#24344D] text-[#2563EB] focus:ring-[#2563EB]"
              />
              <span>Select page ({pageEligibleKeys.length})</span>
            </label>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#172033] dark:text-slate-100 tabular-nums">
              <CheckSquare className="w-3.5 h-3.5 text-[#2563EB]" />
              Selected: {normalizedSelectedKeys.length} {selectionLabel}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {allResultEligibleKeys.length > 0 && !allResultsMetrics.allSelectedOnScope && (
              <button
                type="button"
                onClick={handleSelectAllResults}
                className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 hover:underline px-2 py-1 rounded hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
              >
                Select All Results ({allResultEligibleKeys.length})
              </button>
            )}
            {allResultsMetrics.allSelectedOnScope && allResultEligibleKeys.length > 0 && (
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                All {allResultEligibleKeys.length} eligible results selected
              </span>
            )}
            {normalizedSelectedKeys.length > 0 && (
              <button
                type="button"
                onClick={handleClearSelection}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 px-2 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-3 h-3" />
                Clear Selection
              </button>
            )}
          </div>
        </div>
      )}

      {/* Responsive Mobile Card View (< md) */}
      <div className="md:hidden divide-y divide-[#E2E8F0] dark:divide-[#24344D]">
        {loading ? (
          <div className="p-4 space-y-3" aria-label={loadingText}>
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={`m-skel-${idx}`} className="p-3 rounded-lg border border-[#E2E8F0] dark:border-[#24344D] space-y-2">
                <div className="skeleton h-4 w-2/3" />
                <div className="skeleton h-3.5 w-1/2" />
                <div className="skeleton h-3.5 w-full" />
              </div>
            ))}
          </div>
        ) : pagedData.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <div className="flex flex-col items-center justify-center text-[#64748B] dark:text-slate-400">
              <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-center mb-2.5">
                <Inbox className="w-5 h-5 text-slate-400" />
              </div>
              <p className="text-xs font-semibold text-[#172033] dark:text-slate-200">{emptyTitle}</p>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">{emptyDescription}</p>
            </div>
          </div>
        ) : (
          pagedData.map((row, idx) => {
            const keyStr = String(rowKey(row, startIdx + idx));
            const eligible = !selectable || rowEligible(row);
            const isSelected = selectable && selectedKeySet.has(keyStr);

            if (renderMobileCard) {
              return (
                <div
                  key={keyStr}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`p-3.5 ${onRowClick ? 'cursor-pointer active:bg-slate-50 dark:active:bg-[#17243A]/70' : ''} ${
                    isSelected ? 'bg-blue-50/60 dark:bg-blue-950/20' : ''
                  } ${rowClassName ? rowClassName(row) : ''}`}
                >
                  {selectable && (
                    <div
                      className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-[#1E2E47]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <label className={`inline-flex items-center gap-2 min-h-[36px] text-xs font-medium ${eligible ? 'cursor-pointer text-[#172033] dark:text-slate-200' : 'opacity-45 cursor-not-allowed text-slate-400'}`}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={!eligible}
                          onChange={(e) => handleToggleRowKey(keyStr, e.target.checked)}
                          aria-label={`Select ${keyStr}`}
                          className="w-4 h-4 rounded border-slate-300 dark:border-[#24344D] text-[#2563EB] focus:ring-[#2563EB]"
                        />
                        <span className="font-mono text-[11px]">{keyStr}</span>
                      </label>
                      {!eligible && <span className="text-[10px] text-slate-400">Not printable</span>}
                    </div>
                  )}
                  {renderMobileCard(row, startIdx + idx)}
                </div>
              );
            }

            const dataCols = activeColumns.filter((c) => c.key !== 'actions' && c.key !== 'action');
            const actionCols = activeColumns.filter((c) => c.key === 'actions' || c.key === 'action');
            return (
              <div
                key={keyStr}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`p-3.5 space-y-2.5 ${onRowClick ? 'cursor-pointer active:bg-slate-50 dark:active:bg-[#17243A]/70' : ''} ${
                  isSelected ? 'bg-blue-50/60 dark:bg-blue-950/20' : ''
                } ${rowClassName ? rowClassName(row) : ''}`}
              >
                {selectable && (
                  <div
                    className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-[#1E2E47]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <label className={`inline-flex items-center gap-2 min-h-[36px] text-xs font-medium ${eligible ? 'cursor-pointer text-[#172033] dark:text-slate-200' : 'opacity-45 cursor-not-allowed text-slate-400'}`}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={!eligible}
                        onChange={(e) => handleToggleRowKey(keyStr, e.target.checked)}
                        aria-label={`Select ${keyStr}`}
                        className="w-4 h-4 rounded border-slate-300 dark:border-[#24344D] text-[#2563EB] focus:ring-[#2563EB]"
                      />
                      <span className="font-mono text-[11px]">{isSelected ? 'Selected' : 'Select for QR'}</span>
                    </label>
                    {!eligible && <span className="text-[10px] text-slate-400">Not printable</span>}
                  </div>
                )}
                <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2.5 text-xs">
                  {dataCols.map((col, colIdx) => (
                    <div key={col.key} className={`min-w-0 ${colIdx === 0 ? 'min-[400px]:col-span-2' : ''}`}>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400 mb-0.5">
                        {col.header}
                      </span>
                      <div className="text-[#172033] dark:text-slate-100 break-words [&>*]:text-left">
                        {col.render(row)}
                      </div>
                    </div>
                  ))}
                </div>
                {actionCols.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-[#1E2E47] flex flex-wrap items-center justify-end gap-2">
                    {actionCols.map((col) => (
                      <React.Fragment key={col.key}>{col.render(row)}</React.Fragment>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table View (>= md) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              {selectable && (
                <th className="w-10 text-center" onClick={(e) => e.stopPropagation()}>
                  <input
                    ref={masterCheckboxRef}
                    type="checkbox"
                    checked={pageMetrics.allSelectedOnScope && pageEligibleKeys.length > 0}
                    disabled={pageEligibleKeys.length === 0}
                    onChange={(e) => handleTogglePage(e.target.checked)}
                    aria-label="Select all eligible records on current page"
                    title="Select or deselect all eligible records on this page"
                    className="w-4 h-4 rounded border-slate-300 dark:border-[#24344D] text-[#2563EB] focus:ring-[#2563EB] cursor-pointer disabled:opacity-40"
                  />
                </th>
              )}
              {activeColumns.map((col) => {
                const alignCls =
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                const isSorted = sortKey === col.key;
                const ariaSort = col.sortable
                  ? isSorted
                    ? sortDir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                  : undefined;
                return (
                  <th
                    key={col.key}
                    aria-sort={ariaSort}
                    onClick={() => toggleSort(col)}
                    onKeyDown={(e) => {
                      if (col.sortable && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        toggleSort(col);
                      }
                    }}
                    tabIndex={col.sortable ? 0 : undefined}
                    className={`${alignCls} ${
                      col.sortable
                        ? 'cursor-pointer select-none hover:bg-slate-100 dark:hover:bg-[#1F3150] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB] transition-colors'
                        : ''
                    } ${col.className || ''}`}
                  >
                    <span className={`inline-flex items-center gap-1 ${col.align === 'right' ? 'justify-end' : ''}`}>
                      <span>{col.header}</span>
                      {col.sortable && (
                        <span className="text-slate-400" aria-hidden="true">
                          {isSorted ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-[#2563EB]" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-[#2563EB]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-50" />
                          )}
                        </span>
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, rIdx) => (
                <tr key={`skel-${rIdx}`} aria-label={loadingText}>
                  {selectable && (
                    <td className="py-3 text-center">
                      <div className="skeleton h-4 w-4 mx-auto" />
                    </td>
                  )}
                  {activeColumns.map((c) => (
                    <td key={c.key} className="py-3">
                      <div className="skeleton h-4 w-full max-w-[160px]" />
                    </td>
                  ))}
                </tr>
              ))
            ) : pagedData.length === 0 ? (
              <tr>
                <td colSpan={Math.max(1, activeColumns.length + (selectable ? 1 : 0))} className="py-12 text-center">
                  <div className="flex flex-col items-center justify-center text-[#64748B] dark:text-slate-400">
                    <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-center mb-2.5">
                      <Inbox className="w-5 h-5 text-slate-400" />
                    </div>
                    <p className="text-xs font-semibold text-[#172033] dark:text-slate-200">{emptyTitle}</p>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">{emptyDescription}</p>
                  </div>
                </td>
              </tr>
            ) : (
              pagedData.map((row, idx) => {
                const keyStr = String(rowKey(row, startIdx + idx));
                const eligible = !selectable || rowEligible(row);
                const isSelected = selectable && selectedKeySet.has(keyStr);
                return (
                <tr
                  key={keyStr}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`${onRowClick ? 'cursor-pointer' : ''} ${isSelected ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''} ${rowClassName ? rowClassName(row) : ''}`}
                >
                  {selectable && (
                    <td className="w-10 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={!eligible}
                        onChange={(e) => handleToggleRowKey(keyStr, e.target.checked)}
                        aria-label={`Select ${keyStr}`}
                        className="w-4 h-4 rounded border-slate-300 dark:border-[#24344D] text-[#2563EB] focus:ring-[#2563EB] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      />
                    </td>
                  )}
                  {activeColumns.map((col) => {
                    const alignCls =
                      col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                    return (
                      <td key={col.key} className={`${alignCls} ${col.className || ''}`}>
                        {col.render(row)}
                      </td>
                    );
                  })}
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {!loading && totalRows > 0 && (
        <div className="px-3.5 sm:px-4 py-3 sm:py-2.5 border-t border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[11px] text-[#64748B] dark:text-slate-400">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2.5">
            <span className="tabular-nums">
              Showing <strong className="text-[#172033] dark:text-slate-100">{startIdx + 1}</strong>–
              <strong className="text-[#172033] dark:text-slate-100">{Math.min(startIdx + pageSize, totalRows)}</strong> of{' '}
              <strong className="text-[#172033] dark:text-slate-100">{totalRows}</strong> records
            </span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Rows per page"
              className="bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] rounded px-2 py-1 text-xs md:text-[11px] min-h-[36px] md:min-h-0 text-[#172033] dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              {pageSizeOptions.map((sz) => (
                <option key={sz} value={sz}>
                  {sz} / page
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 flex items-center justify-center p-1.5 md:p-1 rounded border border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#111C2E] text-[#172033] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1F3150] disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4 md:w-3.5 md:h-3.5" />
            </button>
            <span className="px-2.5 font-mono tabular-nums text-[#172033] dark:text-slate-200">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 flex items-center justify-center p-1.5 md:p-1 rounded border border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#111C2E] text-[#172033] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1F3150] disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4 md:w-3.5 md:h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
