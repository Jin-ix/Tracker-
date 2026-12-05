import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Search, ArrowRight, RefreshCw, MapPin } from 'lucide-react';
import { Button, KpiCard, PageHeader, Spinner, EmptyState } from '../../components/ui';

export const Inventory: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const basePath = user?.role === 'viewer' ? '/viewer' : '/admin';

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');

  const fetchInventory = async () => {
    try {
      setLoading(true);
      const res = await apiRequest('/inventory/summary');
      setData(res);
    } catch (e: any) {
      toast.error('Failed to load inventory matrix', e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInventory();
  }, []);

  if (loading && !data) {
    return (
      <div className="card p-16 text-center">
        <Spinner size="lg" className="mx-auto mb-3" />
        <p className="text-xs text-slate-500 font-medium">Computing real-time multi-facility inventory matrix...</p>
      </div>
    );
  }

  const overall = data?.overall || {};
  const locations = data?.locations || [];

  const filteredLocations = locations.filter((loc: any) => {
    const matchesType = typeFilter === 'all' || loc.location_type === typeFilter;
    const q = search.toLowerCase();
    const matchesSearch =
      loc.location_name.toLowerCase().includes(q) ||
      loc.location_id.toLowerCase().includes(q) ||
      (loc.address || '').toLowerCase().includes(q);
    return matchesType && matchesSearch;
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Multi-Facility Inventory Matrix"
        subtitle="Live unit-level and part stock balances reconciled across manufacturing plants, warehouses, and vendor bays"
        badge={<span className="badge badge-green font-mono text-[10px]">LIVE BALANCE</span>}
        action={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={fetchInventory}
              loading={loading}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate(`${basePath}/parts`)}
              rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
            >
              Open Parts Register
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard label="Total Registered" value={overall.total_parts || 0} sub="Combined units & parts" color="navy" />
        <KpiCard label="Available / Stock" value={overall.in_stock || 0} sub="Ready for allocation" color="green" />
        <KpiCard label="Dispatched / Transit" value={overall.in_transit || 0} sub="Active outward flow" color="purple" />
        <KpiCard label="Received" value={overall.received || 0} sub="At receiving bay" color="blue" />
        <KpiCard label="Under QC / Repair" value={overall.awaiting_inspection || 0} sub="Inspection queue" color="amber" />
        <KpiCard label="Quarantined / Rej" value={overall.rejected || 0} sub="Non-conforming stock" color="red" />
      </div>

      {/* Filter Bar */}
      <div className="card p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Filter by facility name, code, or address..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input pl-8 py-1.5 h-8 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Facility Type:</span>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="input text-xs py-1 h-8 sm:w-48"
          >
            <option value="all">All Facility Types</option>
            <option value="plant">Manufacturing Plants</option>
            <option value="warehouse">Warehouses & Hubs</option>
            <option value="supplier">Suppliers & Vendors</option>
            <option value="department">Shop Floor Departments</option>
            <option value="customer">Customer Consignees</option>
          </select>
        </div>
      </div>

      {filteredLocations.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<MapPin className="w-5 h-5" />}
            title="No facilities match current filter"
            description="Adjust the search text or facility type filter."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredLocations.map((loc: any) => {
            const totalAtLoc = loc.total_parts || 0;
            const inStock = loc.in_stock || 0;
            const inTransit = loc.in_transit || 0;
            const received = loc.received || 0;
            const rejected = loc.rejected || 0;
            const inStockPct = totalAtLoc > 0 ? Math.round((inStock / totalAtLoc) * 100) : 0;

            return (
              <div key={loc.location_id} className="card p-4 hover:border-slate-300 dark:hover:border-slate-600 transition-colors flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <span className="font-mono text-[11px] font-bold text-[#172033] dark:text-slate-100 bg-slate-100 dark:bg-[#17243A] px-2 py-0.5 rounded border border-[#E2E8F0] dark:border-[#24344D]">
                      {loc.location_id}
                    </span>
                    <span className="badge badge-slate text-[10px] uppercase font-bold">
                      {loc.location_type}
                    </span>
                  </div>

                  <h3 className="font-bold text-[#172033] dark:text-white text-sm">{loc.location_name}</h3>
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 line-clamp-1">{loc.address || 'Active tracked facility'}</p>

                  <div className="mt-3.5 space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#64748B] dark:text-slate-400">Available Share</span>
                      <span className="font-mono font-bold text-[#172033] dark:text-slate-100 tabular-nums">
                        {inStockPct}% ({inStock} / {totalAtLoc})
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-[#17243A] rounded-full h-1.5 overflow-hidden flex">
                      <div className="bg-[#16A34A] h-1.5" style={{ width: `${inStockPct}%` }} />
                      <div
                        className="bg-[#DC2626] h-1.5"
                        style={{ width: `${totalAtLoc > 0 ? (rejected / totalAtLoc) * 100 : 0}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2 mt-3.5 pt-3 border-t border-slate-100 dark:border-[#1E2E47] text-center">
                    <div>
                      <span className="text-[10px] text-[#64748B] dark:text-slate-400 block">Avail</span>
                      <span className="font-mono font-bold text-[#16A34A] dark:text-emerald-400 text-xs tabular-nums">{inStock}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#64748B] dark:text-slate-400 block">Transit</span>
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 text-xs tabular-nums">{inTransit}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#64748B] dark:text-slate-400 block">Recvd</span>
                      <span className="font-mono font-bold text-[#2563EB] dark:text-blue-400 text-xs tabular-nums">{received}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#64748B] dark:text-slate-400 block">Rej/Quar</span>
                      <span className="font-mono font-bold text-[#DC2626] dark:text-red-400 text-xs tabular-nums">{rejected}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-[#1E2E47] flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => navigate(`${basePath}/parts?location=${encodeURIComponent(loc.location_id)}`)}
                    className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:underline flex items-center gap-1"
                  >
                    <span>Inspect Facility Stock</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
