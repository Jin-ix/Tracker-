import React, { useMemo, useState } from 'react';
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Columns,
  Download,
  ChevronLeft,
  ChevronRight,
  Inbox
} from 'lucide-react';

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
  title?: string;
  subtitle?: string;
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
  title,
  subtitle,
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
              <div className="relative flex-1 max-w-md">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="input pl-8 py-1.5 h-8 text-xs"
                />
              </div>
            ) : (
              <div />
            )}

            <div className="flex flex-wrap items-center gap-2">
              {toolbarFilters}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowColMenu((v) => !v)}
                  className="btn btn-sm btn-secondary text-[11px] h-8"
                  title="Toggle visible columns"
                >
                  <Columns className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400" />
                  <span className="hidden sm:inline">Columns</span>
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
                  className="btn btn-sm btn-secondary text-[11px] h-8"
                  title="Export filtered rows to CSV"
                >
                  <Download className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400" />
                  <span className="hidden sm:inline">Export CSV</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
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
                  {activeColumns.map((c) => (
                    <td key={c.key} className="py-3">
                      <div className="skeleton h-4 w-full max-w-[160px]" />
                    </td>
                  ))}
                </tr>
              ))
            ) : pagedData.length === 0 ? (
              <tr>
                <td colSpan={Math.max(1, activeColumns.length)} className="py-12 text-center">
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
              pagedData.map((row, idx) => (
                <tr
                  key={rowKey(row, startIdx + idx)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`${onRowClick ? 'cursor-pointer' : ''} ${rowClassName ? rowClassName(row) : ''}`}
                >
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
              ))
            )}
          </tbody>
        </table>
      </div>

      {!loading && totalRows > 0 && (
        <div className="px-4 py-2.5 border-t border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
          <div className="flex items-center gap-3">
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
              className="bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] rounded px-2 py-0.5 text-[11px] text-[#172033] dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              {pageSizeOptions.map((sz) => (
                <option key={sz} value={sz}>
                  {sz} / page
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1 rounded border border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#111C2E] text-[#172033] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1F3150] disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2.5 font-mono tabular-nums text-[#172033] dark:text-slate-200">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 rounded border border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#111C2E] text-[#172033] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1F3150] disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
