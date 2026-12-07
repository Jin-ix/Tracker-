import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Layers,
  Package,
  Plus,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Button,
  DataTable,
  DataTableColumn,
  EmptyState,
  KpiCard,
  KpiSkeletonGrid,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from '../../components/ui';
import { BulkSelectionToolbar } from '../../components/parts/BulkSelectionToolbar';
import { BulkQrPrintModal } from '../../components/parts/BulkQrPrintModal';
import { toggleSelectionKey } from '../../utils/qrSelection';

interface InventoryOverallStats {
  total_parts: number;
  total_catalog_parts: number;
  total_units: number;
  available_stock: number;
  allocated_stock: number;
  inward_quantity: number;
  outward_quantity: number;
  in_stock: number;
  in_transit: number;
  received: number;
  inspected: number;
  rejected: number;
  awaiting_inspection: number;
}

interface InventoryMatrixItem {
  id: string;
  uid: string;
  catalog_id?: string | null;
  part_number: string;
  part_name: string;
  material?: string | null;
  uom?: string | null;
  serial_number?: string | null;
  lot_number?: string | null;
  quantity: number;
  available_quantity: number;
  allocated_quantity: number;
  inward_quantity: number;
  outward_quantity: number;
  vendor_name?: string | null;
  client_name?: string | null;
  party_name?: string | null;
  inward_dc_number?: string | null;
  outward_dc_number?: string | null;
  status: string;
  last_movement_type?: string | null;
  last_transaction_date?: string | null;
  detail_path: string;
  record_source: 'part_unit' | 'legacy_part';
}

interface InventorySummaryResponse {
  overall: InventoryOverallStats;
  items: InventoryMatrixItem[];
  total_items: number;
}

