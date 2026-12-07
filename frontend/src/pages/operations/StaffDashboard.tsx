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
  Boxes,
  Box
} from 'lucide-react';
import { Button, KpiCard, KpiSkeletonGrid, PageHeader, Section, StatusBadge } from '../../components/ui';

export const StaffDashboard: React.FC = () => {
  const { user, selectedLocation } = useAuth();
  const navigate = useNavigate();

  const [stockSummary, setStockSummary] = useState<any>(null);
  const [recentMovements, setRecentMovements] = useState<any[]>([]);
  const [openInwardDcs, setOpenInwardDcs] = useState<any[]>([]);
  const [openOutwardDcs, setOpenOutwardDcs] = useState<any[]>([]);
  const [movementCount, setMovementCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [searchUid, setSearchUid] = useState('');
  const [showRegisterModal, setShowRegisterModal] = useState(false);

  const facility = selectedLocation || user?.assigned_locations?.[0] || 'PLANT-1';

  const loadMetrics = async () => {
    try {
      setLoading(true);
      const [summary, movements, inwardList, outwardList] = await Promise.all([
        trackerApi.getStockSummary().catch(() => null),
        trackerApi.getStockMovements({ location_id: facility }).catch(() => []),
        trackerApi.getInwardDCs({ location_id: facility }).catch(() => []),
        trackerApi.getOutwardDCs({ from_location_id: facility }).catch(() => []),
      ]);
      setStockSummary(summary);
      setMovementCount(Array.isArray(movements) ? movements.length : 0);
      setRecentMovements((movements || []).slice(0, 8));
      setOpenInwardDcs(
        (Array.isArray(inwardList) ? inwardList : []).filter((d: any) => ['Draft', 'Partial'].includes(d.status)).slice(0, 5)
      );
      setOpenOutwardDcs(
        (Array.isArray(outwardList) ? outwardList : []).filter((d: any) => ['Draft', 'Allocated', 'Dispatched'].includes(d.status)).slice(0, 5)
      );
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
    stockSummary?.available_stock ??
    ((stockSummary?.by_status?.['Available'] || 0) + (stockSummary?.by_status?.['In Stock'] || 0));
  const inTransitCount =
    stockSummary?.in_transit_stock ??
    ((stockSummary?.by_status?.['Dispatched'] || 0) + (stockSummary?.by_status?.['In Transit'] || 0));

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Shop-Floor Operations — ${facility}`}
        subtitle={`Authorized workspace for ${user?.name || user?.username}. Execute inward receiving, outward dispatches, QR scans, and label printing.`}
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
              Register Unit &amp; QR
            </Button>
          </>
        }
      />

      {/* UID Lookup & Direct Operational Actions */}
      <div className="card p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <form onSubmit={handleUidLookup} className="w-full lg:flex-1 lg:max-w-lg flex flex-col min-[400px]:flex-row items-stretch min-[400px]:items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={searchUid}
              onChange={(e) => setSearchUid(e.target.value)}
              aria-label="Enter Part UID for Digital Passport lookup"
              placeholder="Scan or type Part UID (e.g. PRT-2026-000001)..."
              className="input pl-8 font-mono text-xs md:h-9"
            />
          </div>
          <Button type="submit" variant="primary" size="md" rightIcon={<ChevronRight className="w-3.5 h-3.5" />} className="w-full min-[400px]:w-auto">
            Open Passport
          </Button>
        </form>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <Button variant="success" size="md" onClick={() => navigate('/operations/inward?new=1')} leftIcon={<ArrowDownLeft className="w-3.5 h-3.5" />}>
            Receive Parts
          </Button>
          <Button variant="primary" size="md" onClick={() => navigate('/operations/outward?new=1')} leftIcon={<ArrowUpRight className="w-3.5 h-3.5" />}>
            Dispatch Parts
          </Button>
          <Button variant="secondary" size="md" onClick={() => navigate('/scan')} leftIcon={<QrCode className="w-3.5 h-3.5" />}>
            QR Scanner
          </Button>
          <Button variant="secondary" size="md" onClick={() => navigate('/operations/parts')} leftIcon={<Box className="w-3.5 h-3.5" />}>
            UID Registry
          </Button>
          <Button variant="secondary" size="md" onClick={() => navigate('/operations/labels')} leftIcon={<Printer className="w-3.5 h-3.5" />} className="col-span-2 sm:col-span-1">
            Labels
          </Button>
        </div>
      </div>

      {/* KPI Snapshot */}
      {loading && !stockSummary ? (
        <KpiSkeletonGrid count={4} />
      ) : (
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard label="Total Tracked Units" value={stockSummary?.total_units || 0} color="navy" icon={<Boxes className="w-4 h-4" />} />
          <KpiCard label="Available / In Stock" value={availableCount} color="green" icon={<CheckCircle2 className="w-4 h-4" />} />
          <KpiCard label="Dispatched / In Transit" value={inTransitCount} color="blue" icon={<Truck className="w-4 h-4" />} />
          <KpiCard label="Facility Ledger Moves" value={movementCount} color="slate" icon={<History className="w-4 h-4" />} />
        </div>
      )}

      {/* Facility Work Queues */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section
          title={`Pending Inward DCs (${facility})`}
          subtitle="Open or partially received consignments"
          action={
            <button
              type="button"
              onClick={() => navigate('/operations/inward')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Manage Inward
            </button>
          }
        >
          {openInwardDcs.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#64748B] dark:text-slate-400">
              No pending inward DCs at {facility}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1E2E47]">
              {openInwardDcs.map((dc) => (
                <div key={dc.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-[#17243A]/60">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-[#172033] dark:text-white">{dc.dc_number}</span>
                      <StatusBadge status={dc.status} />
                    </div>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate mt-0.5">
                      {dc.vendor_name || dc.vendor_id} · {dc.purpose}
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => navigate('/operations/inward')} className="self-start sm:self-auto shrink-0">
                    Receive
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section
          title={`Pending Outward DCs (${facility})`}
          subtitle="Draft, allocated, or in-transit dispatches"
          action={
            <button
              type="button"
              onClick={() => navigate('/operations/outward')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Manage Outward
            </button>
          }
        >
          {openOutwardDcs.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#64748B] dark:text-slate-400">
              No active outward DCs at {facility}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1E2E47]">
              {openOutwardDcs.map((dc) => (
                <div key={dc.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-[#17243A]/60">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-[#172033] dark:text-white">{dc.dc_number}</span>
                      <StatusBadge status={dc.status} />
                    </div>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate mt-0.5">
                      {dc.vendor_name || dc.vendor_id} · {dc.purpose}
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => navigate('/operations/outward')} className="self-start sm:self-auto shrink-0">
                    Dispatch
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      {/* Live Facility Ledger */}
      <Section
        title={`Live Facility Ledger (${facility})`}
        subtitle="Chronological log of recent physical movements"
        action={
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#16A34A] dark:text-emerald-400 font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Append-Only
          </span>
        }
      >
        {recentMovements.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#64748B] dark:text-slate-400">
            No movements recorded for facility {facility} yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1E2E47]">
            {recentMovements.map((m: any) => (
              <div key={m.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-[#17243A]/60">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="badge badge-navy font-mono text-[10px] uppercase">{m.movement_type}</span>
                    <Link
                      to={`/parts/${encodeURIComponent(m.uid || m.part_unit_id)}`}
                      className="font-mono font-bold text-[#2563EB] hover:underline"
                    >
                      {m.uid || m.part_unit_id}
                    </Link>
                    <StatusBadge status={m.after_status} dot={false} />
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 truncate">{m.notes}</p>
                </div>
                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                  <div className="text-[10px] font-mono text-[#64748B] dark:text-slate-400">
                    {String(m.timestamp || '').slice(0, 19).replace('T', ' ')}
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-slate-400">by {m.performed_by}</div>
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
