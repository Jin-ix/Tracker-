import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { trackerApi } from '../../api/client';
import { PartRegisterModal } from '../../components/parts/PartRegisterModal';
import {
  ArrowDownLeft,
  ArrowUpRight,
  QrCode,
  Truck,
  History,
  CheckCircle2,
  ChevronRight,
  Search,
  ShieldCheck,
  Printer,
  Plus,
  RefreshCw,
  Boxes
} from 'lucide-react';
import { Button, KpiCard, PageHeader, Section, StatusBadge } from '../../components/ui';

export const StaffDashboard: React.FC = () => {
  const { user, selectedLocation } = useAuth();
  const navigate = useNavigate();

  const [stockSummary, setStockSummary] = useState<any>(null);
  const [recentMovements, setRecentMovements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchUid, setSearchUid] = useState('');
  const [showRegisterModal, setShowRegisterModal] = useState(false);

  const facility = selectedLocation || user?.assigned_locations?.[0] || 'PLANT-1';

  const loadMetrics = async () => {
    try {
      setLoading(true);
      const [summary, movements] = await Promise.all([
        trackerApi.getStockSummary().catch(() => null),
        trackerApi.getStockMovements({ location_id: facility }).catch(() => []),
      ]);
      setStockSummary(summary);
      setRecentMovements((movements || []).slice(0, 8));
    } catch (err) {
      console.error('Failed to load operational dashboard data', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetrics();
  }, [facility]);

  const handleUidLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchUid.trim()) {
      navigate(`/parts/${encodeURIComponent(searchUid.trim().toUpperCase())}`);
    }
  };

  const availableCount =
    (stockSummary?.status_breakdown?.['Available'] || 0) +
    (stockSummary?.status_breakdown?.['In Stock'] || 0);
  const inTransitCount =
    (stockSummary?.status_breakdown?.['Dispatched'] || 0) +
    (stockSummary?.status_breakdown?.['In Transit'] || 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Operations Hub — ${facility}`}
        subtitle={`Operator workstation for ${user?.name || user?.username}. Execute inward receipts, outward dispatches, QR scans & label prints.`}
        badge={<span className="badge badge-navy font-mono uppercase">FACILITY: {facility}</span>}
        action={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={loadMetrics}
              loading={loading}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setShowRegisterModal(true)}
              leftIcon={<Plus className="w-3.5 h-3.5" />}
            >
              Register New Part & QR
            </Button>
          </>
        }
      />

      {/* Quick Part Passport Lookup Bar */}
      <div className="card p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <form onSubmit={handleUidLookup} className="flex-1 max-w-lg flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchUid}
              onChange={(e) => setSearchUid(e.target.value)}
              placeholder="Enter Part UID (e.g. PRT-2026-000001) to open Digital Passport..."
              className="input pl-9 font-mono text-xs h-9"
            />
          </div>
          <Button type="submit" variant="primary" size="md" rightIcon={<ChevronRight className="w-3.5 h-3.5" />}>
            Open Passport
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="md" onClick={() => navigate('/scan')} leftIcon={<QrCode className="w-3.5 h-3.5" />}>
            Launch QR Scanner
          </Button>
          <Button variant="secondary" size="md" onClick={() => navigate('/operations/labels')} leftIcon={<Printer className="w-3.5 h-3.5" />}>
            Thermal Labels
          </Button>
        </div>
      </div>

      {/* KPI Snapshot */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total Tracked Units" value={stockSummary?.total_units || 0} color="navy" icon={<Boxes className="w-4 h-4" />} />
        <KpiCard label="Available / In Stock" value={availableCount} color="green" icon={<CheckCircle2 className="w-4 h-4" />} />
        <KpiCard label="Dispatched / In Transit" value={inTransitCount} color="purple" icon={<Truck className="w-4 h-4" />} />
        <KpiCard label="Total Ledger Moves" value={stockSummary?.total_movement_events || 0} color="blue" icon={<History className="w-4 h-4" />} />
      </div>

      {/* Dual Operational Choices */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="card p-5 flex flex-col justify-between border-t-2 border-t-emerald-600">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                <ArrowDownLeft className="w-5 h-5" />
              </div>
              <span className="badge badge-green font-mono text-[10px] uppercase">Inbound Receiving</span>
            </div>
            <h2 className="text-base font-bold text-slate-900">Inward Operations & Returns</h2>
            <p className="text-xs text-slate-600 mt-1 mb-4 leading-relaxed">
              Receive vendor consignments, record serialized unit receipts, track discrepancies, upload inspection attachments, and log returns while preserving permanent UIDs.
            </p>
            <div className="space-y-1.5 text-xs text-slate-700 mb-5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Multi-item Inward Delivery Challan receiving</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Serialized UID & opaque signed PT2 QR tag generation</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Partial & multi-return reconciliation against dispatches</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <Button
              variant="success"
              size="md"
              className="w-full"
              onClick={() => navigate('/operations/inward')}
              rightIcon={<ChevronRight className="w-4 h-4" />}
            >
              Launch Inward Workflow
            </Button>
          </div>
        </div>

        <div className="card p-5 flex flex-col justify-between border-t-2 border-t-[#0F172A]">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[#0F172A]">
                <ArrowUpRight className="w-5 h-5" />
              </div>
              <span className="badge badge-navy font-mono text-[10px] uppercase">Outbound Dispatch</span>
            </div>
            <h2 className="text-base font-bold text-slate-900">Outward Delivery Challans</h2>
            <p className="text-xs text-slate-600 mt-1 mb-4 leading-relaxed">
              Create structured Outward Delivery Challans with expected return dates, select or QR-scan eligible units from stock, block double dispatch, and export PDFs.
            </p>
            <div className="space-y-1.5 text-xs text-slate-700 mb-5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F172A] shrink-0" />
                <span>Source inward receipt chaining prevents duplicate dispatch</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F172A] shrink-0" />
                <span>QR scan verification inside allocation workflow</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F172A] shrink-0" />
                <span>Official printable Delivery Challan PDF</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <Button
              variant="primary"
              size="md"
              className="w-full"
              onClick={() => navigate('/operations/outward')}
              rightIcon={<ChevronRight className="w-4 h-4" />}
            >
              Launch Outward Workflow
            </Button>
          </div>
        </div>
      </div>

      {/* Quick Tools Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { to: '/scan', icon: QrCode, title: 'Optical QR Scanner', sub: 'Context-aware shop floor actions' },
          { to: '/operations/labels', icon: Printer, title: 'Thermal Label Generator', sub: '50×30mm stickers & A4 sheets' },
          { to: '/scan/batch', icon: Truck, title: 'Consignment Batch Mode', sub: 'High-volume challan receiving' },
          { to: '/scan/my-history', icon: History, title: 'My Scan & Event Log', sub: 'Audit your operator transactions' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="card p-3.5 hover:border-slate-300 hover:shadow-card-md flex items-center gap-3 transition"
            >
              <div className="p-2.5 rounded-lg bg-slate-100 text-[#0F172A] border border-slate-200 shrink-0">
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold text-slate-900 block truncate">{item.title}</span>
                <span className="text-[11px] text-slate-500 block truncate">{item.sub}</span>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Recent Movements at Facility */}
      <Section
        title={`Live Facility Audit Ledger (${facility})`}
        subtitle="Immutable chronological log of recent physical movements"
        action={
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            Append-Only
          </span>
        }
      >
        {recentMovements.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No movements recorded for facility {facility} yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentMovements.map((m: any) => (
              <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="badge badge-navy font-mono text-[10px] uppercase">{m.movement_type}</span>
                    <Link
                      to={`/parts/${encodeURIComponent(m.uid || m.part_unit_id)}`}
                      className="font-mono font-bold text-[#0F172A] hover:underline"
                    >
                      {m.uid || m.part_unit_id}
                    </Link>
                    <StatusBadge status={m.after_status} dot={false} />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">{m.notes}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] font-mono text-slate-400">
                    {String(m.timestamp || '').slice(0, 19).replace('T', ' ')}
                  </div>
                  <div className="text-[11px] text-slate-500">by {m.performed_by}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <PartRegisterModal
        open={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        onRegistered={() => loadMetrics()}
      />
    </div>
  );
};
