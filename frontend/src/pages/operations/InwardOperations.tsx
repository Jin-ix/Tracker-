import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft, Plus, RefreshCw, Eye, CheckCircle2,
  AlertTriangle, Building, FileText, Printer, ChevronRight,
  Boxes, Upload, Paperclip, QrCode, X
} from 'lucide-react';
import { trackerApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader, DataTable, DataTableColumn, StatusBadge, Button, Modal, ConfirmDialog,
  PartyCombobox, findExactParty, normalizePartyText
} from '../../components/ui';
import type { BusinessParty, PartCatalog, Attachment } from '../../types';

export const InwardOperations: React.FC = () => {
  const { user, selectedLocation } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';
  const isViewer = user?.role === 'viewer';
  const canWrite = user?.role === 'admin' || user?.role === 'staff' || user?.role === 'operator';
  const canViewAllFacilities = isAdmin || isViewer;
  const assignedFacility = user?.assigned_locations?.[0] || 'PLANT-1';
  const defaultFacility = canViewAllFacilities
    ? (selectedLocation && selectedLocation !== 'ALL' ? selectedLocation : 'ALL')
    : (selectedLocation && selectedLocation !== 'ALL' ? selectedLocation : assignedFacility);

  const [searchParams, setSearchParams] = useSearchParams();
  const [facilityFilter, setFacilityFilter] = useState<string>(defaultFacility);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [vendorFilter, setVendorFilter] = useState<string>('');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [locations, setLocations] = useState<string[]>([]);

  const [dcs, setDcs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [parties, setParties] = useState<BusinessParty[]>([]);
  const [catalogue, setCatalogue] = useState<PartCatalog[]>([]);

  // Detail Drawer / Modal
  const [selectedDC, setSelectedDC] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [dcAttachments, setDcAttachments] = useState<Attachment[]>([]);
  const [docType, setDocType] = useState<string>('challan');
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Create Inward DC Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createFacility, setCreateFacility] = useState<string>(
    facilityFilter === 'ALL' ? assignedFacility : facilityFilter
  );
  const [newDcNumber, setNewDcNumber] = useState('');
  const [newVendorId, setNewVendorId] = useState('');
  const [vendorInput, setVendorInput] = useState('');
  const [newClientId, setNewClientId] = useState('');
  const [newPurpose, setNewPurpose] = useState('');
  const [newVehicle, setNewVehicle] = useState('');
  const [newTransporter, setNewTransporter] = useState('');
  const [newItems, setNewItems] = useState<any[]>([
    { catalog_id: '', expected_quantity: 1, item_purpose: '', remarks: '' }
  ]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSubmitting, setCreateSubmitting] = useState(false);

  // Record Receipt Modal State
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [selectedItemForReceipt, setSelectedItemForReceipt] = useState<any>(null);
  const [isReturnUnit, setIsReturnUnit] = useState(false);
  const [existingUid, setExistingUid] = useState('');
  const [recSerial, setRecSerial] = useState('');
  const [recLot, setRecLot] = useState('');
  const [recCondition, setRecCondition] = useState<'OK' | 'Damaged' | 'Short' | 'Rework'>('OK');
  const [recInspection, setRecInspection] = useState<'Passed' | 'Pending' | 'Rejected'>('Passed');
  const [recNotes, setRecNotes] = useState('');
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [receiptSuccess, setReceiptSuccess] = useState<string | null>(null);
  const [receiptSubmitting, setReceiptSubmitting] = useState(false);
  const [confirmDefectOpen, setConfirmDefectOpen] = useState(false);

  useEffect(() => {
    if (selectedLocation) {
      if (canViewAllFacilities) {
        setFacilityFilter(selectedLocation);
      } else if (selectedLocation !== 'ALL') {
        setFacilityFilter(selectedLocation);
      }
    }
  }, [selectedLocation, canViewAllFacilities]);

  useEffect(() => {
    trackerApi.getLocations()
      .then((locs: any[]) => {
        if (locs.length > 0) setLocations(locs.map((l) => l.id));
      })
      .catch(() => { });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [dcData, partyData, catData] = await Promise.all([
        trackerApi.getInwardDCs({
          location_id: facilityFilter === 'ALL' ? undefined : facilityFilter,
          status: statusFilter || undefined
        }),
        trackerApi.getBusinessParties(),
        trackerApi.getPartCatalog()
      ]);
      const safeDcs = Array.isArray(dcData) ? dcData : [];
      const safeParties = Array.isArray(partyData) ? partyData : [];
      const safeCatalog = Array.isArray(catData) ? catData : [];
      setDcs(safeDcs);
      setParties(safeParties);
      setCatalogue(safeCatalog);

      if (safeCatalog.length > 0 && newItems.length === 1 && !newItems[0].catalog_id) {
        setNewItems([{ catalog_id: safeCatalog[0].id, expected_quantity: 1, item_purpose: '', remarks: '' }]);
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to load inward delivery challans';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [facilityFilter, statusFilter, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (catalogue.length > 0 && newItems.length > 0 && !newItems[0].catalog_id) {
      setNewItems((prev) => [{ ...prev[0], catalog_id: catalogue[0].id }, ...prev.slice(1)]);
    }
  }, [catalogue, newItems]);

  const handleOpenDCDetail = async (id: string) => {
    setLoadingDetail(true);
    try {
      const [detail, atts] = await Promise.all([
        trackerApi.getInwardDC(id),
        trackerApi.getAttachments('inward_dc', id).catch(() => [])
      ]);
      setSelectedDC(detail);
      setDcAttachments(atts);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load Inward DC detail');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleUploadDCAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedDC) return;
    setUploadingDoc(true);
    try {
      await trackerApi.uploadAttachment(file, 'inward_dc', selectedDC.id, docType);
      const atts = await trackerApi.getAttachments('inward_dc', selectedDC.id);
      setDcAttachments(atts);
      toast.success('Challan document attached');
    } catch (err: any) {
      toast.error(err.message || 'Failed to upload document');
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  };

  const handleCreateDC = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const trimmedVendor = normalizePartyText(vendorInput);
    if (!trimmedVendor) {
      setCreateError('Please enter or select a Supplying Vendor.');
      return;
    }
    if (trimmedVendor.length < 2 || /[<>]/.test(trimmedVendor)) {
      setCreateError('Supplying Vendor must be at least 2 valid characters without < or >.');
      return;
    }
    if (!newPurpose.trim()) {
      setCreateError('Please enter the challan purpose.');
      return;
    }
    const validItems = newItems.filter((i) => i.catalog_id && Number(i.expected_quantity) > 0);
    if (validItems.length === 0) {
      setCreateError('Please add at least one part item with expected quantity >= 1.');
      return;
    }

    setCreateSubmitting(true);
    try {
      const targetFacility = isAdmin ? createFacility : assignedFacility;
      const matchedVendor =
        (newVendorId ? parties.find((p) => p.id === newVendorId && normalizePartyText(p.name).toLowerCase() === trimmedVendor.toLowerCase()) : undefined) ||
        findExactParty(parties, trimmedVendor);
      const payload = {
        dc_number: newDcNumber.trim() || undefined,
        ...(matchedVendor ? { vendor_id: matchedVendor.id } : { vendor_name: trimmedVendor }),
        client_id: newClientId || undefined,
        receiving_location_id: targetFacility,
        purpose: newPurpose.trim(),
        vehicle_number: newVehicle.trim() || undefined,
        transporter: newTransporter.trim() || undefined,
        items: validItems.map((i) => ({
          catalog_id: i.catalog_id,
          expected_quantity: Number(i.expected_quantity),
          item_purpose: i.item_purpose?.trim() || newPurpose.trim(),
          remarks: i.remarks?.trim() || ''
        }))
      };

      const res = await trackerApi.createInwardDC(payload);
      toast.success(`Inward DC ${res.dc_number} created`);
      setShowCreateModal(false);
      setNewDcNumber('');
      setNewVendorId('');
      setVendorInput('');
      setNewPurpose('');
      setNewVehicle('');
      setNewTransporter('');
      setNewItems([{ catalog_id: catalogue[0]?.id || '', expected_quantity: 1, item_purpose: '', remarks: '' }]);
      await loadData();
      await handleOpenDCDetail(res.id);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create Inward DC');
    } finally {
      setCreateSubmitting(false);
    }
  };

  const handleResolveQrForReturn = async () => {
    const val = existingUid.trim();
    if (!val) return;
    try {
      if (val.includes('.') || val.startsWith('TRK:') || val.includes('/parts/')) {
        const verified = await trackerApi.verifyQrCode(val);
        if (verified?.uid) {
          setExistingUid(verified.uid);
          toast.success(`Verified returning unit ${verified.uid}`);
          return;
        }
      }
      setExistingUid(val.toUpperCase());
    } catch (err: any) {
      toast.warning(err.message || 'Could not resolve QR token');
    }
  };

  const submitReceiptConfirmed = async () => {
    if (!selectedDC || !selectedItemForReceipt || receiptSubmitting) return;
    setReceiptError(null);
    setReceiptSuccess(null);
    setReceiptSubmitting(true);
    try {
      const payload: Record<string, any> = {
        inward_dc_item_id: selectedItemForReceipt.id,
        condition: recCondition,
        inspection_status: recInspection,
        inspection_notes: recNotes.trim()
      };

      if (isReturnUnit) {
        if (!existingUid.trim()) {
          throw new Error('Please enter or scan the permanent UID of the returned part.');
        }
        payload.part_unit_id = existingUid.trim().toUpperCase();
      } else {
        if (!recSerial.trim() || !recLot.trim()) {
          throw new Error('Serial Number and Lot Number are required to register a new unit receipt.');
        }
        payload.serial_number = recSerial.trim();
        payload.lot_number = recLot.trim();
      }

      const res = await trackerApi.recordInwardReceipt(selectedDC.id, payload);
      const msg = `Unit ${res.uid} received (${res.condition} · ${res.status})`;
      setReceiptSuccess(msg);
      toast.success(msg);
      setRecSerial('');
      setRecLot('');
      setExistingUid('');
      const refreshed = await trackerApi.getInwardDC(selectedDC.id);
      setSelectedDC(refreshed);
      loadData();
    } catch (err: any) {
      setReceiptError(err.message || 'Failed to record unit receipt');
    } finally {
      setReceiptSubmitting(false);
    }
  };

  const handleRecordReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDC || !selectedItemForReceipt || receiptSubmitting) return;
    if (recInspection === 'Rejected' || recCondition === 'Damaged') {
      setConfirmDefectOpen(true);
      return;
    }
    await submitReceiptConfirmed();
  };

  const addItemRow = () => {
    const defaultCat = catalogue[0]?.id || '';
    setNewItems([...newItems, { catalog_id: defaultCat, expected_quantity: 1, item_purpose: '', remarks: '' }]);
  };

  const removeItemRow = (idx: number) => {
    if (newItems.length > 1) {
      setNewItems(newItems.filter((_, i) => i !== idx));
    }
  };

  const handlePrintLabel = async (uid: string) => {
    try {
      await trackerApi.openLabelPdf(uid);
    } catch (err: any) {
      toast.error(err.message || 'Failed to open thermal label PDF');
    }
  };

  const columns: DataTableColumn<any>[] = [
    {
      key: 'dc_number',
      header: 'DC Number',
      sortable: true,
      render: (dc) => (
        <button
          onClick={() => handleOpenDCDetail(dc.id)}
          className="font-mono font-semibold text-[#172033] dark:text-white hover:text-[#2563EB] dark:text-blue-400 hover:underline text-left"
        >
          {dc.dc_number}
        </button>
      )
    },
    {
      key: 'vendor_name',
      header: 'Supplying Vendor',
      sortable: true,
      render: (dc) => (
        <div className="flex items-center gap-1.5 text-[#172033] dark:text-slate-100">
          <Building className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate max-w-[180px]">{dc.vendor_name || 'N/A'}</span>
        </div>
      )
    },
    {
      key: 'receiving_location_name',
      header: 'Facility',
      sortable: true,
      render: (dc) => (
        <span className="font-mono text-xs text-[#172033] dark:text-slate-200 bg-slate-100 dark:bg-[#17243A] px-2 py-0.5 rounded">
          {dc.receiving_location_name}
        </span>
      )
    },
    {
      key: 'client_name',
      header: 'Client Ref',
      sortable: true,
      render: (dc) => dc.client_name ? (
        <span className="text-[#172033] dark:text-slate-200 text-xs">{dc.client_name}</span>
      ) : (
        <span className="text-slate-400 text-xs">—</span>
      )
    },
    {
      key: 'purpose',
      header: 'Purpose',
      sortable: true,
      render: (dc) => (
        <span className="text-[#64748B] dark:text-slate-300 max-w-[200px] truncate block" title={dc.purpose}>
          {dc.purpose}
        </span>
      )
    },
    {
      key: 'received_date',
      header: 'Date',
      sortable: true,
      render: (dc) => (
        <span className="font-mono text-xs text-[#64748B] dark:text-slate-400">
          {String(dc.received_date || '').slice(0, 10)}
        </span>
      )
    },
    {
      key: 'total_received',
      header: 'Progress',
      sortable: true,
      align: 'center',
      render: (dc) => {
        const expected = dc.total_expected || 0;
        const received = dc.total_received || 0;
        const pct = expected > 0 ? Math.min(100, Math.round((received / expected) * 100)) : 0;
        return (
          <div className="flex items-center justify-center gap-2">
            <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-600' : 'bg-amber-500'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="font-mono text-xs font-semibold text-[#172033] dark:text-slate-200 tabular-nums">
              {received}/{expected}
            </span>
          </div>
        );
      }
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      align: 'center',
      render: (dc) => <StatusBadge status={dc.status} />
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      exportValue: () => '',
      render: (dc) => (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => handleOpenDCDetail(dc.id)}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{canWrite ? 'Process' : 'View'}</span>
        </Button>
      )
    }
  ];

  const vendors = parties.filter((p) => p.type === 'vendor' || p.type === 'both');

  useEffect(() => {
    if (searchParams.get('new') === '1' && canWrite && !loading) {
      setCreateError(null);
      setCreateFacility(facilityFilter === 'ALL' ? assignedFacility : facilityFilter);
      setNewVendorId('');
      setVendorInput('');
      if (catalogue.length > 0 && !newItems[0]?.catalog_id) {
        setNewItems([{ catalog_id: catalogue[0].id, expected_quantity: 1, item_purpose: 'Standard Inward', remarks: '' }]);
      }
      setShowCreateModal(true);
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, canWrite, loading]);

  const filteredDcs = useMemo(() => {
    return dcs.filter((dc) => {
      if (vendorFilter && dc.vendor_id !== vendorFilter && dc.client_id !== vendorFilter) return false;
      if (dateFilter && String(dc.received_date || '').slice(0, 10) !== dateFilter) return false;
      return true;
    });
  }, [dcs, vendorFilter, dateFilter]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inward Delivery Challans"
        subtitle={
          canViewAllFacilities && facilityFilter === 'ALL'
            ? 'Receiving & UID registration ledger across all facilities'
            : `Receiving, inspection & UID registration at ${facilityFilter}`
        }
        badge={
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-[#16A34A] dark:text-emerald-400 border border-emerald-200">
            <ArrowDownLeft className="w-3.5 h-3.5" />
            {isViewer ? 'Read-Only' : 'Receiving'}
          </span>
        }
        action={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Button variant="secondary" size="sm" onClick={loadData}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            {canWrite && (
              <Button
                variant="primary"
                onClick={() => {
                  setCreateError(null);
                  setCreateFacility(facilityFilter === 'ALL' ? assignedFacility : facilityFilter);
                  setNewVendorId('');
                  setVendorInput('');
                  if (catalogue.length > 0 && (!newItems[0]?.catalog_id || !catalogue.some((c) => c.id === newItems[0]?.catalog_id))) {
                    setNewItems([{ catalog_id: catalogue[0].id, expected_quantity: 1, item_purpose: 'Standard Inward', remarks: '' }]);
                  }
                  setShowCreateModal(true);
                }}
              >
                <Plus className="w-4 h-4" />
                <span>New Inward DC</span>
              </Button>
            )}
          </div>
        }
      />

      {/* API Error Alert */}
      {loadError && (
        <div
          role="alert"
          className="card p-4 border-l-4 border-l-red-600 flex flex-wrap items-center justify-between gap-3 bg-red-50/70 dark:bg-red-500/10"
        >
          <div className="flex items-center gap-2.5 text-xs text-red-800 dark:text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={loadData}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {/* Register Table */}
      <DataTable
        data={filteredDcs}
        columns={columns}
        rowKey={(dc) => dc.id}
        loading={loading}
        searchableKeys={(dc) => [dc.dc_number || '', dc.vendor_name || '', dc.client_name || '', dc.purpose || '', dc.receiving_location_name || '', dc.status || '']}
        searchPlaceholder="Search DC number, vendor, client, purpose..."
        exportFilename="inward_delivery_challans"
        emptyTitle="No inward delivery challans found"
        emptyDescription="Create a new inward DC to receive incoming parts and generate unique QR UIDs."
        renderMobileCard={(dc) => {
          const expected = dc.total_expected || 0;
          const received = dc.total_received || 0;
          const pct = expected > 0 ? Math.min(100, Math.round((received / expected) * 100)) : 0;
          return (
            <div className="space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => handleOpenDCDetail(dc.id)}
                    className="font-mono text-sm font-bold text-[#2563EB] dark:text-blue-400 hover:underline text-left"
                  >
                    {dc.dc_number}
                  </button>
                  <p className="font-semibold text-[#172033] dark:text-white mt-0.5 truncate">
                    {dc.vendor_name || dc.vendor_id}
                  </p>
                  {dc.client_name && (
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">Client: {dc.client_name}</p>
                  )}
                </div>
                <StatusBadge status={dc.status} className="shrink-0" />
              </div>

              {dc.purpose && <p className="text-[11px] text-[#64748B] dark:text-slate-300 line-clamp-2">{dc.purpose}</p>}

              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <div className="flex-1 max-w-[120px] h-1.5 bg-slate-200 dark:bg-[#24344D] rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-600' : 'bg-amber-500'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <span className="font-mono text-[11px] font-semibold tabular-nums">
                    {received}/{expected}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#64748B] dark:text-slate-400 shrink-0">
                  {String(dc.received_date || '').slice(0, 10)}
                </span>
              </div>

              <div className="pt-1">
                <Button variant="secondary" size="sm" onClick={() => handleOpenDCDetail(dc.id)} className="w-full">
                  <Eye className="w-3.5 h-3.5" />
                  <span>{canWrite ? 'Process Receipt' : 'View Challan'}</span>
                </Button>
              </div>
            </div>
          );
        }}
        toolbarFilters={
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2 w-full md:w-auto">
            {canViewAllFacilities && (
              <select
                value={facilityFilter}
                onChange={(e) => setFacilityFilter(e.target.value)}
                aria-label="Filter by facility"
                className="input py-1 text-xs md:h-8 w-full lg:w-36"
              >
                <option value="ALL">All Facilities</option>
                {locations.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            )}
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              aria-label="Filter by client or vendor"
              className="input py-1 text-xs md:h-8 w-full lg:w-40"
            >
              <option value="">All Clients / Vendors</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter by received date"
              className="input py-1 text-xs md:h-8 w-full lg:w-36 font-mono"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="input py-1 text-xs md:h-8 w-full lg:w-36"
            >
              <option value="">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Partial">Partial (In Progress)</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
        }
      />

      {/* Selected Inward DC Detail Panel */}
      {loadingDetail && (
        <div className="card p-6 text-center text-xs text-[#64748B] dark:text-slate-400">
          Loading inward challan detail...
        </div>
      )}

      {selectedDC && !loadingDetail && (
        <div className="card p-3.5 sm:p-5 space-y-5 sm:space-y-6 border-l-4 border-l-emerald-600">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E2E8F0] dark:border-[#24344D] gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-bold text-[#172033] dark:text-white font-mono break-all">{selectedDC.dc_number}</h3>
                <StatusBadge status={selectedDC.status} />
                <span className="font-mono text-xs text-[#64748B] dark:text-slate-300 bg-slate-100 dark:bg-[#17243A] px-2 py-0.5 rounded">
                  {selectedDC.receiving_location_name}
                </span>
              </div>
              <p className="text-xs text-[#64748B] dark:text-slate-300 mt-1">
                Supplied by <strong className="text-[#172033] dark:text-white">{selectedDC.vendor_name}</strong>
                {selectedDC.client_name && <> · Client ref <strong className="text-[#172033] dark:text-white">{selectedDC.client_name}</strong></>}
                {selectedDC.purpose && <> · {selectedDC.purpose}</>}
              </p>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-4">
              <div className="sm:text-right">
                <span className="text-[10px] text-[#64748B] dark:text-slate-400 uppercase tracking-wider block font-semibold">
                  Received / Expected
                </span>
                <span
                  className={`text-sm font-bold font-mono tabular-nums ${selectedDC.discrepancy > 0 ? 'text-[#D97706] dark:text-amber-400' : 'text-[#16A34A] dark:text-emerald-400'
                    }`}
                >
                  {selectedDC.total_received} / {selectedDC.total_expected} ({selectedDC.discrepancy} pending)
                </span>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDC(null)}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#24344D] text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:text-white hover:bg-slate-100 dark:bg-[#17243A]"
                title="Close DC detail"
                aria-label="Close DC detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Line Items: Mobile Cards + Desktop Table */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-[#172033] dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <Boxes className="w-4 h-4 text-[#16A34A] dark:text-emerald-400" />
              <span>Line Items &amp; Unit Receiving</span>
            </h4>

            <div className="md:hidden space-y-2.5">
              {selectedDC.items?.map((itm: any) => (
                <div key={itm.id} className="p-3 rounded-lg border border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-[#172033] dark:text-white block">{itm.part_number}</span>
                      <span className="font-semibold text-[#172033] dark:text-slate-200 block">{itm.part_name}</span>
                      <span className="text-[11px] text-[#64748B] dark:text-slate-400">
                        {itm.material || '—'} · {itm.item_purpose || 'Standard'}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center p-2 rounded bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D]">
                    <div>
                      <span className="text-[10px] text-[#64748B] uppercase block">Expected</span>
                      <span className="font-mono font-bold">{itm.expected_quantity}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#64748B] uppercase block">Received</span>
                      <span className="font-mono font-bold text-[#16A34A] dark:text-emerald-400">{itm.received_quantity}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#64748B] uppercase block">Pending</span>
                      <span className="font-mono font-bold text-[#D97706] dark:text-amber-400">{itm.outstanding_quantity}</span>
                    </div>
                  </div>
                  {canWrite && (
                    <Button
                      size="sm"
                      variant="primary"
                      className="w-full"
                      onClick={() => {
                        setSelectedItemForReceipt(itm);
                        setReceiptError(null);
                        setReceiptSuccess(null);
                        setShowReceiptModal(true);
                      }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Receive Unit</span>
                    </Button>
                  )}
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto rounded-lg border border-[#E2E8F0] dark:border-[#24344D]">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Part Number</th>
                    <th>Part Name</th>
                    <th>Material</th>
                    <th>Item Purpose</th>
                    <th className="text-center">Expected</th>
                    <th className="text-center">Received</th>
                    <th className="text-center">Outstanding</th>
                    {canWrite && <th className="text-right">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {selectedDC.items?.map((itm: any) => (
                    <tr key={itm.id}>
                      <td className="font-mono font-semibold text-[#172033] dark:text-white">{itm.part_number}</td>
                      <td className="text-[#172033] dark:text-slate-200">{itm.part_name}</td>
                      <td className="text-[#64748B] dark:text-slate-400">{itm.material || '—'}</td>
                      <td className="text-[#64748B] dark:text-slate-300">{itm.item_purpose || 'Standard'}</td>
                      <td className="text-center font-mono font-semibold text-[#172033] dark:text-slate-100">{itm.expected_quantity}</td>
                      <td className="text-center font-mono font-semibold text-[#16A34A] dark:text-emerald-400">{itm.received_quantity}</td>
                      <td className="text-center font-mono font-semibold text-[#D97706] dark:text-amber-400">{itm.outstanding_quantity}</td>
                      {canWrite && (
                        <td className="text-right">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => {
                              setSelectedItemForReceipt(itm);
                              setReceiptError(null);
                              setReceiptSuccess(null);
                              setShowReceiptModal(true);
                            }}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Receive Unit</span>
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Physical Units Received */}
          <div className="space-y-3 pt-4 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <h4 className="text-xs font-semibold text-[#172033] dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400" />
              <span>Physical Units Received Under This Challan</span>
            </h4>

            {(!selectedDC.items || selectedDC.items.every((i: any) => !i.receipts || i.receipts.length === 0)) ? (
              <div className="p-6 text-center text-xs text-[#64748B] dark:text-slate-400 bg-[#F8FAFC] dark:bg-[#17243A] rounded-lg border border-dashed border-slate-300">
                No unit receipts recorded yet. Click "Receive Unit" above to inspect and tag individual physical units.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {selectedDC.items.flatMap((itm: any) =>
                  (itm.receipts || []).map((rec: any) => (
                    <div
                      key={rec.receipt_id}
                      className="p-3.5 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={`/parts/${encodeURIComponent(rec.part_unit_id)}`}
                          className="font-mono font-bold text-[#172033] dark:text-white hover:underline text-sm"
                        >
                          {rec.part_unit_id}
                        </Link>
                        <StatusBadge status={rec.condition === 'OK' ? 'Available' : 'Quarantined'} />
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] text-[#64748B] dark:text-slate-300 font-mono">
                        <div>Serial: <strong className="text-[#172033] dark:text-white">{rec.serial_number}</strong></div>
                        <div>Lot: <strong className="text-[#172033] dark:text-white">{rec.lot_number}</strong></div>
                      </div>

                      <div className="text-[11px] text-[#64748B] dark:text-slate-300">
                        Inspection: <strong className="text-[#172033] dark:text-white">{rec.inspection_status}</strong>
                        {rec.inspection_notes && (
                          <span className="block text-[#64748B] dark:text-slate-400 mt-0.5">{rec.inspection_notes}</span>
                        )}
                      </div>

                      <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-between text-[11px]">
                        {canWrite ? (
                          <button
                            type="button"
                            onClick={() => handlePrintLabel(rec.part_unit_id)}
                            className="text-[#2563EB] dark:text-blue-400 hover:text-[#172033] dark:text-white font-semibold inline-flex items-center gap-1"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Label 50×30mm</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">Read-Only</span>
                        )}
                        <Link
                          to={`/parts/${encodeURIComponent(rec.part_unit_id)}`}
                          className="text-[#2563EB] dark:text-blue-400 hover:underline font-medium inline-flex items-center gap-0.5"
                        >
                          <span>Passport</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Challan Documents & Photos */}
          <div className="space-y-3 pt-4 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[#172033] dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <Paperclip className="w-4 h-4 text-[#64748B] dark:text-slate-300" />
                <span>Challan Documents & Inspection Photos ({dcAttachments.length})</span>
              </h4>
              {canWrite && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                    aria-label="Attachment document type"
                    className="input py-1 text-xs w-full sm:w-40"
                  >
                    <option value="challan">Signed Challan</option>
                    <option value="photo">Part Photo</option>
                    <option value="qc_report">QC Report</option>
                    <option value="invoice">Invoice / E-Way</option>
                  </select>
                  <label className="btn btn-sm btn-secondary cursor-pointer inline-flex items-center justify-center gap-1.5 text-xs min-h-[44px] sm:min-h-0 px-3">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingDoc ? 'Uploading...' : 'Attach File / Photo'}</span>
                    <input
                      type="file"
                      accept="image/*,.pdf,.doc,.docx"
                      className="hidden"
                      disabled={uploadingDoc}
                      onChange={handleUploadDCAttachment}
                    />
                  </label>
                </div>
              )}
            </div>

            {dcAttachments.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                No documents attached to this inward DC yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {dcAttachments.map((att) => {
                  const isImage =
                    att.type === 'photo' || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(att.file_name || att.url || '');
                  return (
                    <a
                      key={att.id}
                      href={att.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2.5 p-2 rounded-lg border border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] hover:border-[#1E3A5F] transition text-xs"
                    >
                      {isImage && att.url ? (
                        <img
                          src={att.url}
                          alt={att.file_name || 'Attachment preview'}
                          className="w-10 h-10 rounded object-cover border border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#111C2E] shrink-0"
                        />
                      ) : (
                        <FileText className="w-4 h-4 text-[#1E3A5F] shrink-0 ml-1" aria-hidden="true" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[#172033] dark:text-white truncate">{att.file_name || att.name || 'Attachment'}</p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 uppercase font-mono">
                          {att.type} · {String(att.created_at || '').slice(0, 10)}
                        </p>
                      </div>
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Inward DC Modal */}
      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create Inward Delivery Challan"
        subtitle="Register new inbound delivery consignment for receiving and UID generation"
        size="lg"
      >
        {createError && (
          <div className="p-3 mb-4 rounded-lg bg-red-50 border border-red-200 text-[#DC2626] dark:text-red-400 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{createError}</span>
          </div>
        )}

        <form onSubmit={handleCreateDC} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">
                DC Number (Auto if blank)
              </label>
              <input
                type="text"
                value={newDcNumber}
                onChange={(e) => setNewDcNumber(e.target.value)}
                placeholder="e.g. IN/26-27/0045"
                className="input font-mono"
              />
            </div>

            <div>
              <PartyCombobox
                id="inward-supplying-vendor"
                label="Supplying Vendor"
                value={vendorInput}
                selectedId={newVendorId}
                parties={vendors}
                placeholder="Search existing vendor or type a new vendor..."
                newActionPrefix="Add new vendor"
                onChange={(text, matchedId) => {
                  setVendorInput(text);
                  setNewVendorId(matchedId);
                }}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">
                Receiving Facility *
              </label>
              {isAdmin ? (
                <select
                  value={createFacility}
                  onChange={(e) => setCreateFacility(e.target.value)}
                  className="input font-mono"
                >
                  {locations.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              ) : (
                <input type="text" value={assignedFacility} disabled className="input font-mono bg-slate-100 dark:bg-[#17243A]" />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">
                Client Reference (Optional)
              </label>
              <select
                value={newClientId}
                onChange={(e) => setNewClientId(e.target.value)}
                className="input"
              >
                <option value="">None (General Stock)</option>
                {parties
                  .filter((p) => p.type === 'client' || p.type === 'both')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">
                Challan Purpose (Header) *
              </label>
              <input
                type="text"
                value={newPurpose}
                onChange={(e) => setNewPurpose(e.target.value)}
                required
                placeholder="e.g. Raw Material / Forged Shaft Blanks"
                className="input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Vehicle No</label>
              <input
                type="text"
                value={newVehicle}
                onChange={(e) => setNewVehicle(e.target.value)}
                placeholder="e.g. MH-12-RN-7766"
                className="input font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Transporter</label>
              <input
                type="text"
                value={newTransporter}
                onChange={(e) => setNewTransporter(e.target.value)}
                placeholder="e.g. V-Trans Logistics"
                className="input"
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2 pt-3 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#172033] dark:text-slate-200 uppercase">Line Items (Parts Expected)</label>
              <button
                type="button"
                onClick={addItemRow}
                className="text-[#2563EB] dark:text-blue-400 hover:text-[#172033] dark:text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item</span>
              </button>
            </div>

            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {newItems.map((itm, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[#F8FAFC] dark:bg-[#17243A] p-2.5 rounded-lg border border-[#E2E8F0] dark:border-[#24344D] text-xs">
                  <select
                    value={itm.catalog_id}
                    onChange={(e) => {
                      const updated = [...newItems];
                      updated[idx].catalog_id = e.target.value;
                      setNewItems(updated);
                    }}
                    aria-label={`Line item ${idx + 1} part`}
                    className="input sm:col-span-5"
                    required
                  >
                    {catalogue.length === 0 ? (
                      <option value="" disabled>No catalog parts found</option>
                    ) : (
                      catalogue.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.part_number} — {c.name}
                        </option>
                      ))
                    )}
                  </select>

                  <div className="flex items-center gap-2 sm:col-span-7">
                    <input
                      type="number"
                      min="1"
                      value={itm.expected_quantity}
                      onChange={(e) => {
                        const updated = [...newItems];
                        updated[idx].expected_quantity = parseInt(e.target.value) || 1;
                        setNewItems(updated);
                      }}
                      placeholder="Qty"
                      aria-label={`Line item ${idx + 1} quantity`}
                      className="input w-20 sm:w-24 font-mono text-center shrink-0"
                      required
                    />

                    <input
                      type="text"
                      value={itm.item_purpose}
                      onChange={(e) => {
                        const updated = [...newItems];
                        updated[idx].item_purpose = e.target.value;
                        setNewItems(updated);
                      }}
                      placeholder="Item Purpose"
                      aria-label={`Line item ${idx + 1} purpose`}
                      className="input flex-1 min-w-0"
                    />

                    {newItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeItemRow(idx)}
                        aria-label={`Remove line item ${idx + 1}`}
                        className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-red-600 p-1.5 rounded shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <Button variant="secondary" type="button" onClick={() => setShowCreateModal(false)} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={createSubmitting} className="w-full sm:w-auto">
              Create Inward DC
            </Button>
          </div>
        </form>
      </Modal>

      {/* Record Unit Receipt Modal */}
      <Modal
        open={showReceiptModal && Boolean(selectedItemForReceipt)}
        onClose={() => setShowReceiptModal(false)}
        title="Receive & Tag Physical Unit"
        subtitle={selectedItemForReceipt ? `${selectedItemForReceipt.part_number} — ${selectedItemForReceipt.part_name}` : ''}
        size="md"
      >
        {receiptError && (
          <div className="p-3 mb-4 rounded-lg bg-red-50 border border-red-200 text-[#DC2626] dark:text-red-400 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{receiptError}</span>
          </div>
        )}

        {receiptSuccess && (
          <div className="p-3 mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-[#16A34A] dark:text-emerald-400 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{receiptSuccess}</span>
          </div>
        )}

        <form onSubmit={handleRecordReceipt} className="space-y-4">
          <div className="p-3 bg-[#F8FAFC] dark:bg-[#17243A] rounded-lg border border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-between text-xs">
            <div>
              <span className="font-semibold text-[#172033] dark:text-white block">Returned Unit Handling</span>
              <span className="text-[11px] text-[#64748B] dark:text-slate-400">Reuses existing permanent UID when returned from vendor/client</span>
            </div>
            <input
              type="checkbox"
              checked={isReturnUnit}
              onChange={(e) => setIsReturnUnit(e.target.checked)}
              className="h-4 w-4 accent-navy-800 rounded cursor-pointer"
            />
          </div>

          {isReturnUnit ? (
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">
                Scan QR Payload or Enter Permanent UID *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={existingUid}
                  onChange={(e) => setExistingUid(e.target.value)}
                  placeholder="PRT-2026-000012 or paste scanned QR token"
                  required
                  className="input font-mono flex-1"
                />
                <Button type="button" variant="secondary" onClick={handleResolveQrForReturn} title="Resolve QR token">
                  <QrCode className="w-4 h-4" />
                </Button>
              </div>
              <span className="text-[11px] text-[#64748B] dark:text-slate-400 block mt-1">
                Preserves original UID, adds a new inward receipt event, and logs a RETURN movement.
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Serial Number *</label>
                <input
                  type="text"
                  value={recSerial}
                  onChange={(e) => setRecSerial(e.target.value)}
                  placeholder="e.g. SN-9941"
                  required
                  className="input font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Heat / Lot Number *</label>
                <input
                  type="text"
                  value={recLot}
                  onChange={(e) => setRecLot(e.target.value)}
                  placeholder="e.g. LOT-2026-X"
                  required
                  className="input font-mono"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Physical Condition</label>
              <select
                value={recCondition}
                onChange={(e) => setRecCondition(e.target.value as any)}
                className="input"
              >
                <option value="OK">OK (Conforming)</option>
                <option value="Damaged">Damaged</option>
                <option value="Short">Short (Quantity variance)</option>
                <option value="Rework">Needs Rework</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Inspection Status</label>
              <select
                value={recInspection}
                onChange={(e) => setRecInspection(e.target.value as any)}
                className="input"
              >
                <option value="Passed">Passed</option>
                <option value="Pending">Pending QA</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Inspection / Receiving Notes</label>
            <textarea
              value={recNotes}
              onChange={(e) => setRecNotes(e.target.value)}
              rows={2}
              className="input"
            />
          </div>

          <div className="flex flex-wrap-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <Button variant="secondary" type="button" onClick={() => setShowReceiptModal(false)} className="w-full sm:w-auto">
              Close
            </Button>
            <Button type="submit" variant="primary" loading={receiptSubmitting} className="w-full sm:w-auto">
              Confirm Receipt &amp; Tag UID
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmDefectOpen}
        onClose={() => setConfirmDefectOpen(false)}
        onConfirm={async () => {
          setConfirmDefectOpen(false);
          await submitReceiptConfirmed();
        }}
        title="Confirm Quarantine / Defect Receipt"
        description={`You are recording this unit as "${recCondition}" / "${recInspection}". Quarantined units cannot be allocated to outward dispatches and will trigger an operational exception alert.`}
        confirmLabel="Confirm & Quarantine"
        variant="danger"
        loading={receiptSubmitting}
      />
    </div>
  );
};
