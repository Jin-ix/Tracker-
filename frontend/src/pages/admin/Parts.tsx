import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest, trackerApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PartUnit, Location } from '../../types';
import { PartRegisterModal } from '../../components/parts/PartRegisterModal';
import { BulkSelectionToolbar } from '../../components/parts/BulkSelectionToolbar';
import { BulkQrPrintModal } from '../../components/parts/BulkQrPrintModal';
import { toggleSelectionKey } from '../../utils/qrSelection';
import {
  QrCode,
  Eye,
  MapPin,
  RefreshCw,
  Printer,
} from 'lucide-react';
import { Button, DataTable, DataTableColumn, PageHeader, StatusBadge } from '../../components/ui';

export const Parts: React.FC = () => {
  const { user, selectedLocation } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isAdmin = user?.role === 'admin';
  const isViewer = user?.role === 'viewer';
  const canWrite = user?.role === 'admin' || user?.role === 'staff' || user?.role === 'operator';
  const canViewAll = isAdmin || isViewer;

  const [units, setUnits] = useState<PartUnit[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState(
    searchParams.get('location') ||
      (canViewAll ? '' : (selectedLocation && selectedLocation !== 'ALL' ? selectedLocation : user?.assigned_locations?.[0] || ''))
  );

  const [showUnitRegisterModal, setShowUnitRegisterModal] = useState(false);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [showBulkModal, setShowBulkModal] = useState(false);

  const loadUnits = useCallback(async () => {
    try {
      setLoading(true);
      const data = await trackerApi.getPartUnits({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        location_id: locationFilter || undefined,
      });
      setUnits(data || []);
    } catch (err: any) {
      toast.error('Failed to load part units', err.message);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, locationFilter, toast]);

  useEffect(() => {
    apiRequest<Location[]>('/locations')
      .then((locs) => setLocations(locs || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!canViewAll && selectedLocation && selectedLocation !== 'ALL') {
      setLocationFilter(selectedLocation);
    }
  }, [selectedLocation, canViewAll]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadUnits();
    }, 250);
    return () => clearTimeout(timer);
  }, [loadUnits]);

  const columns: DataTableColumn<PartUnit>[] = useMemo(
    () => [
      {
        key: 'uid',
        header: 'Unit UID & Serial',
        sortable: true,
        sortValue: (u) => u.uid,
        exportValue: (u) => u.uid,
        render: (u) => (
          <div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/parts/${encodeURIComponent(u.uid)}`);
              }}
              className="font-mono font-bold text-[#2563EB] dark:text-blue-400 hover:underline text-xs text-left"
            >
              {u.uid}
            </button>
            <div className="text-[11px] text-[#64748B] dark:text-slate-400 font-mono">
              SN: {u.serial_number || '—'}
            </div>
          </div>
        ),
      },
      {
        key: 'part_name',
        header: 'Part Specification',
        sortable: true,
        sortValue: (u) => u.part_name || u.part_number || u.catalog_id,
        exportValue: (u) => `${u.part_name || ''} (${u.part_number || u.catalog_id})`,
        render: (u) => (
          <div>
            <div className="font-semibold text-[#172033] dark:text-slate-100 text-xs">{u.part_name || 'Mechanical Component'}</div>
            <div className="text-[11px] text-[#64748B] dark:text-slate-400 font-mono">
              {u.part_number || u.catalog_id} {u.revision ? `· Rev ${u.revision}` : ''}
            </div>
          </div>
        ),
      },
      {
        key: 'lot_number',
        header: 'Lot & Bin',
        sortable: true,
        sortValue: (u) => u.lot_number || '',
        exportValue: (u) => `${u.lot_number || ''} / ${u.storage_location || 'Main Store'}`,
        render: (u) => (
          <div className="text-xs text-[#172033] dark:text-slate-200">
            <div className="font-mono">Lot: {u.lot_number || '—'}</div>
            <div className="text-[11px] text-[#64748B] dark:text-slate-400">{u.storage_location || 'Main Store'}</div>
          </div>
        ),
      },
      {
        key: 'current_location_id',
        header: 'Facility',
        sortable: true,
        sortValue: (u) => u.current_location_id,
        exportValue: (u) => u.current_location_id,
        render: (u) => (
          <div className="inline-flex items-center gap-1 text-xs font-semibold text-[#172033] dark:text-slate-200">
            <MapPin className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
            <span className="font-mono">{u.current_location_id}</span>
          </div>
        ),
      },
      {
        key: 'current_status',
        header: 'Status',
        sortable: true,
        sortValue: (u) => u.current_status,
        exportValue: (u) => u.current_status,
        render: (u) => <StatusBadge status={u.current_status} />,
      },
      {
        key: 'quantity',
        header: 'Qty',
        align: 'center',
        sortable: true,
        sortValue: (u) => u.quantity ?? 1,
        exportValue: (u) => u.quantity ?? 1,
        render: (u) => <span className="font-mono font-semibold text-[#172033] dark:text-white tabular-nums">{u.quantity ?? 1}</span>,
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (u) => (
          <div className="flex items-center justify-end gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/parts/${encodeURIComponent(u.uid)}`);
              }}
              leftIcon={<Eye className="w-3.5 h-3.5" />}
            >
              Passport
            </Button>
            {canWrite && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  trackerApi.openLabelPdf(u.uid, { code_type: 'QR' });
                }}
                className="btn btn-sm btn-ghost text-[#1E3A5F]"
                title="Print Thermal QR Label"
                aria-label={`Print label for ${u.uid}`}
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        ),
      },
    ],
    [canWrite, navigate]
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Parts & UID Register"
        subtitle="Serialized unit traceability, signed QR identities, current custody, and lifecycle state"
        badge={
          <div className="flex items-center gap-1.5">
            <span className="badge badge-navy font-mono">{units.length} UNITS</span>
            {isViewer && <span className="badge badge-green">READ-ONLY</span>}
          </div>
        }
        action={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={loadUnits}
              loading={loading}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Refresh
            </Button>
            {canWrite && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setShowUnitRegisterModal(true)}
                leftIcon={<QrCode className="w-3.5 h-3.5" />}
              >
                Register Unit &amp; QR
              </Button>
            )}
          </>
        }
      />

      <BulkSelectionToolbar
        selectedCount={selectedUids.length}
        canPrint={canWrite}
        onPrint={() => setShowBulkModal(true)}
        onClear={() => setSelectedUids([])}
      />

      <DataTable
        data={units}
        columns={columns}
        rowKey={(u) => u.uid}
        loading={loading}
        loadingText="Loading serialized UID register..."
        emptyTitle="No physical units match current filters"
        emptyDescription="Adjust the status, facility, or search query, or register a new serialized unit."
        externalSearch={search}
        onExternalSearchChange={setSearch}
        searchPlaceholder="Search by Part UID, Part Number, Name, Serial, Lot or Bin..."
        exportFilename="parts_uid_register"
        onRowClick={(u) => navigate(`/parts/${encodeURIComponent(u.uid)}`)}
        selectable={canWrite}
        selectedKeys={selectedUids}
        onSelectionChange={setSelectedUids}
        toolbarFilters={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="input h-8 text-xs py-1 w-40"
            >
              <option value="">All Statuses</option>
              {[
                'Available',
                'In Stock',
                'Dispatched',
                'In Transit',
                'Received',
                'Under Inspection',
                'Under Repair',
                'Quarantined',
                'Lost',
                'Retired',
              ].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label="Filter by facility"
              className="input h-8 text-xs py-1 w-44"
            >
              {canViewAll && <option value="">All Facilities</option>}
              {locations
                .filter((loc) => canViewAll || (user?.assigned_locations || []).includes(loc.id))
                .map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({loc.id})
                  </option>
                ))}
            </select>
          </div>
        }
      />

      {canWrite && (
        <>
          <PartRegisterModal
            open={showUnitRegisterModal}
            onClose={() => setShowUnitRegisterModal(false)}
            onRegistered={() => loadUnits()}
          />
          <BulkQrPrintModal
            open={showBulkModal}
            onClose={() => setShowBulkModal(false)}
            selectedUids={selectedUids}
            onRemoveUid={(uid) => setSelectedUids((prev) => toggleSelectionKey(prev, uid, false))}
            onPrinted={() => loadUnits()}
          />
        </>
      )}
    </div>
  );
};
