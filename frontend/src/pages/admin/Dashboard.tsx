import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { useRealtime } from '../../context/RealtimeContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Box,
  Truck,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowUpRight,
  Radio,
  ShieldAlert,
  MapPin,
  History,
  CheckCircle,
  XCircle,
  ExternalLink,
  RefreshCw,
  ArrowDownLeft,
  Activity,
  QrCode,
  ClipboardList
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
import { Button, KpiCard, PageHeader, Section, Spinner, StatusBadge } from '../../components/ui';

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const basePath = user?.role === 'viewer' ? '/viewer' : '/admin';

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [pendingTab, setPendingTab] = useState<'inward' | 'outward' | 'overdue'>('inward');
  const { latestScan, connected } = useRealtime();

  const loadDashboard = async () => {
    try {
      setLoading(true);
      const res = await apiRequest('/reports/dashboard-summary');
      setData(res);
    } catch (e: any) {
      toast.error('Failed to load dashboard telemetry', e.message);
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
      <div className="card p-16 text-center">
        <Spinner size="lg" className="mx-auto mb-3" />
        <p className="text-xs text-slate-500 font-medium">Aggregating enterprise inventory & movement telemetry...</p>
      </div>
    );
  }

  const totals = data?.totals || {};
  const statusChartData = [
    { name: 'Available / In Stock', count: totals.in_stock || 0, color: '#059669' },
    { name: 'Dispatched / In Transit', count: totals.in_transit || 0, color: '#4f46e5' },
    { name: 'Received', count: totals.received || 0, color: '#0284c7' },
    { name: 'Awaiting QC', count: totals.awaiting_inspection || 0, color: '#d97706' },
    { name: 'Rejected / Quarantined', count: totals.rejected || 0, color: '#dc2626' },
  ];

  const movementTrends = data?.movement_trends || [];
  const locationDist = data?.location_distribution || [];
  const recentMovements = data?.recent_movements || [];
  const pending = data?.pending_activities || { open_inward_dcs: [], open_outward_dcs: [], overdue_returns: [] };
  const auditActivity = data?.audit_activity || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Operations Control Center"
        subtitle="Real-time material balance, inward/outward dispatch queues, and unit-level traceability telemetry"
        badge={
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${
              connected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            {connected ? 'Live Telemetry' : 'Polling Mode'}
          </span>
        }
        action={
          <>
            {user?.role === 'admin' && (
              <Button variant="secondary" size="sm" onClick={() => navigate('/scan')} leftIcon={<QrCode className="w-3.5 h-3.5" />}>
                Open Scanner
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={loadDashboard}
              loading={loading}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Refresh
            </Button>
          </>
        }
      />

      {/* Operational KPI Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard
          label="Total Tracked"
          value={totals.all_parts || 0}
          sub="Registered units & parts"
          color="navy"
          icon={<Box className="w-4 h-4" />}
          onClick={() => navigate(`${basePath}/parts`)}
        />
        <KpiCard
          label="Available Floor"
          value={totals.in_stock || 0}
          sub="Ready for allocation"
          color="green"
          icon={<CheckCircle2 className="w-4 h-4" />}
          onClick={() => navigate(`${basePath}/inventory`)}
        />
        <KpiCard
          label="In Transit / Out"
          value={totals.in_transit || 0}
          sub={`${totals.active_shipments || 0} open DCs / challans`}
          color="purple"
          icon={<Truck className="w-4 h-4" />}
        />
        <KpiCard
          label="Pending QC"
          value={totals.awaiting_inspection || 0}
          sub="Inspection / Repair queue"
          color="amber"
          icon={<Clock className="w-4 h-4" />}
        />
        <KpiCard
          label="Quarantined / Rej"
          value={totals.rejected || 0}
          sub="Non-conforming assets"
          color="red"
          icon={<XCircle className="w-4 h-4" />}
        />
        <KpiCard
          label="Today's Moves"
          value={`${totals.dispatched_today || 0} / ${totals.received_today || 0}`}
          sub="Outward / Inward moves"
          color="blue"
          icon={<ArrowUpRight className="w-4 h-4" />}
        />
      </div>

      {/* Critical Exceptions Banner */}
      {totals.active_alerts_count > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-red-100 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-red-900">
                Action Required: {totals.active_alerts_count} Unacknowledged Exceptions
                {totals.overdue_returns > 0 && ` • ${totals.overdue_returns} Overdue Return DC(s)`}
              </h4>
              <p className="text-[11px] text-red-700 mt-0.5">
                Quality rejections, over-return exceptions, or QR tamper alerts require operational review.
              </p>
            </div>
          </div>
          {user?.role === 'admin' && (
            <Button variant="danger" size="sm" onClick={() => navigate('/admin/alerts')}>
              Review Exceptions
            </Button>
          )}
        </div>
      )}

      {/* Analytics Row: 7-Day Movement Velocity + Status Composition */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Section
          title="7-Day Movement Velocity"
          subtitle="Daily outward dispatches vs inward & return receipts"
          className="lg:col-span-2 p-4 sm:p-5"
        >
          <div className="h-60 w-full pt-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={movementTrends} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="dispatches" name="Dispatches (Outward)" fill="#0F172A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="receipts" name="Receipts (Inward/Return)" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>

        <Section
          title="Asset Status Composition"
          subtitle="Live lifecycle state breakdown"
          className="flex flex-col justify-between"
        >
          <div className="p-4 space-y-3">
            {statusChartData.map((item) => {
              const total = Math.max(1, totals.all_parts || 1);
              const pct = Math.round((item.count / total) * 100);
              return (
                <div key={item.name} className="text-xs">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-medium text-slate-700 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                      {item.name}
                    </span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {item.count} <span className="text-slate-400 text-[10px]">({pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-1.5 rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-xs rounded-b-xl">
            <span className="text-slate-500">Available / Total Ratio</span>
            <span className="font-mono font-bold text-emerald-700 tabular-nums">
              {Math.round(((totals.in_stock || 0) / Math.max(1, totals.all_parts || 0)) * 100)}%
            </span>
          </div>
        </Section>
      </div>

      {/* Operations Row: Pending Activities + Location Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Pending Operational Activities */}
        <Section
          title="Pending Operational Queues"
          subtitle="Open DCs requiring receipt/allocation or overdue returns"
          className="lg:col-span-2"
          action={
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-[11px]">
              <button
                onClick={() => setPendingTab('inward')}
                className={`px-2.5 py-1 rounded-md font-semibold transition ${
                  pendingTab === 'inward' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
                }`}
              >
                Inward ({pending.open_inward_dcs?.length || 0})
              </button>
              <button
                onClick={() => setPendingTab('outward')}
                className={`px-2.5 py-1 rounded-md font-semibold transition ${
                  pendingTab === 'outward' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
                }`}
              >
                Outward ({pending.open_outward_dcs?.length || 0})
              </button>
              <button
                onClick={() => setPendingTab('overdue')}
                className={`px-2.5 py-1 rounded-md font-semibold transition ${
                  pendingTab === 'overdue' ? 'bg-white text-red-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Overdue ({pending.overdue_returns?.length || 0})
              </button>
            </div>
          }
        >
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {pendingTab === 'inward' && (
              pending.open_inward_dcs?.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  <ClipboardList className="w-6 h-6 mx-auto mb-1.5 text-slate-300" />
                  All inward delivery challans have been completed.
                </div>
              ) : (
                pending.open_inward_dcs.map((dc: any) => (
                  <div key={dc.id} className="px-4 py-3 flex items-center justify-between text-xs hover:bg-slate-50">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#0F172A]">{dc.dc_number}</span>
                        <StatusBadge status={dc.status} />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        From: {dc.vendor_name} → <span className="font-mono">{dc.location_id}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-mono text-slate-400">{dc.received_date}</span>
                      {user?.role === 'admin' && (
                        <Button variant="secondary" size="sm" onClick={() => navigate('/operations/inward')}>
                          Open
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )
            )}

            {pendingTab === 'outward' && (
              pending.open_outward_dcs?.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  <Truck className="w-6 h-6 mx-auto mb-1.5 text-slate-300" />
                  No draft or unallocated outward challans pending.
                </div>
              ) : (
                pending.open_outward_dcs.map((dc: any) => (
                  <div key={dc.id} className="px-4 py-3 flex items-center justify-between text-xs hover:bg-slate-50">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#0F172A]">{dc.dc_number}</span>
                        <StatusBadge status={dc.status} />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        <span className="font-mono">{dc.location_id}</span> → {dc.vendor_name}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-mono text-slate-400">{dc.dispatch_date}</span>
                      {user?.role === 'admin' && (
                        <Button variant="secondary" size="sm" onClick={() => navigate('/operations/outward')}>
                          Allocate
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )
            )}

            {pendingTab === 'overdue' && (
              pending.overdue_returns?.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  <CheckCircle2 className="w-6 h-6 mx-auto mb-1.5 text-emerald-500" />
                  No returnable outward challans are past their expected return date.
                </div>
              ) : (
                pending.overdue_returns.map((dc: any) => (
                  <div key={dc.id} className="px-4 py-3 flex items-center justify-between text-xs hover:bg-red-50/40">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-red-800">{dc.dc_number}</span>
                        <StatusBadge status={dc.status} />
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Partner: {dc.vendor_name} • Due: <strong className="font-mono text-red-700">{dc.expected_return_date}</strong>
                      </p>
                    </div>
                    {user?.role === 'admin' && (
                      <Button variant="secondary" size="sm" onClick={() => navigate('/operations/outward')}>
                        Track
                      </Button>
                    )}
                  </div>
                ))
              )
            )}
          </div>
        </Section>

        {/* Facility Inventory Summary */}
        <Section
          title="Facility Balances"
          subtitle="Tracked assets by location"
          action={
            <button
              onClick={() => navigate(`${basePath}/inventory`)}
              className="text-xs text-[#1E3A5F] hover:text-[#0F172A] font-semibold flex items-center gap-1"
            >
              <span>Full Matrix</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          }
        >
          <div className="p-3.5 space-y-2 max-h-72 overflow-y-auto">
            {locationDist.map((loc: any) => (
              <div
                key={loc.location_id}
                onClick={() => navigate(`${basePath}/parts?location=${encodeURIComponent(loc.location_id)}`)}
                className="p-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-xs cursor-pointer transition"
              >
                <div className="flex items-center justify-between font-semibold text-slate-800">
                  <span className="truncate pr-2 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#1E3A5F] shrink-0" />
                    {loc.name}
                  </span>
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums shrink-0">{loc.count}</span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1 pl-5">
                  <span className="font-mono uppercase">{loc.location_id}</span>
                  <span className="capitalize">{loc.type}</span>
                </div>
              </div>
            ))}
          </div>
        </Section>
      </div>

      {/* Bottom Row: Recent Stock Movements Ledger + Audit Trail + Active Exceptions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Section
          title="Recent Unit Movements"
          subtitle="Immutable ledger events (click UID for Digital Passport)"
          className="lg:col-span-2"
          action={
            user?.role === 'admin' && (
              <button
                onClick={() => navigate('/admin/stock-movements')}
                className="text-xs text-[#1E3A5F] hover:underline font-semibold"
              >
                Full Ledger
              </button>
            )
          }
        >
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {recentMovements.length === 0 && (!data?.latest_scans || data.latest_scans.length === 0) ? (
              <div className="py-10 text-center text-xs text-slate-400">No recent movements recorded.</div>
            ) : recentMovements.length > 0 ? (
              recentMovements.map((m: any) => (
                <div key={m.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                          m.movement_type === 'INWARD'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : m.movement_type === 'OUTWARD'
                            ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                            : m.movement_type === 'RETURN'
                            ? 'bg-sky-50 text-sky-800 border border-sky-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {m.movement_type}
                      </span>
                      <Link
                        to={`/parts/${encodeURIComponent(m.uid)}`}
                        className="font-mono font-bold text-[#0F172A] hover:underline"
                      >
                        {m.uid}
                      </Link>
                      {m.reference_id && (
                        <span className="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                          {m.reference_id}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {m.from_location || '—'} → <strong className="text-slate-700">{m.to_location || '—'}</strong> • by {m.performed_by}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusBadge status={m.after_status} dot={false} />
                    <div className="text-[10px] font-mono text-slate-400 mt-1">{m.timestamp}</div>
                  </div>
                </div>
              ))
            ) : (
              data.latest_scans.map((scan: any, i: number) => (
                <div key={scan.id || i} className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-slate-50">
                  <div>
                    <Link to={`/parts/${encodeURIComponent(scan.part_id)}`} className="font-mono font-bold text-[#0F172A] hover:underline">
                      {scan.part_id}
                    </Link>
                    <span className="ml-2 badge badge-slate uppercase text-[10px]">{scan.action}</span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {scan.user_name} at {scan.location}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">{scan.timestamp}</span>
                </div>
              ))
            )}
          </div>
        </Section>

        <Section title="Audit Activity Log" subtitle="Append-only security trace">
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {auditActivity.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">No audit events recorded.</p>
            ) : (
              auditActivity.map((aud: any) => (
                <div key={aud.id} className="px-4 py-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wide">{aud.action}</span>
                    <span className="text-[10px] font-mono text-slate-400">{aud.timestamp.slice(11, 19)}</span>
                  </div>
                  <p className="text-slate-500 text-[11px] mt-0.5 truncate">
                    {aud.entity} <strong className="text-slate-800 font-mono">{aud.entity_id}</strong> • {aud.actor}
                  </p>
                </div>
              ))
            )}
          </div>
        </Section>
      </div>

      {/* Active Alerts List */}
      <Section
        title={`Active Exceptions & Quality Non-Conformances (${data?.active_alerts?.length || 0})`}
        subtitle="Real-time alerts requiring acknowledgment"
      >
        {!data?.active_alerts || data.active_alerts.length === 0 ? (
          <div className="p-4 flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50/60">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>All systems nominal. No unacknowledged quality or security exceptions.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.active_alerts.map((alt: any) => (
              <div key={alt.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-start gap-2.5">
                  <span
                    className={`inline-block font-bold px-2 py-0.5 rounded text-[10px] uppercase shrink-0 mt-0.5 ${
                      alt.severity === 'critical' || alt.severity === 'error'
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {alt.type.replace('_', ' ')}
                  </span>
                  <div>
                    <span className="font-medium text-slate-800">{alt.message}</span>
                    {alt.part_id && (
                      <Link to={`/parts/${encodeURIComponent(alt.part_id)}`} className="font-mono text-[#1E3A5F] hover:underline block text-[11px] mt-0.5">
                        Open Part Passport: {alt.part_id}
                      </Link>
                    )}
                  </div>
                </div>
                {user?.role === 'admin' && (
                  <Button variant="secondary" size="sm" onClick={() => handleAcknowledgeAlert(alt.id)}>
                    Acknowledge
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
};
