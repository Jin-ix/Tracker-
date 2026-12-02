import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, trackerApi } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { ScanEvent, Location } from '../../types';
import {
  FileSpreadsheet,
  Download,
  Search,
  Filter,
  ShieldCheck,
  MapPin,
  Clock,
  Smartphone,
  ExternalLink,
  RefreshCw
} from 'lucide-react';
import { Badge, Button, Spinner } from '../../components/ui';

export const ScanLogs: React.FC = () => {
  const toast = useToast();
  const [logs, setLogs] = useState<ScanEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [locations, setLocations] = useState<Location[]>([]);

  const [partIdFilter, setPartIdFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');

  const loadLogs = async () => {
    try {
      setLoading(true);
      const q = new URLSearchParams();
      if (partIdFilter) q.append('part_id', partIdFilter);
      if (actionFilter) q.append('action', actionFilter);
      if (locationFilter) q.append('location', locationFilter);

      const res = await apiRequest<ScanEvent[]>(`/scans/logs?${q.toString()}`);
      setLogs(res);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    async function loadLocs() {
      try {
        const locs = await apiRequest<Location[]>('/locations');
        setLocations(locs);
      } catch (e) {}
    }
    loadLocs();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadLogs();
    }, 300);
    return () => clearTimeout(timer);
  }, [partIdFilter, actionFilter, locationFilter]);

  const handleExportCSV = async () => {
    try {
      await trackerApi.exportReport('movement', 'csv');
      toast.success('Movement audit exported', 'CSV downloaded');
    } catch (e: any) {
      toast.error('Export failed', e.message || 'Unable to export movement CSV');
    }
  };

  const getActionBadge = (action: string) => {
    switch (action) {
      case 'Dispatch':
        return <span className="badge badge-purple uppercase font-bold text-[10px]">Dispatch</span>;
      case 'Receive':
        return <span className="badge badge-green uppercase font-bold text-[10px]">Receive</span>;
      case 'Inspect':
        return <span className="badge badge-blue uppercase font-bold text-[10px]">Inspect</span>;
      case 'Register':
        return <span className="badge badge-slate uppercase font-bold text-[10px]">Register</span>;
      default:
        return <span className="badge badge-slate uppercase font-bold text-[10px]">{action}</span>;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Scan Audit Trail & Logs</h1>
            <span className="badge badge-slate font-bold text-[10px] font-mono">APPEND-ONLY ENFORCED</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Immutable shop-floor forensic record of every scan, user, device, GPS tag and movement transaction
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={loadLogs}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            Refresh
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={handleExportCSV}
            leftIcon={<Download className="w-4 h-4" />}
          >
            Export CSV
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Part ID (e.g. PART-2024-001)..."
            value={partIdFilter}
            onChange={(e) => setPartIdFilter(e.target.value)}
            className="input pl-9 text-xs py-2 h-9"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="input text-xs py-1.5 h-9 sm:w-44"
        >
          <option value="">All Movement Types</option>
          <option value="Dispatch">Dispatch</option>
          <option value="Receive">Receive</option>
          <option value="Inspect">Inspect</option>
          <option value="Register">Register</option>
        </select>

        <select
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="input text-xs py-1.5 h-9 sm:w-44"
        >
          <option value="">All Locations</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>{l.name} ({l.id})</option>
          ))}
        </select>
      </div>

      {/* Logs Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Part Identity</th>
                <th>Movement Type</th>
                <th>Facility Location</th>
                <th>Operator</th>
                <th>Device & Transport</th>
                <th>Notes / Findings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Spinner size="md" className="mx-auto mb-2" />
                    <span className="text-xs">Fetching audit trail...</span>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 text-xs">
                    No scan event records found matching search filters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="whitespace-nowrap text-xs text-slate-500 font-mono">
                      {new Date(log.timestamp).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit'
                      })}
                    </td>
                    <td>
                      <Link
                        to={`/admin/parts/${log.part_id}`}
                        className="font-mono font-bold text-blue-600 hover:underline flex items-center gap-1 text-xs"
                      >
                        {log.part_id}
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </td>
                    <td>
                      {getActionBadge(log.action)}
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        <span>{log.location}</span>
                        {log.destination && (
                          <span className="text-slate-400 font-normal">→ {log.destination}</span>
                        )}
                      </div>
                    </td>
                    <td className="text-xs font-medium text-slate-700">
                      {log.user_id ? `User #${log.user_id}` : 'Operator'}
                    </td>
                    <td className="text-xs text-slate-500">
                      <div className="flex items-center gap-1">
                        <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                        <span className="capitalize">{log.device || 'mobile'}</span>
                      </div>
                      {log.vehicle_number && (
                        <div className="font-mono text-[10px] text-slate-400">
                          Veh: {log.vehicle_number}
                        </div>
                      )}
                    </td>
                    <td className="text-xs text-slate-600 max-w-xs truncate">
                      {log.notes || (log as any).condition || (log as any).inspection_result || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
