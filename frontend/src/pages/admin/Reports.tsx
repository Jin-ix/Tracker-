import React, { useEffect, useState, useCallback } from 'react';
import { trackerApi } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Location } from '../../types';
import {
  FileSpreadsheet,
  Download,
  Printer,
  CheckCircle2,
  Eye,
  RefreshCw,
  FileText
} from 'lucide-react';
import { Button, Modal, PageHeader, Section, TableSkeleton } from '../../components/ui';

export const Reports: React.FC = () => {
  const toast = useToast();
  const [reportType, setReportType] = useState('movement');
  const [exportFormat, setExportFormat] = useState<'csv' | 'xlsx' | 'pdf'>('csv');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [locationId, setLocationId] = useState('');
  const [locations, setLocations] = useState<Location[]>([]);

  const [previewColumns, setPreviewColumns] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<Record<string, any>[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [loadingPdfPreview, setLoadingPdfPreview] = useState(false);

  const reportOptions = [
    {
      id: 'movement',
      name: 'Part Movement Ledger',
      desc: 'Chronology of inward receipts, outward dispatches, returns, inspections, and transfers.',
      category: 'Audit',
    },
    {
      id: 'stock',
      name: 'Stock by Facility',
      desc: 'Serialized unit inventory and available balances across plants and warehouses.',
      category: 'Inventory',
    },
    {
      id: 'challans',
      name: 'Delivery Challan Register',
      desc: 'Combined Inward and Outward DC register with partner, vehicle, and status.',
      category: 'Logistics',
    },
    {
      id: 'rejections',
      name: 'Rejections & Exceptions Log',
      desc: 'Damaged receipts, rejected inspections, and return exception audit entries.',
      category: 'Quality',
    },
    {
      id: 'daily_summary',
      name: 'Daily Movement Summary',
      desc: 'Aggregated daily movement counts broken down by transaction type.',
      category: 'Operations',
    },
    {
      id: 'operator_activity',
      name: 'Operator Activity Summary',
      desc: 'Transaction volume summarized by user and movement category.',
      category: 'Accountability',
    },
  ];

  useEffect(() => {
    trackerApi
      .getLocations()
      .then((locs) => setLocations(Array.isArray(locs) ? locs : []))
      .catch(() => { });
  }, []);

  const loadPreview = useCallback(async () => {
    try {
      setLoadingPreview(true);
      const res = await trackerApi.getReportPreview(reportType, {
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        location_id: locationId || undefined,
      });
      setPreviewColumns(res.columns || []);
      setPreviewRows(res.rows || []);
      setTotalRows(res.total ?? (res.rows?.length || 0));
    } catch (e: any) {
      toast.error('Failed to load report preview', e.message);
    } finally {
      setLoadingPreview(false);
    }
  }, [reportType, dateFrom, dateTo, locationId, toast]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await trackerApi.exportReport(reportType, exportFormat, {
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        location_id: locationId || undefined,
      });
      toast.success('Report downloaded', `Exported ${reportType} report (${exportFormat.toUpperCase()})`);
    } catch (e: any) {
      toast.error('Export failed', e.message || 'Unable to generate report');
    } finally {
      setExporting(false);
    }
  };

  const handleOpenPdfPreview = async () => {
    setLoadingPdfPreview(true);
    try {
      const url = await trackerApi.getReportPdfBlobUrl(reportType, {
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        location_id: locationId || undefined,
      });
      setPdfPreviewUrl(url);
    } catch (e: any) {
      toast.error('PDF preview failed', e.message);
    } finally {
      setLoadingPdfPreview(false);
    }
  };

  const activeMeta = reportOptions.find((r) => r.id === reportType);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Operational Reports & Export"
        subtitle="Filter live operational records, preview tabular datasets, inspect print-ready PDFs, and export certified files"
        badge={<span className="badge badge-navy font-mono">{totalRows} ROWS</span>}
        action={
          <div className="flex flex-wrap items-center gap-2 no-print">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => window.print()}
              leftIcon={<Printer className="w-3.5 h-3.5" />}
            >
              Print View
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleOpenPdfPreview}
              loading={loadingPdfPreview}
              leftIcon={<Eye className="w-3.5 h-3.5" />}
            >
              Preview PDF
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleExport}
              loading={exporting}
              leftIcon={<Download className="w-3.5 h-3.5" />}
            >
              Export {exportFormat.toUpperCase()}
            </Button>
          </div>
        }
      />

      {/* Report Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 no-print">
        {reportOptions.map((opt) => {
          const isSelected = reportType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setReportType(opt.id)}
              className={`card p-3.5 text-left transition-colors flex flex-col justify-between border ${isSelected
                ? 'border-[#2563EB] bg-blue-50/50 dark:bg-[#17243A] ring-1 ring-[#2563EB]'
                : 'border-[#E2E8F0] dark:border-[#24344D] hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-[#111C2E]'
                }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="badge badge-slate text-[10px] uppercase">{opt.category}</span>
                  {isSelected && <CheckCircle2 className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />}
                </div>
                <div className="font-bold text-[#172033] dark:text-white text-xs">{opt.name}</div>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1 leading-relaxed">{opt.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters & Format Bar */}
      <div className="card p-3.5 flex flex-col lg:flex-row lg:items-end justify-between gap-3 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
          <div>
            <label htmlFor="rpt-date-from" className="label">Date From</label>
            <input
              id="rpt-date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="input font-mono h-9"
            />
          </div>
          <div>
            <label htmlFor="rpt-date-to" className="label">Date To</label>
            <input
              id="rpt-date-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="input font-mono h-9"
            />
          </div>
          <div>
            <label htmlFor="rpt-loc" className="label">Facility Filter</label>
            <select
              id="rpt-loc"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className="input h-9"
            >
              <option value="">All Facilities</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name} ({loc.id})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setLocationId('');
              }}
            >
              Clear
            </Button>
            <Button variant="secondary" size="md" onClick={loadPreview} loading={loadingPreview} leftIcon={<RefreshCw className="w-3.5 h-3.5" />}>
              Reload
            </Button>
          </div>
        </div>

        <div className="shrink-0 w-full lg:w-auto">
          <span className="label">Export Format</span>
          <div className="grid grid-cols-3 lg:flex items-center gap-1 bg-slate-100 dark:bg-[#0B1220] border border-[#E2E8F0] dark:border-[#24344D] p-0.5 rounded-md">
            {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setExportFormat(fmt)}
                className={`px-3 py-2 lg:py-1 min-h-[40px] lg:min-h-0 rounded text-xs font-bold uppercase transition ${
                  exportFormat === fmt
                    ? 'bg-white dark:bg-[#17243A] text-[#2563EB] dark:text-blue-400 shadow-sm'
                    : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Preview Table */}
      {loadingPreview ? (
        <TableSkeleton rows={6} />
      ) : (
        <Section
          title={`${activeMeta?.name || reportType} Preview`}
          subtitle={`Showing up to 100 of ${totalRows} matching record(s)${dateFrom || dateTo ? ` · Period: ${dateFrom || '...'} to ${dateTo || '...'}` : ''}${locationId ? ` · Facility: ${locationId}` : ''}`}
          action={
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              Ready for Export
            </span>
          }
        >
          {previewRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              <FileText className="w-6 h-6 mx-auto mb-2 text-slate-300" aria-hidden="true" />
              No records match the selected report and filter criteria.
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-[#E2E8F0] dark:divide-[#24344D]">
                {previewRows.slice(0, 100).map((row, idx) => (
                  <div key={idx} className="p-3.5 grid grid-cols-1 min-[400px]:grid-cols-2 gap-2 text-xs">
                    {previewColumns.map((col, colIdx) => (
                      <div key={col} className={colIdx === 0 ? 'min-[400px]:col-span-2' : ''}>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                          {col}
                        </span>
                        <span className="text-[#172033] dark:text-slate-100 break-words font-medium">
                          {String(row[col] ?? '—')}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      {previewColumns.map((col) => (
                        <th key={col}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.slice(0, 100).map((row, idx) => (
                      <tr key={idx}>
                        {previewColumns.map((col) => (
                          <td key={col} className="max-w-[240px] truncate" title={String(row[col] ?? '')}>
                            {String(row[col] ?? '—')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Section>
      )}

      {/* Inline PDF Preview Modal */}
      <Modal
        open={Boolean(pdfPreviewUrl)}
        onClose={() => {
          if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
          setPdfPreviewUrl(null);
        }}
        title={`PDF Preview — ${activeMeta?.name || reportType}`}
        size="xl"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
                setPdfPreviewUrl(null);
              }}
            >
              Close
            </Button>
            <Button variant="primary" onClick={handleExport} loading={exporting} leftIcon={<Download className="w-3.5 h-3.5" />}>
              Download PDF
            </Button>
          </>
        }
      >
        {pdfPreviewUrl && (
          <iframe
            src={pdfPreviewUrl}
            title="Report PDF Preview"
            className="w-full h-[52vh] sm:h-[65vh] border border-slate-200 rounded bg-slate-100"
          />
        )}
      </Modal>
    </div>
  );
};
