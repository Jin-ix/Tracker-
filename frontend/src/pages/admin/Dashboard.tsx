import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiRequest, trackerApi } from '../../api/client';
import { useRealtime } from '../../context/RealtimeContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useTheme } from '../../context/ThemeContext';
import {
  Box,
  Truck,
  CheckCircle2,
  ShieldAlert,
  MapPin,
  CheckCircle,
  ExternalLink,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  QrCode,
  ClipboardList,
  Search
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';
import { Button, KpiCard, KpiSkeletonGrid, PageHeader, Section, Skeleton, StatusBadge } from '../../components/ui';

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { theme } = useTheme();
  const toast = useToast();
  const isViewer = user?.role === 'viewer';
  const basePath = isViewer ? '/viewer' : '/admin';

  const [data, setData] = useState<any>(null);
  const [recentInward, setRecentInward] = useState<any[]>([]);
  const [recentOutward, setRecentOutward] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingTab, setPendingTab] = useState<'inward' | 'outward' | 'overdue'>('inward');
  const [uidJump, setUidJump] = useState('');
  const { latestScan, connected } = useRealtime();

  const loadDashboard = async () => {
    try {
      setLoading(true);
      const [summaryRes, inList, outList] = await Promise.all([
        apiRequest('/reports/dashboard-summary'),
        trackerApi.getInwardDCs().catch(() => []),
        trackerApi.getOutwardDCs().catch(() => []),
      ]);
      setData(summaryRes);
      setRecentInward(Array.isArray(inList) ? inList.slice(0, 5) : []);
      setRecentOutward(Array.isArray(outList) ? outList.slice(0, 5) : []);
    } catch (e: any) {
      toast.error('Failed to load dashboard data', e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  useEffect(() => {
    if (latestScan && data) {
      setData((prev: any) => ({
        ...prev,
        latest_scans: [latestScan, ...(prev.latest_scans || []).slice(0, 9)],
        totals: {
          ...prev.totals,
          dispatched_today:
            latestScan.action === 'Dispatch'
              ? (prev.totals?.dispatched_today || 0) + 1
              : prev.totals?.dispatched_today || 0,
          received_today:
            latestScan.action === 'Receive'
              ? (prev.totals?.received_today || 0) + 1
              : prev.totals?.received_today || 0,
        },
      }));
    }
  }, [latestScan]);

  const handleAcknowledgeAlert = async (alertId: string) => {
    try {
      await apiRequest(`/alerts/${alertId}/acknowledge`, { method: 'POST' });
      toast.success('Exception acknowledged');
      setData((prev: any) => ({
        ...prev,
        active_alerts: prev.active_alerts.filter((a: any) => a.id !== alertId),
        totals: {
          ...prev.totals,
          critical_exceptions: Math.max(0, (prev.totals?.critical_exceptions || 0) - 1),
          active_alerts_count: Math.max(0, (prev.totals?.active_alerts_count || 0) - 1),
        },
      }));
    } catch (e: any) {
      toast.error('Acknowledge failed', e.message);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="page-header">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-52" />
            <Skeleton className="h-3.5 w-80" />
          </div>
          <Skeleton className="h-8 w-24" />
        </div>
        <KpiSkeletonGrid count={5} />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="card p-4 lg:col-span-2 h-64">
            <Skeleton className="h-full w-full" />
          </div>
          <div className="card p-4 h-64">
            <Skeleton lines={6} />
          </div>
        </div>
      </div>
    );
  }

  const totals = data?.totals || {};
  const movementTrends = data?.movement_trends || [];
  const locationDist = data?.location_distribution || [];
  const recentMovements = data?.recent_movements || [];
  const pending = data?.pending_activities || { open_inward_dcs: [], open_outward_dcs: [], overdue_returns: [] };

  const statusBreakdown = [
    { label: 'Available Parts', count: totals.in_stock || 0, bar: 'bg-[#16A34A]' },
    { label: 'Dispatched / Transit', count: totals.in_transit || 0, bar: 'bg-[#2563EB]' },
    { label: 'Received at Bay', count: totals.received || 0, bar: 'bg-sky-600' },
    { label: 'Pending QC / Repair', count: totals.awaiting_inspection || 0, bar: 'bg-[#D97706]' },
    { label: 'Quarantined / Rej', count: totals.rejected || 0, bar: 'bg-[#DC2626]' },
  ];

  const isDark = theme === 'dark';
  const gridStroke = isDark ? '#24344D' : '#E2E8F0';
  const axisTick = isDark ? '#94A3B8' : '#64748B';

  return (
    <div className="space-y-4">
      <PageHeader
        title="Operations Control Dashboard"
        subtitle="Verified inventory balances, inward/outward delivery challan metrics, and live movement traceability"
        badge={
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border ${
              connected
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/30'
                : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-[#17243A] dark:text-slate-400 dark:border-[#24344D]'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-[#16A34A]' : 'bg-slate-400'}`} aria-hidden="true" />
            {connected ? 'Live Feed' : 'Standard Sync'}
          </span>
        }
        action={
          <Button
            variant="secondary"
            size="sm"
            onClick={loadDashboard}
            loading={loading}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
        }
      />

      {/* Quick Actions & UID Jump Bar */}
      <div className="card p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          {!isViewer && (
            <>
              <Button variant="success" size="sm" onClick={() => navigate('/operations/inward?new=1')} leftIcon={<ArrowDownLeft className="w-3.5 h-3.5" />}>
                Receive Parts
              </Button>
              <Button variant="primary" size="sm" onClick={() => navigate('/operations/outward?new=1')} leftIcon={<ArrowUpRight className="w-3.5 h-3.5" />}>
                Dispatch Parts
              </Button>
              <Button variant="secondary" size="sm" onClick={() => navigate('/scan')} leftIcon={<QrCode className="w-3.5 h-3.5" />}>
                Open Scanner
              </Button>
            </>
          )}
          <Button variant="secondary" size="sm" onClick={() => navigate(`${basePath}/parts`)} leftIcon={<Box className="w-3.5 h-3.5" />}>
            UID Registry
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (uidJump.trim()) navigate(`/parts/${encodeURIComponent(uidJump.trim().toUpperCase())}`);
          }}
          className="flex flex-col min-[380px]:flex-row items-stretch min-[380px]:items-center gap-2 w-full lg:w-80"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={uidJump}
              onChange={(e) => setUidJump(e.target.value)}
              placeholder="Jump to UID passport..."
              aria-label="Search UID"
              className="input pl-8 md:h-8 font-mono text-xs"
            />
          </div>
          <Button type="submit" variant="secondary" size="sm" className="w-full min-[380px]:w-auto">
            Lookup
          </Button>
        </form>
      </div>

      {/* Top Overview KPIs */}
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <KpiCard
          label="Total Individual Parts"
          value={totals.all_parts || 0}
          sub="Registered serialized units"
          color="navy"
          icon={<Box className="w-4 h-4" />}
          onClick={() => navigate(`${basePath}/parts`)}
        />
        <KpiCard
          label="Available Parts"
          value={totals.in_stock || 0}
          sub="Ready in stock"
          color="green"
          icon={<CheckCircle2 className="w-4 h-4" />}
          onClick={() => navigate(`${basePath}/inventory`)}
        />
        <KpiCard
          label="Dispatched Parts"
          value={totals.in_transit || 0}
          sub={`${totals.active_shipments || 0} open DCs`}
          color="blue"
          icon={<Truck className="w-4 h-4" />}
          onClick={() => navigate(isViewer ? '/viewer/outward-dcs' : '/operations/outward')}
        />
        <KpiCard
          label="Total Inward DCs"
          value={totals.total_inward_dcs ?? 0}
          sub={`${totals.received_today || 0} receipts today`}
          color="green"
          icon={<ArrowDownLeft className="w-4 h-4" />}
          onClick={() => navigate(isViewer ? '/viewer/inward-dcs' : '/operations/inward')}
        />
        <KpiCard
          label="Total Outward DCs"
          value={totals.total_outward_dcs ?? 0}
          sub={`${totals.dispatched_today || 0} dispatches today`}
          color="slate"
          icon={<ArrowUpRight className="w-4 h-4" />}
          onClick={() => navigate(isViewer ? '/viewer/outward-dcs' : '/operations/outward')}
        />
      </div>

      {/* Exceptions Alert Bar */}
      {totals.active_alerts_count > 0 && (
        <div
          role="status"
          className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-400/30 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-md bg-red-100 dark:bg-red-500/20 border border-red-200 dark:border-red-400/30 flex items-center justify-center text-[#DC2626] dark:text-red-400 shrink-0">
              <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-xs font-bold text-red-900 dark:text-red-200">
                {totals.active_alerts_count} Unacknowledged Exception(s)
                {totals.overdue_returns > 0 && ` · ${totals.overdue_returns} Overdue Return(s)`}
              </h2>
              <p className="text-[11px] text-red-700 dark:text-red-300 mt-0.5">
                Quality defects, overdue returns, or verification exceptions require operational attention.
              </p>
            </div>
          </div>
          {!isViewer && (
            <Button variant="danger" size="sm" onClick={() => navigate('/admin/alerts')}>
              Review Exceptions
            </Button>
          )}
        </div>
      )}

      {/* Analytics Row: Inward vs Outward Trend + Stock Availability Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Section
          title="Inward vs Outward Trends (7 Days)"
          subtitle="Daily receipts and dispatches over time"
          className="lg:col-span-2"
        >
          <div className="p-3 sm:p-4 h-52 sm:h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={movementTrends} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: axisTick }} interval="preserveStartEnd" minTickGap={14} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: axisTick }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#17243A',
                    border: '1px solid #24344D',
                    borderRadius: '6px',
                    color: '#F1F5F9',
                    fontSize: '11px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="receipts" name="Inward & Returns" fill="#16A34A" radius={[3, 3, 0, 0]} />
                <Bar dataKey="dispatches" name="Outward Dispatches" fill="#2563EB" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>

        <Section
          title="Stock Availability Distribution"
          subtitle="Current status breakdown across units"
          className="flex flex-col justify-between"
        >
          <div className="p-4 space-y-3">
            {statusBreakdown.map((item) => {
              const total = Math.max(1, totals.all_parts || 1);
              const pct = totals.all_parts ? Math.round((item.count / total) * 100) : 0;
              return (
                <div key={item.label} className="text-xs">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-medium text-[#172033] dark:text-slate-200">{item.label}</span>
                    <span className="font-mono font-bold text-[#172033] dark:text-white tabular-nums">
                      {item.count} <span className="text-[#64748B] dark:text-slate-400 text-[10px]">({pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-[#17243A] rounded h-1.5 overflow-hidden">
                    <div className={`h-1.5 rounded transition-all duration-300 ${item.bar}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-4 py-2.5 border-t border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] flex items-center justify-between text-xs rounded-b-lg">
            <span className="text-[#64748B] dark:text-slate-400 font-medium">Available Ratio</span>
            <span className="font-mono font-bold text-[#16A34A] dark:text-emerald-400 tabular-nums">
              {totals.all_parts ? Math.round(((totals.in_stock || 0) / totals.all_parts) * 100) : 0}%
            </span>
          </div>
        </Section>
      </div>

      {/* Operational Activity: Recent Inward + Recent Outward */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section
          title="Recent Inward Transactions"
          subtitle="Latest vendor receipts and inward DCs"
          action={
            <button
              type="button"
              onClick={() => navigate(isViewer ? '/viewer/inward-dcs' : '/operations/inward')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              View All
            </button>
          }
        >
          {recentInward.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#64748B] dark:text-slate-400">
              No inward delivery challans recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1E2E47]">
              {recentInward.map((dc: any) => (
                <div key={dc.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-[#17243A]/60">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#172033] dark:text-white">{dc.dc_number}</span>
                      <StatusBadge status={dc.status} />
                    </div>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate mt-0.5">
                      {dc.vendor_name || dc.vendor_id} → <span className="font-mono">{dc.receiving_location_id}</span>
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 shrink-0">
                    {String(dc.received_date || '').slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section
          title="Recent Outward Transactions"
          subtitle="Latest dispatches and outward DCs"
          action={
            <button
              type="button"
              onClick={() => navigate(isViewer ? '/viewer/outward-dcs' : '/operations/outward')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              View All
            </button>
          }
        >
          {recentOutward.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#64748B] dark:text-slate-400">
              No outward delivery challans recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1E2E47]">
              {recentOutward.map((dc: any) => (
                <div key={dc.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-[#17243A]/60">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#172033] dark:text-white">{dc.dc_number}</span>
                      <StatusBadge status={dc.status} />
                    </div>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate mt-0.5">
                      <span className="font-mono">{dc.from_location_id}</span> → {dc.vendor_name || dc.vendor_id}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 shrink-0">
                    {String(dc.dispatch_date || '').slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      {/* Pending Queues + Facility Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Section
          title="Pending Queues"
          subtitle="Open challans awaiting action or overdue returns"
          className="lg:col-span-2"
          action={
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#0B1220] border border-[#E2E8F0] dark:border-[#24344D] p-0.5 rounded-md text-[11px] overflow-x-auto max-w-full">
              {[
                { key: 'inward', label: `Inward (${pending.open_inward_dcs?.length || 0})` },
                { key: 'outward', label: `Outward (${pending.open_outward_dcs?.length || 0})` },
                { key: 'overdue', label: `Overdue (${pending.overdue_returns?.length || 0})`, danger: true },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setPendingTab(t.key as any)}
                  className={`px-2.5 py-1.5 sm:py-1 rounded font-semibold transition whitespace-nowrap ${
                    pendingTab === t.key
                      ? `bg-white dark:bg-[#17243A] shadow-sm ${t.danger ? 'text-[#DC2626] dark:text-red-400' : 'text-[#172033] dark:text-white'}`
                      : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          }
        >
          <div className="divide-y divide-slate-100 dark:divide-[#1E2E47] max-h-64 overflow-y-auto">
            {pendingTab === 'inward' &&
              (pending.open_inward_dcs?.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#64748B] dark:text-slate-400">
                  <ClipboardList className="w-5 h-5 mx-auto mb-1.5 opacity-60" aria-hidden="true" />
                  All inward delivery challans are completed.
                </div>
              ) : (
                pending.open_inward_dcs.map((dc: any) => (
                  <div key={dc.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-[#17243A]/60">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#172033] dark:text-white">{dc.dc_number}</span>
                        <StatusBadge status={dc.status} />
                      </div>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
                        From {dc.vendor_name} → <span className="font-mono">{dc.location_id}</span>
                      </p>
                    </div>
                    {!isViewer && (
                      <Button variant="secondary" size="sm" onClick={() => navigate('/operations/inward')} className="self-start sm:self-auto shrink-0">
                        Open
                      </Button>
                    )}
                  </div>
                ))
              ))}

            {pendingTab === 'outward' &&
              (pending.open_outward_dcs?.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#64748B] dark:text-slate-400">
                  <Truck className="w-5 h-5 mx-auto mb-1.5 opacity-60" aria-hidden="true" />
                  No open outward challans awaiting dispatch.
                </div>
              ) : (
                pending.open_outward_dcs.map((dc: any) => (
                  <div key={dc.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-[#17243A]/60">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#172033] dark:text-white">{dc.dc_number}</span>
                        <StatusBadge status={dc.status} />
                      </div>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
                        <span className="font-mono">{dc.location_id}</span> → {dc.vendor_name}
                      </p>
                    </div>
                    {!isViewer && (
                      <Button variant="secondary" size="sm" onClick={() => navigate('/operations/outward')} className="self-start sm:self-auto shrink-0">
                        Allocate
                      </Button>
                    )}
                  </div>
                ))
              ))}

            {pendingTab === 'overdue' &&
              (pending.overdue_returns?.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#64748B] dark:text-slate-400">
                  <CheckCircle2 className="w-5 h-5 mx-auto mb-1.5 text-[#16A34A]" aria-hidden="true" />
                  No returnable outward challans are overdue.
                </div>
              ) : (
                pending.overdue_returns.map((dc: any) => (
                  <div key={dc.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-red-50/40 dark:hover:bg-red-500/10">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#DC2626] dark:text-red-400">{dc.dc_number}</span>
                        <StatusBadge status={dc.status} />
                      </div>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-300 mt-0.5">
                        Partner: {dc.vendor_name} · Due: <strong className="font-mono text-[#DC2626] dark:text-red-400">{dc.expected_return_date}</strong>
                      </p>
                    </div>
                    {!isViewer && (
                      <Button variant="secondary" size="sm" onClick={() => navigate('/operations/outward')} className="self-start sm:self-auto shrink-0">
                        Track
                      </Button>
                    )}
                  </div>
                ))
              ))}
          </div>
        </Section>

        <Section
          title="Facility Stock Summary"
          subtitle="Assets held per location"
          action={
            <button
              type="button"
              onClick={() => navigate(`${basePath}/inventory`)}
              className="text-xs text-[#2563EB] hover:underline font-semibold flex items-center gap-1"
            >
              <span>Matrix</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </button>
          }
        >
          <div className="p-3 space-y-2 max-h-64 overflow-y-auto">
            {locationDist.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400 text-center py-8">No active facilities.</p>
            ) : (
              locationDist.map((loc: any) => (
                <button
                  key={loc.location_id}
                  type="button"
                  onClick={() => navigate(`${basePath}/parts?location=${encodeURIComponent(loc.location_id)}`)}
                  className="w-full text-left p-2.5 rounded-md bg-[#F8FAFC] dark:bg-[#17243A] hover:bg-slate-100 dark:hover:bg-[#1E2E4A] border border-[#E2E8F0] dark:border-[#24344D] text-xs transition"
                >
                  <div className="flex items-center justify-between font-semibold text-[#172033] dark:text-white">
                    <span className="truncate pr-2 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0" aria-hidden="true" />
                      {loc.name}
                    </span>
                    <span className="font-mono font-bold tabular-nums shrink-0">{loc.count}</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#64748B] dark:text-slate-400 mt-1 pl-5">
                    <span className="font-mono uppercase">{loc.location_id}</span>
                    <span className="capitalize">{loc.type}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </Section>
      </div>

      {/* Recent Stock Movements + Operational Exceptions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Section
          title="Recent Stock Movements"
          subtitle="Chronological unit ledger"
          className="lg:col-span-2"
          action={
            <button
              type="button"
              onClick={() => navigate(isViewer ? '/viewer/stock-movements' : '/admin/stock-movements')}
              className="text-xs text-[#2563EB] hover:underline font-semibold"
            >
              Full Ledger
            </button>
          }
        >
          <div className="divide-y divide-slate-100 dark:divide-[#1E2E47] max-h-72 overflow-y-auto">
            {recentMovements.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#64748B] dark:text-slate-400">No recent movements recorded.</div>
            ) : (
              recentMovements.map((m: any) => (
                <div key={m.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-[#17243A]/60">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="badge badge-navy font-mono text-[10px] uppercase">{m.movement_type}</span>
                      <Link to={`/parts/${encodeURIComponent(m.uid)}`} className="font-mono font-bold text-[#2563EB] hover:underline">
                        {m.uid}
                      </Link>
                      {m.reference_id && (
                        <span className="text-[10px] font-mono bg-slate-100 dark:bg-[#17243A] text-[#64748B] dark:text-slate-300 px-1.5 py-0.5 rounded border border-[#E2E8F0] dark:border-[#24344D]">
                          {m.reference_id}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
                      {m.from_location || '—'} → <strong className="text-[#172033] dark:text-slate-200">{m.to_location || '—'}</strong> · {m.performed_by}
                    </p>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                    <StatusBadge status={m.after_status} dot={false} />
                    <div className="text-[10px] font-mono text-[#64748B] dark:text-slate-400 sm:mt-1">{m.timestamp}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Section>

        <Section
          title={`Operational Exceptions (${data?.active_alerts?.length || 0})`}
          subtitle="Open alerts & non-conformances"
        >
          {!data?.active_alerts || data.active_alerts.length === 0 ? (
            <div className="p-4 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-500/10">
              <CheckCircle className="w-4 h-4 text-[#16A34A] shrink-0" aria-hidden="true" />
              <span>No unacknowledged operational or quality exceptions.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1E2E47] max-h-72 overflow-y-auto">
              {data.active_alerts.map((alt: any) => (
                <div key={alt.id} className="p-3 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`badge uppercase text-[10px] ${
                        alt.severity === 'critical' || alt.severity === 'error' ? 'badge-red' : 'badge-amber'
                      }`}
                    >
                      {alt.type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[10px] font-mono text-[#64748B] dark:text-slate-400">{alt.raised_at.slice(0, 10)}</span>
                  </div>
                  <p className="text-[#172033] dark:text-slate-200 leading-snug">{alt.message}</p>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {alt.part_id ? (
                      <Link to={`/parts/${encodeURIComponent(alt.part_id)}`} className="font-mono text-[#2563EB] hover:underline text-[11px]">
                        {alt.part_id}
                      </Link>
                    ) : (
                      <span />
                    )}
                    {!isViewer && (
                      <Button variant="secondary" size="sm" onClick={() => handleAcknowledgeAlert(alt.id)}>
                        Acknowledge
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>
    </div>
  );
};
