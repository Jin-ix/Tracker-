import React, { useState } from 'react';
import { trackerApi } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  BarChart3,
  FileSpreadsheet,
  Download,
  FileText,
  Printer,
  Calendar,
  Layers,
  CheckCircle2,
  Table
} from 'lucide-react';
import { Button, PageHeader } from '../../components/ui';

export const Reports: React.FC = () => {
  const toast = useToast();
  const [reportType, setReportType] = useState('movement');
  const [exportFormat, setExportFormat] = useState<'csv' | 'xlsx' | 'pdf'>('csv');
  const [exporting, setExporting] = useState(false);

  const reportOptions = [
    {
      id: 'movement',
      name: 'Part Movement & Scan History',
      desc: 'Complete chronology of dispatches, receipts, inspections and location transfers with operator attribution.',
      category: 'Audit'
    },
    {
      id: 'stock',
      name: 'Stock by Location Report',
      desc: 'Current real-time inventory counts and asset valuations across all manufacturing plants and warehouses.',
      category: 'Inventory'
    },
    {
      id: 'challans',
      name: 'Delivery Challan Register',
      desc: 'Consignment register with From/To location, vehicle number, transporter details and delivery reconciliation status.',
      category: 'Logistics'
    },
    {
      id: 'rejections',
      name: 'Rejections & Quality Defects Log',
      desc: 'Audit report of damaged receipts, failed quality inspections and rework parts with technician notes.',
      category: 'Quality'
    },
    {
      id: 'daily_summary',
      name: 'Daily & Monthly Floor Summary',
      desc: 'Aggregated dispatch, receive and inspection metrics by day, facility and production shift.',
      category: 'Operations'
    },
    {
      id: 'operator_activity',
      name: 'Operator Floor Performance',
      desc: 'Per-operator transaction counts, scan velocity and shop-floor accountability metrics.',
      category: 'Productivity'
    },
  ];

  const handleExport = async () => {
    setExporting(true);
    try {
      await trackerApi.exportReport(reportType, exportFormat);
      toast.success('Report exported', `Downloaded ${reportType} report (${exportFormat.toUpperCase()})`);
    } catch (e: any) {
      toast.error('Export failed', e.message || 'Unable to generate report');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics & Operational Reports"
        subtitle="Generate and download certified records to CSV, Microsoft Excel (XLSX), or Print-Ready PDF"
        action={
          <Button
            variant="primary"
            size="md"
            onClick={handleExport}
            loading={exporting}
            leftIcon={<Download className="w-4 h-4" />}
          >
            Export {exportFormat.toUpperCase()}
          </Button>
        }
      />

      {/* Format Selector Bar */}
      <div className="card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="font-bold text-slate-800 text-xs block">Choose Export Format</span>
          <span className="text-[11px] text-slate-400">Select file format for downloaded operational dataset</span>
        </div>

        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
          {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
            <button
              key={fmt}
              onClick={() => setExportFormat(fmt)}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold uppercase transition ${
                exportFormat === fmt
                  ? 'bg-white text-blue-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {fmt}
            </button>
          ))}
        </div>
      </div>

      {/* Report Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {reportOptions.map((opt) => {
          const isSelected = reportType === opt.id;
          return (
            <div
              key={opt.id}
              onClick={() => setReportType(opt.id)}
              className={`card p-5 cursor-pointer transition-all flex flex-col justify-between border-2 ${
                isSelected
                  ? 'border-navy-800 bg-slate-50 shadow-sm'
                  : 'border-transparent hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="badge badge-slate text-[10px] uppercase font-bold tracking-wider">
                    {opt.category}
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                      isSelected
                        ? 'bg-navy-900 border-navy-900 text-white'
                        : 'border-slate-300'
                    }`}
                  >
                    {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                  </span>
                </div>
                <h3 className="font-bold text-slate-900 text-sm mb-1.5">{opt.name}</h3>
                <p className="text-xs text-slate-500 leading-relaxed">{opt.desc}</p>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                <span>Instant server-side generation</span>
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