function formatTransactionDate(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const Inventory: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const canReceiveInventory = user?.role === 'admin';

  const [data, setData] = useState<InventorySummaryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [partyFilter, setPartyFilter] = useState<string>('all');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [showBulkModal, setShowBulkModal] = useState<boolean>(false);

  const basePath = user?.role === 'viewer' ? '/viewer' : '/admin';
  const getDetailPath = useCallback(
    (row: InventoryMatrixItem) =>
      row.record_source === 'legacy_part' ? `${basePath}/parts/${row.id}` : row.detail_path,
    [basePath]
  );

  const fetchInventory = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiRequest<InventorySummaryResponse>('/inventory/summary');
      setData(res);
    } catch (e: any) {
      const msg = e?.message || 'Unable to retrieve live inventory records from the server.';
      setError(msg);
      toast.error('Failed to load inventory matrix', msg);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchInventory();
  }, [fetchInventory]);

  const overall: InventoryOverallStats = data?.overall ?? {
    total_parts: 0,
    total_catalog_parts: 0,
    total_units: 0,
    available_stock: 0,
    allocated_stock: 0,
    inward_quantity: 0,
    outward_quantity: 0,
    in_stock: 0,
    in_transit: 0,
    received: 0,
    inspected: 0,
    rejected: 0,
    awaiting_inspection: 0,
  };

  const items: InventoryMatrixItem[] = useMemo(() => data?.items ?? [], [data]);

  const statusOptions = useMemo(() => {
    const unique = new Set<string>();
    items.forEach((item) => {
      if (item.status) unique.add(item.status);
    });
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const partyOptions = useMemo(() => {
    const unique = new Set<string>();
    items.forEach((item) => {
      if (item.vendor_name) unique.add(item.vendor_name);
      if (item.client_name) unique.add(item.client_name);
    });
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
      const matchesParty =
        partyFilter === 'all' ||
        item.vendor_name === partyFilter ||
        item.client_name === partyFilter;
      return matchesStatus && matchesParty;
    });
  }, [items, statusFilter, partyFilter]);

  const columns = useMemo<DataTableColumn<InventoryMatrixItem>[]>(
    () => [
      {
        key: 'uid',
        header: 'UID / Serial',
        sortable: true,
        sortValue: (row) => row.uid,
        exportValue: (row) => row.uid,
        render: (row) => (
          <div className="min-w-[140px]">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(getDetailPath(row));
              }}
              className="font-mono text-xs font-bold text-[#2563EB] dark:text-blue-400 hover:underline text-left"
            >
              {row.uid}
            </button>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              SN: {row.serial_number || '—'} · LOT: {row.lot_number || '—'}
            </p>
          </div>
        ),
      },
      {
        key: 'part',
        header: 'Part',
        sortable: true,
        sortValue: (row) => `${row.part_name} ${row.part_number}`,
        exportValue: (row) => `${row.part_name} (${row.part_number})`,
        render: (row) => (
          <div className="min-w-[160px]">
            <p className="text-xs font-semibold text-[#172033] dark:text-white truncate">{row.part_name}</p>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {row.part_number}
              {row.material ? ` · ${row.material}` : ''}
            </p>
          </div>
        ),
      },
      {
        key: 'stock',
        header: 'Stock Qty',
        align: 'right',
        sortable: true,
        sortValue: (row) => row.available_quantity,
        exportValue: (row) =>
          `Avail: ${row.available_quantity}, Alloc: ${row.allocated_quantity}, Total: ${row.quantity}`,
        render: (row) => (
          <div className="text-right tabular-nums">
            <span className="text-xs font-bold text-[#172033] dark:text-white">
              {row.quantity} {row.uom || 'Unit'}
            </span>
            <p className="text-[11px] mt-0.5">
              <span className="text-[#16A34A] dark:text-emerald-400 font-semibold">
                Avail {row.available_quantity}
              </span>
              <span className="text-slate-400 mx-1">·</span>
              <span
                className={
                  row.allocated_quantity > 0
                    ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                Alloc {row.allocated_quantity}
              </span>
            </p>
          </div>
        ),
      },
      {
        key: 'movements',
        header: 'Inward / Outward',
        align: 'right',
        sortable: true,
        sortValue: (row) => row.inward_quantity - row.outward_quantity,
        exportValue: (row) => `In: ${row.inward_quantity}, Out: ${row.outward_quantity}`,
        render: (row) => (
          <div className="text-right tabular-nums">
            <p className="text-xs font-semibold">
              <span className="text-[#2563EB] dark:text-blue-400">+{row.inward_quantity} In</span>
              <span className="text-slate-400 mx-1">/</span>
              <span className="text-[#D97706] dark:text-amber-400">-{row.outward_quantity} Out</span>
            </p>
            {(row.inward_dc_number || row.outward_dc_number) && (
              <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {row.inward_dc_number ? `IN: ${row.inward_dc_number}` : ''}
                {row.inward_dc_number && row.outward_dc_number ? ' · ' : ''}
                {row.outward_dc_number ? `OUT: ${row.outward_dc_number}` : ''}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'party',
        header: 'Client / Vendor',
        sortable: true,
        sortValue: (row) => row.party_name || '',
        exportValue: (row) => row.party_name || '—',
        render: (row) => (
          <div className="min-w-[140px]">
            {row.vendor_name || row.client_name ? (
              <>
                {row.vendor_name && (
                  <p className="text-xs text-[#172033] dark:text-slate-200 truncate">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-1">Vendor:</span>
                    {row.vendor_name}
                  </p>
                )}
                {row.client_name && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-1">Client:</span>
                    {row.client_name}
                  </p>
                )}
              </>
            ) : (
              <span className="text-xs text-slate-400">—</span>
            )}
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        sortValue: (row) => row.status,
        exportValue: (row) => row.status,
        render: (row) => <StatusBadge status={row.status} />,
      },
      {
        key: 'last_transaction',
        header: 'Last Transaction',
        sortable: true,
        sortValue: (row) => row.last_transaction_date || '',
        exportValue: (row) => formatTransactionDate(row.last_transaction_date),
        render: (row) => (
          <div className="min-w-[130px]">
            <p className="text-xs text-[#172033] dark:text-slate-200 tabular-nums">
              {formatTransactionDate(row.last_transaction_date)}
            </p>
            {row.last_movement_type && (
              <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-0.5">
                {row.last_movement_type}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'action',
        header: 'Action',
        align: 'right',
        render: (row) => (
          <Button
            size="sm"
            variant="secondary"
            rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
            onClick={(e) => {
              e.stopPropagation();
              navigate(getDetailPath(row));
            }}
          >
            Inspect
          </Button>
        ),
      },
    ],
    [getDetailPath, navigate]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventory Matrix"
        subtitle="Live database ledger of tracked parts, UID units, inward receipts, outward dispatches, and party balances"
        action={
          <div className="flex items-center gap-2">
            {canReceiveInventory && (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="w-3.5 h-3.5" />}
                onClick={() => navigate('/operations/inward')}
              >
                Receive Inventory
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              loading={loading}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={fetchInventory}
            >
              Refresh
            </Button>
          </div>
        }
      />

      {loading && !data ? (
        <div className="space-y-5">
          <KpiSkeletonGrid count={6} />
          <TableSkeleton rows={6} />
        </div>
      ) : error && !data ? (
        <div className="card p-10 text-center space-y-3 border-red-200 dark:border-red-900/50">
          <div className="mx-auto w-10 h-10 rounded-full bg-red-50 dark:bg-red-950/50 flex items-center justify-center text-[#DC2626]">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#172033] dark:text-white">Unable to Load Inventory Matrix</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">{error}</p>
          <div>
            <Button size="sm" variant="primary" leftIcon={<RefreshCw className="w-3.5 h-3.5" />} onClick={fetchInventory}>
              Retry
            </Button>
          </div>
        </div>
      ) : (
        <>
          {error && (
            <div className="card p-3 border-amber-200 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Refresh failed: {error}</span>
              </div>
              <Button size="sm" variant="secondary" onClick={fetchInventory}>
                Retry
              </Button>
            </div>
          )}

          {/* Genuine Database KPI Summary */}
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
            <KpiCard
              label="Total Parts"
              value={overall.total_catalog_parts}
              sub="Master catalogue"
              color="navy"
              icon={<Package className="w-4 h-4" />}
            />
            <KpiCard
              label="UID Units"
              value={overall.total_units}
              sub="Tracked inventory rows"
              color="slate"
              icon={<Layers className="w-4 h-4" />}
            />
            <KpiCard
              label="Available Stock"
              value={overall.available_stock}
              sub="Ready for dispatch"
              color="green"
              icon={<CheckCircle2 className="w-4 h-4" />}
            />
            <KpiCard
              label="Allocated / Out"
              value={overall.allocated_stock}
              sub="Dispatched or transit"
              color="purple"
              icon={<Truck className="w-4 h-4" />}
            />
            <KpiCard
              label="Inward Qty"
              value={overall.inward_quantity}
              sub="Received cumulative"
              color="blue"
              icon={<ArrowDownLeft className="w-4 h-4" />}
            />
            <KpiCard
              label="Outward Qty"
              value={overall.outward_quantity}
              sub="Dispatched cumulative"
              color="amber"
              icon={<ArrowUpRight className="w-4 h-4" />}
            />
          </div>

          {items.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<Boxes className="w-7 h-7" />}
                title="No inventory records available."
                description={
                  canReceiveInventory
                    ? 'Register parts in the catalogue or record an inward delivery challan to populate real-time inventory.'
                    : 'No operational part units or stock transactions have been recorded in the database yet.'
                }
                action={
                  canReceiveInventory ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        leftIcon={<Plus className="w-3.5 h-3.5" />}
                        onClick={() => navigate('/operations/inward')}
                      >
                        Receive via Inward DC
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => navigate('/admin/catalogue')}
                      >
                        Open Part Catalogue
                      </Button>
                    </div>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <DataTable
              title="Live Inventory Ledger"
              subtitle={`Showing ${filteredItems.length} of ${items.length} serialized & tracked inventory records`}
              data={filteredItems}
              columns={columns}
              rowKey={(row) => (row.record_source === 'part_unit' ? row.uid : row.id)}
              loading={loading}
              selectable={canReceiveInventory}
              selectedKeys={selectedUids}
              onSelectionChange={setSelectedUids}
              isRowSelectable={(row) => row.record_source === 'part_unit'}
              toolbarActions={
                canReceiveInventory ? (
                  <BulkSelectionToolbar
                    selectedCount={selectedUids.length}
                    canPrint={canReceiveInventory}
                    onPrint={() => setShowBulkModal(true)}
                    onClear={() => setSelectedUids([])}
                  />
                ) : undefined
              }
              searchPlaceholder="Search UID, part name, part number, serial, lot, client/vendor, DC..."
              searchableKeys={(row) => [
                row.uid,
                row.part_number,
                row.part_name,
                row.material || '',
                row.serial_number || '',
                row.lot_number || '',
                row.vendor_name || '',
                row.client_name || '',
                row.inward_dc_number || '',
                row.outward_dc_number || '',
                row.status,
              ]}
              exportFilename="tracker_inventory_matrix"
              onRowClick={(row) => navigate(getDetailPath(row))}
              emptyTitle="No matching inventory records"
              emptyDescription="Try clearing your search or status/party filters."
              renderMobileCard={(row) => (
                <div className="space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(getDetailPath(row));
                        }}
                        className="font-mono text-sm font-bold text-[#2563EB] dark:text-blue-400 hover:underline text-left break-all"
                      >
                        {row.uid}
                      </button>
                      <p className="font-semibold text-[#172033] dark:text-white text-sm mt-0.5">
                        {row.part_name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {row.part_number}
                        {row.material ? ` · ${row.material}` : ''}
                      </p>
                    </div>
                    <StatusBadge status={row.status} className="shrink-0" />
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D]">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                        Stock Balance
                      </span>
                      <span className="font-bold text-[#172033] dark:text-white tabular-nums">
                        Avail {row.available_quantity} / {row.quantity} {row.uom || 'Unit'}
                      </span>
                      {row.allocated_quantity > 0 && (
                        <span className="block text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
                          Allocated: {row.allocated_quantity}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                        Inward / Outward
                      </span>
                      <span className="font-semibold tabular-nums">
                        <span className="text-[#2563EB] dark:text-blue-400">+{row.inward_quantity} In</span>
                        <span className="text-slate-400 mx-1">/</span>
                        <span className="text-[#D97706] dark:text-amber-400">-{row.outward_quantity} Out</span>
                      </span>
                      {(row.serial_number || row.lot_number) && (
                        <span className="block text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          SN: {row.serial_number || '—'} · LOT: {row.lot_number || '—'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0 space-y-0.5">
                      {(row.vendor_name || row.client_name) && (
                        <p className="text-[#172033] dark:text-slate-200 truncate">
                          <span className="text-slate-500 dark:text-slate-400">Party: </span>
                          {row.client_name || row.vendor_name}
                        </p>
                      )}
                      <p className="text-slate-500 dark:text-slate-400">
                        Last Tx: <span className="font-mono">{formatTransactionDate(row.last_transaction_date)}</span>
                        {row.last_movement_type ? ` (${row.last_movement_type})` : ''}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(getDetailPath(row));
                      }}
                      className="w-full min-[420px]:w-auto"
                    >
                      Inspect
                    </Button>
                  </div>
                </div>
              )}
              toolbarFilters={
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full md:w-auto">
                  <select
                    aria-label="Filter by status"
                    className="input md:h-9 text-xs py-1 w-full sm:w-44"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="all">All Statuses ({items.length})</option>
                    {statusOptions.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  {partyOptions.length > 0 && (
                    <select
                      aria-label="Filter by client or vendor"
                      className="input md:h-9 text-xs py-1 w-full sm:w-48"
                      value={partyFilter}
                      onChange={(e) => setPartyFilter(e.target.value)}
                    >
                      <option value="all">All Clients &amp; Vendors</option>
                      {partyOptions.map((party) => (
                        <option key={party} value={party}>
                          {party}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              }
            />
          )}
        </>
      )}

      {canReceiveInventory && (
        <BulkQrPrintModal
          open={showBulkModal}
          onClose={() => setShowBulkModal(false)}
          selectedUids={selectedUids}
          onRemoveUid={(uid) => setSelectedUids((prev) => toggleSelectionKey(prev, uid, false))}
        />
      )}
    </div>
  );
};
