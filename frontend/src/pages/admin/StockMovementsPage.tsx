import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, RefreshCw, ArrowRight, ShieldCheck
} from 'lucide-react';
import { trackerApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader, DataTable, DataTableColumn, StatusBadge, Button
} from '../../components/ui';
import type { StockMovement } from '../../types';

export const StockMovementsPage: React.FC = () => {
  const { user, selectedLocation } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin' || user?.role === 'viewer';
  const defaultLoc = isAdmin
    ? (selectedLocation && selectedLocation !== 'ALL' ? selectedLocation : '')
    : (selectedLocation && selectedLocation !== 'ALL' ? selectedLocation : user?.assigned_locations?.[0] || '');

  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [movementTypeFilter, setMovementTypeFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState(defaultLoc);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [locations, setLocations] = useState<string[]>([]);

  useEffect(() => {
    trackerApi.getLocations()
      .then((locs) => {
        if (locs.length > 0) setLocations(locs.map((l) => l.id));
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (selectedLocation) {
      if (isAdmin) {
        setLocationFilter(selectedLocation === 'ALL' ? '' : selectedLocation);
      } else if (selectedLocation !== 'ALL') {
        setLocationFilter(selectedLocation);
      }
    }
  }, [selectedLocation, isAdmin]);

  const loadMovements = useCallback(async () => {
    setLoading(true);
    try {
      const data = await trackerApi.getStockMovements({
        movement_type: movementTypeFilter || undefined,
        location_id: locationFilter || undefined,
        sort: sortOrder
      });
      setMovements(data);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load stock movement ledger');
    } finally {
      setLoading(false);
    }
  }, [movementTypeFilter, locationFilter, sortOrder, toast]);

  useEffect(() => {
    loadMovements();
  }, [loadMovements]);

  const columns: DataTableColumn<StockMovement>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp',
      sortable: true,
      render: (m) => (
        <span className="font-mono text-xs text-slate-500 whitespace-nowrap">
          {String(m.timestamp || '').slice(0, 19).replace('T', ' ')}
        </span>
      )
    },
    {
      key: 'movement_type',
      header: 'Event',
      sortable: true,
      render: (m) => <StatusBadge status={m.movement_type} />
    },
    {
      key: 'uid',
      header: 'Part UID',
      sortable: true,
      render: (m) => {
        const uid = m.uid || m.part_unit_id;
        return (
          <Link
            to={`/parts/${encodeURIComponent(uid)}`}
            className="font-mono font-semibold text-[#2563EB] dark:text-blue-400 hover:underline"
          >
            {uid}
          </Link>
        );
      }
    },
    {
      key: 'to_location',
      header: 'Custody Transition',
      sortable: true,
      render: (m) => (
        <div className="flex items-center gap-1.5 font-mono text-xs text-[#64748B] dark:text-slate-300">
          <span>{m.from_location || '—'}</span>
          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
          <span className="font-semibold text-[#172033] dark:text-white">{m.to_location || '—'}</span>
        </div>
      )
    },
    {
      key: 'after_status',
      header: 'Status Change',
      sortable: true,
      render: (m) => (
        <div className="flex items-center gap-1.5 text-xs">
          {m.before_status && (
            <>
              <span className="text-[#64748B] dark:text-slate-400">{m.before_status}</span>
              <ArrowRight className="w-3 h-3 text-slate-400" />
            </>
          )}
          <StatusBadge status={m.after_status || 'Recorded'} />
        </div>
      )
    },
    {
      key: 'quantity',
      header: 'Qty',
      sortable: true,
      align: 'center',
      render: (m) => (
        <span className="font-mono text-xs font-semibold text-[#172033] dark:text-white tabular-nums">
          {m.quantity ?? 1}
        </span>
      )
    },
    {
      key: 'purpose',
      header: 'Purpose',
      sortable: true,
      render: (m) => (
        <span className="text-xs text-[#64748B] dark:text-slate-300 truncate max-w-[160px] block" title={m.purpose}>
          {m.purpose || '—'}
        </span>
      )
    },
    {
      key: 'reference_id',
      header: 'Reference',
      sortable: true,
      render: (m) => m.reference_id ? (
        <span className="font-mono text-[11px] bg-slate-100 dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] px-1.5 py-0.5 rounded text-[#172033] dark:text-slate-200">
          {m.reference_id}
        </span>
      ) : (
        <span className="text-xs text-slate-400">—</span>
      )
    },
    {
      key: 'performed_by',
      header: 'Performed By',
      sortable: true,
      render: (m) => (
        <span className="font-mono text-xs text-[#172033] dark:text-slate-200">{m.performed_by}</span>
      )
    },
    {
      key: 'notes',
      header: 'Audit Notes',
      render: (m) => (
        <span className="text-xs text-[#64748B] dark:text-slate-400 max-w-[200px] truncate block" title={m.notes}>
          {m.notes || '—'}
        </span>
      )
    }
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Immutable Stock Movements Ledger"
        subtitle="Chronological unit-level audit trail for inward receipts, dispatches, returns, and inspections"
        badge={
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" />
            Append-Only Audit
          </span>
        }
        action={
          <Button variant="secondary" size="sm" onClick={loadMovements}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        }
      />

      <DataTable
        data={movements}
        columns={columns}
        rowKey={(m) => m.id}
        loading={loading}
        searchableKeys={(m) => [m.uid || '', m.part_unit_id, m.movement_type, m.from_location || '', m.to_location || '', m.reference_id || '', m.performed_by, m.purpose || '', m.notes || '']}
        searchPlaceholder="Search UID, challan reference, operator, location..."
        exportFilename="stock_movements_ledger"
        emptyTitle="No stock movements recorded"
        emptyDescription="Movements are automatically logged when physical units are received, dispatched, transferred, or inspected."
        toolbarFilters={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={movementTypeFilter}
              onChange={(e) => setMovementTypeFilter(e.target.value)}
              aria-label="Filter by movement type"
              className="input py-1.5 text-xs w-40"
            >
              <option value="">All Event Types</option>
              <option value="INWARD">INWARD</option>
              <option value="OUTWARD">OUTWARD</option>
              <option value="RETURN">RETURN</option>
              <option value="TRANSFER">TRANSFER</option>
              <option value="INSPECTION">INSPECTION</option>
              <option value="REPAIR">REPAIR</option>
              <option value="QUARANTINE">QUARANTINE</option>
              <option value="ADJUSTMENT">ADJUSTMENT</option>
            </select>
            {isAdmin && (
              <select
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                aria-label="Filter by facility"
                className="input py-1.5 text-xs w-40"
              >
                <option value="">All Facilities</option>
                {locations.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            )}
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'asc' | 'desc')}
              aria-label="Sort direction"
              className="input py-1.5 text-xs w-36"
            >
              <option value="desc">Newest First</option>
              <option value="asc">Oldest First</option>
            </select>
          </div>
        }
      />
    </div>
  );
};
