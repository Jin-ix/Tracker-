import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight, Plus, RefreshCw, Eye, CheckCircle2,
  AlertTriangle, Building, Download, ChevronRight, Boxes,
  Send, ShieldCheck, Paperclip, Upload, FileText, QrCode, X, Calendar
} from 'lucide-react';
import { trackerApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader, DataTable, DataTableColumn, StatusBadge, Button, Modal, ConfirmDialog,
  PartyCombobox, findExactParty, normalizePartyText
} from '../../components/ui';
import type { BusinessParty, PartCatalog, Attachment } from '../../types';

export const OutwardOperations: React.FC = () => {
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
  const [partyFilter, setPartyFilter] = useState<string>('');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [locations, setLocations] = useState<string[]>([]);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [loadingPdfPreview, setLoadingPdfPreview] = useState(false);

  const [dcs, setDcs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [parties, setParties] = useState<BusinessParty[]>([]);
  const [catalogue, setCatalogue] = useState<PartCatalog[]>([]);

  // Selected DC Detail
  const [selectedDC, setSelectedDC] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [dcAttachments, setDcAttachments] = useState<Attachment[]>([]);
  const [docType, setDocType] = useState<string>('challan');
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Create Outward DC Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newDcNumber, setNewDcNumber] = useState('');
  const [newVendorId, setNewVendorId] = useState('');
  const [destinationPartyInput, setDestinationPartyInput] = useState('');
  const [newClientId, setNewClientId] = useState('');
  const [newPurpose, setNewPurpose] = useState('');
  const [newExpectedReturnDate, setNewExpectedReturnDate] = useState('');
  const [newVehicle, setNewVehicle] = useState('');
  const [newTransporter, setNewTransporter] = useState('');
  const [newDriver, setNewDriver] = useState('');
  const [newItems, setNewItems] = useState<any[]>([
    { catalog_id: '', requested_quantity: 1, item_purpose: '', remarks: '' }
  ]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSubmitting, setCreateSubmitting] = useState(false);

  // Allocate Physical Unit Modal
  const [showAllocModal, setShowAllocModal] = useState(false);
  const [selectedItemForAlloc, setSelectedItemForAlloc] = useState<any>(null);
  const [eligibleUnits, setEligibleUnits] = useState<any[]>([]);
  const [loadingEligible, setLoadingEligible] = useState(false);
  const [qrScanInput, setQrScanInput] = useState('');
  const [allocError, setAllocError] = useState<string | null>(null);
  const [allocSuccess, setAllocSuccess] = useState<string | null>(null);
  const [allocSubmitting, setAllocSubmitting] = useState(false);
  const [pendingDispatchUnit, setPendingDispatchUnit] = useState<any | null>(null);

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
        trackerApi.getOutwardDCs({
          from_location_id: facilityFilter === 'ALL' ? undefined : facilityFilter,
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
        setNewItems([{ catalog_id: safeCatalog[0].id, requested_quantity: 1, item_purpose: '', remarks: '' }]);
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to load outward delivery challans';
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
        trackerApi.getOutwardDC(id),
        trackerApi.getAttachments('outward_dc', id).catch(() => [])
      ]);
      setSelectedDC(detail);
      setDcAttachments(atts);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load Outward DC detail');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleUploadDCAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedDC) return;
    setUploadingDoc(true);
    try {
      await trackerApi.uploadAttachment(file, 'outward_dc', selectedDC.id, docType);
      const atts = await trackerApi.getAttachments('outward_dc', selectedDC.id);
      setDcAttachments(atts);
      toast.success('Outward challan document uploaded');
    } catch (err: any) {
      toast.error(err.message || 'Failed to upload document');
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  };

  const handleOpenAllocModal = async (item: any) => {
    setSelectedItemForAlloc(item);
    setAllocError(null);
    setAllocSuccess(null);
    setQrScanInput('');
    setShowAllocModal(true);
    setLoadingEligible(true);
    const dispatchFacility = selectedDC?.from_location_id || selectedDC?.from_location_name || (facilityFilter === 'ALL' ? assignedFacility : facilityFilter);
    try {
      const units = await trackerApi.getEligibleUnits(item.catalog_id, dispatchFacility);
      setEligibleUnits(units);
    } catch (err: any) {
      setAllocError(err.message || 'Failed to load eligible units');
    } finally {
      setLoadingEligible(false);
    }
  };

  const handleCreateDC = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const trimmedParty = normalizePartyText(destinationPartyInput);
    if (!trimmedParty) {
      setCreateError('Please enter or select a Destination Party.');
      return;
    }
    if (trimmedParty.length < 2 || /[<>]/.test(trimmedParty)) {
      setCreateError('Destination Party must be at least 2 valid characters without < or >.');
      return;
    }
    if (!newPurpose.trim()) {
      setCreateError('Please enter the challan purpose.');
      return;
    }
    const validItems = newItems.filter((i) => i.catalog_id && Number(i.requested_quantity) > 0);
    if (validItems.length === 0) {
      setCreateError('Please add at least one part item with requested quantity >= 1.');
      return;
    }

    setCreateSubmitting(true);
    try {
      const matchedParty =
        (newVendorId ? parties.find((p) => p.id === newVendorId && normalizePartyText(p.name).toLowerCase() === trimmedParty.toLowerCase()) : undefined) ||
        findExactParty(parties, trimmedParty);

      const payload: Record<string, any> = {
        dc_number: newDcNumber.trim() || undefined,
        ...(matchedParty ? { vendor_id: matchedParty.id } : { destination_party_name: trimmedParty }),
        client_id: newClientId || undefined,
        purpose: newPurpose.trim(),
        expected_return_date: newExpectedReturnDate ? `${newExpectedReturnDate}T00:00:00` : undefined,
        vehicle_number: newVehicle.trim() || undefined,
        transporter: newTransporter.trim() || undefined,
        driver_name: newDriver.trim() || undefined,
        items: validItems.map((i) => ({
          catalog_id: i.catalog_id,
          requested_quantity: Number(i.requested_quantity),
          item_purpose: i.item_purpose?.trim() || newPurpose.trim(),
          remarks: i.remarks?.trim() || ''
        }))
      };

      const res = await trackerApi.createOutwardDC(payload);
      toast.success(`Outward DC ${res.dc_number} created`);
      setShowCreateModal(false);
      setNewDcNumber('');
      setNewVendorId('');
      setDestinationPartyInput('');
      setNewPurpose('');
      setNewExpectedReturnDate('');
      setNewVehicle('');
      setNewTransporter('');
      setNewDriver('');
      setNewItems([{ catalog_id: catalogue[0]?.id || '', requested_quantity: 1, item_purpose: '', remarks: '' }]);
      await loadData();
      await handleOpenDCDetail(res.id);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create Outward DC');
    } finally {
      setCreateSubmitting(false);
    }
  };

  const handleAllocateUnit = async (unit: any) => {
    if (!selectedDC || !selectedItemForAlloc || allocSubmitting) return;
    setAllocError(null);
    setAllocSuccess(null);
    setAllocSubmitting(true);
    try {
      const payload = {
        outward_dc_item_id: selectedItemForAlloc.id,
        part_unit_id: unit.uid,
        inward_unit_receipt_id: unit.inward_unit_receipt_id
      };

      await trackerApi.allocateOutwardUnit(selectedDC.id, payload);
      const msg = `Unit ${unit.uid} dispatched on ${selectedDC.dc_number}`;
      setAllocSuccess(msg);
      toast.success(msg);

      const dispatchFacility = selectedDC.from_location_id || selectedDC.from_location_name || (facilityFilter === 'ALL' ? assignedFacility : facilityFilter);
      const [units, refreshed] = await Promise.all([
        trackerApi.getEligibleUnits(selectedItemForAlloc.catalog_id, dispatchFacility),
        trackerApi.getOutwardDC(selectedDC.id)
      ]);
      setEligibleUnits(units);
      setSelectedDC(refreshed);
      loadData();
    } catch (err: any) {
      setAllocError(err.message || 'Failed to allocate unit');
    } finally {
      setAllocSubmitting(false);
    }
  };

  const handleScanAndDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = qrScanInput.trim();
    if (!raw) return;
    setAllocError(null);

    let uid = raw.toUpperCase();
    try {
      if (raw.includes('.') || raw.startsWith('TRK:') || raw.includes('/parts/')) {
        const verified = await trackerApi.verifyQrCode(raw);
        if (verified?.uid) uid = verified.uid.toUpperCase();
      }
    } catch {
      // Fallback to raw UID match below
    }

    const match = eligibleUnits.find((u) => u.uid?.toUpperCase() === uid || u.serial_number?.toUpperCase() === uid);
    if (!match) {
      setAllocError(`Unit "${uid}" is not in the eligible stock list for this part and facility (either already dispatched, quarantined, or wrong facility).`);
      return;
    }

    setPendingDispatchUnit(match);
    setQrScanInput('');
  };

  const handleDownloadPDF = async (dcId: string) => {
    try {
      await trackerApi.openOutwardChallanPdf(dcId);
    } catch (err: any) {
      toast.error(err.message || 'Failed to generate Delivery Challan PDF');
    }
  };

  const handlePreviewPDF = async (dcId: string) => {
    setLoadingPdfPreview(true);
    try {
      const url = await trackerApi.getOutwardChallanPdfBlobUrl(dcId);
      setPdfPreviewUrl(url);
    } catch (err: any) {
      toast.error(err.message || 'Failed to preview Delivery Challan PDF');
    } finally {
      setLoadingPdfPreview(false);
    }
  };

  useEffect(() => {
    if (searchParams.get('new') === '1' && canWrite && !loading) {
      setCreateError(null);
      setNewVendorId('');
      setDestinationPartyInput('');
      if (catalogue.length > 0 && !newItems[0]?.catalog_id) {
        setNewItems([{ catalog_id: catalogue[0].id, requested_quantity: 1, item_purpose: 'Subcontract Machining', remarks: '' }]);
      }
      setShowCreateModal(true);
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, canWrite, loading]);

  const filteredDcs = useMemo(() => {
    return dcs.filter((dc) => {
      if (partyFilter && dc.vendor_id !== partyFilter && dc.client_id !== partyFilter) return false;
      if (dateFilter && String(dc.dispatch_date || '').slice(0, 10) !== dateFilter) return false;
      return true;
    });
  }, [dcs, partyFilter, dateFilter]);

  const addItemRow = () => {
    const defaultCat = catalogue[0]?.id || '';
    setNewItems([...newItems, { catalog_id: defaultCat, requested_quantity: 1, item_purpose: '', remarks: '' }]);
  };

  const removeItemRow = (idx: number) => {
    if (newItems.length > 1) {
      setNewItems(newItems.filter((_, i) => i !== idx));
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
          className="font-mono font-semibold text-[#172033] dark:text-white hover:underline text-left"
        >
          {dc.dc_number}
        </button>
      )
    },
    {
      key: 'vendor_name',
      header: 'Destination Party',
      sortable: true,
      render: (dc) => (
        <div className="flex items-center gap-1.5 text-[#172033] dark:text-slate-100">
          <Building className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate max-w-[180px]">{dc.vendor_name || 'N/A'}</span>
        </div>
      )
    },
    {
      key: 'from_location_name',
      header: 'From',
      sortable: true,
      render: (dc) => (
        <span className="font-mono text-xs text-[#172033] dark:text-slate-200 bg-slate-100 dark:bg-[#17243A] px-2 py-0.5 rounded">
          {dc.from_location_name}
        </span>
      )
    },
    {
      key: 'purpose',
      header: 'Purpose',
      sortable: true,
      render: (dc) => (
        <span className="text-[#64748B] dark:text-slate-300 max-w-[180px] truncate block" title={dc.purpose}>
          {dc.purpose}
        </span>
      )
    },
    {
      key: 'dispatch_date',
      header: 'Dispatch',
      sortable: true,
      render: (dc) => (
        <span className="font-mono text-xs text-[#64748B] dark:text-slate-400">
          {String(dc.dispatch_date || '').slice(0, 10)}
        </span>
      )
    },
    {
      key: 'expected_return_date',
      header: 'Expected Return',
      sortable: true,
      render: (dc) => dc.expected_return_date ? (
        <span className="font-mono text-xs text-[#172033] dark:text-slate-200">
          {String(dc.expected_return_date).slice(0, 10)}
        </span>
      ) : (
        <span className="text-xs text-slate-400">—</span>
      )
    },
    {
      key: 'total_allocated',
      header: 'Allocated / Req',
      sortable: true,
      align: 'center',
      render: (dc) => (
        <span className="font-mono text-xs font-semibold text-[#172033] dark:text-slate-100 tabular-nums">
          {dc.total_allocated} / {dc.total_requested}
        </span>
      )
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
        <div className="flex items-center justify-end gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => handleDownloadPDF(dc.id)}
            title="Open Challan PDF"
          >
            <Download className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleOpenDCDetail(dc.id)}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{canWrite ? 'Manage' : 'View'}</span>
          </Button>
        </div>
      )
    }
  ];

  const dispatchFacility = selectedDC?.from_location_name || (facilityFilter === 'ALL' ? assignedFacility : facilityFilter);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Outward Delivery Challans"
        subtitle={
          canViewAllFacilities && facilityFilter === 'ALL'
            ? 'Dispatch & source-receipt allocation across all facilities'
            : `Dispatch & source-receipt allocation from ${facilityFilter}`
        }
        badge={
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <ArrowUpRight className="w-3.5 h-3.5" />
            {isViewer ? 'Read-Only' : 'Dispatch'}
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
                  setNewVendorId('');
                  setDestinationPartyInput('');
                  if (catalogue.length > 0 && (!newItems[0]?.catalog_id || !catalogue.some((c) => c.id === newItems[0]?.catalog_id))) {
                    setNewItems([{ catalog_id: catalogue[0].id, requested_quantity: 1, item_purpose: 'Subcontract Machining', remarks: '' }]);
                  }
                  setShowCreateModal(true);
                }}
              >
                <Plus className="w-4 h-4" />
                <span>New Outward DC</span>
              </Button>
            )}
          </div>
        }
      />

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

      <DataTable
        data={filteredDcs}
        columns={columns}
        rowKey={(dc) => dc.id}
        loading={loading}
        searchableKeys={(dc) => [dc.dc_number || '', dc.vendor_name || '', dc.client_name || '', dc.purpose || '', dc.from_location_name || '', dc.status || '']}
        searchPlaceholder="Search DC number, destination party, purpose..."
        exportFilename="outward_delivery_challans"
        emptyTitle="No outward delivery challans found"
        emptyDescription="Create a new outward DC to allocate verified physical units and generate printable challans."
        renderMobileCard={(dc) => {
          const requested = dc.total_requested || 0;
          const allocated = dc.total_allocated || 0;
          const pct = requested > 0 ? Math.min(100, Math.round((allocated / requested) * 100)) : 0;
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
                    <div className={`h-full rounded-full ${pct >= 100 ? 'bg-[#2563EB]' : 'bg-amber-500'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <span className="font-mono text-[11px] font-semibold tabular-nums">
                    {allocated}/{requested}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#64748B] dark:text-slate-400 shrink-0">
                  {String(dc.dispatch_date || '').slice(0, 10)}
                </span>
              </div>

              <div className="pt-1">
                <Button variant="secondary" size="sm" onClick={() => handleOpenDCDetail(dc.id)} className="w-full">
                  <Eye className="w-3.5 h-3.5" />
                  <span>{canWrite ? 'Process / Allocate' : 'View Challan'}</span>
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
              value={partyFilter}
              onChange={(e) => setPartyFilter(e.target.value)}
              aria-label="Filter by vendor or client"
              className="input py-1 text-xs md:h-8 w-full lg:w-40"
            >
              <option value="">All Vendors / Clients</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter by dispatch date"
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
              <option value="Dispatched">Dispatched</option>
              <option value="Delivered">Delivered</option>
            </select>
          </div>
        }
      />

      {loadingDetail && (
        <div className="card p-6 text-center text-xs text-[#64748B] dark:text-slate-400">
          Loading outward challan detail...
        </div>
      )}

      {selectedDC && !loadingDetail && (
        <div className="card p-3.5 sm:p-5 space-y-5 sm:space-y-6 border-l-4 border-l-navy-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E2E8F0] dark:border-[#24344D] gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-bold text-[#172033] dark:text-white font-mono break-all">{selectedDC.dc_number}</h3>
                <StatusBadge status={selectedDC.status} />
                <span className="font-mono text-xs text-[#64748B] dark:text-slate-300 bg-slate-100 dark:bg-[#17243A] px-2 py-0.5 rounded">
                  From {selectedDC.from_location_name}
                </span>
                {selectedDC.expected_return_date && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-[#D97706] dark:text-amber-400 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                    <Calendar className="w-3 h-3" />
                    Return by {String(selectedDC.expected_return_date).slice(0, 10)}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B] dark:text-slate-300 mt-1">
                Destination: <strong className="text-[#172033] dark:text-white">{selectedDC.vendor_name}</strong>
                {selectedDC.client_name && <> · Client: <strong className="text-[#172033] dark:text-white">{selectedDC.client_name}</strong></>}
                {selectedDC.purpose && <> · {selectedDC.purpose}</>}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => handlePreviewPDF(selectedDC.id)} loading={loadingPdfPreview}>
                <Eye className="w-3.5 h-3.5" />
                <span>Preview PDF</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={() => handleDownloadPDF(selectedDC.id)}>
                <Download className="w-3.5 h-3.5" />
                <span>Challan PDF</span>
              </Button>
              <button
                type="button"
                onClick={() => setSelectedDC(null)}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 rounded-lg border border-slate-200 dark:border-[#24344D] text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#17243A]"
                title="Close DC detail"
                aria-label="Close DC detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-[#172033] dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <Boxes className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
              <span>Line Items &amp; Physical Unit Allocation</span>
            </h4>

            <div className="md:hidden space-y-2.5">
              {selectedDC.items?.map((itm: any) => (
                <div key={itm.id} className="p-3 rounded-lg border border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] space-y-2.5 text-xs">
                  <div>
                    <span className="font-mono font-bold text-[#172033] dark:text-white block">{itm.part_number}</span>
                    <span className="font-semibold text-[#172033] dark:text-slate-200 block">{itm.part_name}</span>
                    <span className="text-[11px] text-[#64748B] dark:text-slate-400">
                      {itm.material || '—'} · {itm.item_purpose || 'Standard'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-center p-2 rounded bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D]">
                    <div>
                      <span className="text-[10px] text-[#64748B] uppercase block">Requested</span>
                      <span className="font-mono font-bold">{itm.requested_quantity}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#64748B] uppercase block">Allocated</span>
                      <span className="font-mono font-bold text-[#2563EB] dark:text-blue-400">{itm.allocated_quantity}</span>
                    </div>
                  </div>
                  {canWrite && (
                    <Button size="sm" variant="primary" className="w-full" onClick={() => handleOpenAllocModal(itm)}>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Select &amp; Dispatch Unit</span>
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
                    <th className="text-center">Requested</th>
                    <th className="text-center">Allocated</th>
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
                      <td className="text-center font-mono font-semibold text-[#172033] dark:text-slate-100">{itm.requested_quantity}</td>
                      <td className="text-center font-mono font-semibold text-[#17243A] dark:text-slate-100">{itm.allocated_quantity}</td>
                      {canWrite && (
                        <td className="text-right">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => handleOpenAllocModal(itm)}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Select & Dispatch Unit</span>
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Allocated Units List */}
          <div className="space-y-3 pt-4 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <h4 className="text-xs font-semibold text-[#172033] dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
              <span>Units Dispatched on This Challan (Strict Source Receipt Traceability)</span>
            </h4>

            {(!selectedDC.items || selectedDC.items.every((i: any) => !i.allocations || i.allocations.length === 0)) ? (
              <div className="p-6 text-center text-xs text-[#64748B] dark:text-slate-400 bg-[#F8FAFC] dark:bg-[#17243A] rounded-lg border border-dashed border-slate-300">
                No units allocated yet. Click "Select & Dispatch Unit" to pick or scan eligible units at {dispatchFacility}.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {selectedDC.items.flatMap((itm: any) =>
                  (itm.allocations || []).map((alc: any) => {
                    const uid = alc.uid || alc.part_unit_id;
                    return (
                      <div
                        key={alc.allocation_id}
                        className="p-3.5 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            to={`/parts/${encodeURIComponent(uid)}`}
                            className="font-mono font-bold text-[#172033] dark:text-white hover:underline text-sm"
                          >
                            {uid}
                          </Link>
                          <StatusBadge status={alc.status} />
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] text-[#64748B] dark:text-slate-300 font-mono">
                          <div>Serial: <strong className="text-[#172033] dark:text-white">{alc.serial_number}</strong></div>
                          <div>Lot: <strong className="text-[#172033] dark:text-white">{alc.lot_number}</strong></div>
                        </div>

                        <div className="text-[11px] text-[#64748B] dark:text-slate-300">
                          <span className="text-[#16A34A] dark:text-emerald-400 font-semibold block mb-0.5">Verified Source Receipt:</span>
                          <span className="font-mono text-[10px] bg-white dark:bg-[#111C2E] px-1.5 py-0.5 rounded border border-[#E2E8F0] dark:border-[#24344D] text-[#172033] dark:text-slate-200 inline-block truncate max-w-full">
                            {alc.source_receipt_id || alc.inward_unit_receipt_id || 'Verified'}
                          </span>
                        </div>

                        <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-between text-[11px] text-[#64748B] dark:text-slate-400">
                          <span>By: {alc.allocated_by}</span>
                          <Link
                            to={`/parts/${encodeURIComponent(uid)}`}
                            className="text-[#2563EB] dark:text-blue-400 hover:underline font-medium inline-flex items-center gap-0.5"
                          >
                            <span>Passport</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Challan Documents & Photos */}
          <div className="space-y-3 pt-4 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[#172033] dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <Paperclip className="w-4 h-4 text-[#64748B] dark:text-slate-300" />
                <span>Dispatch Challan & Transit Documents ({dcAttachments.length})</span>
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
                    <option value="photo">Dispatch Photo</option>
                    <option value="eway_bill">E-Way Bill</option>
                    <option value="packing_list">Packing List</option>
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
                No documents attached to this outward DC yet.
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

      {/* Create Outward DC Modal */}
      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create Outward Delivery Challan"
        subtitle="Prepare structured multi-item dispatch challan with optional return tracking"
        size="lg"
      >
        {createError && (
          <div className="p-3 mb-4 rounded-lg bg-red-50 border border-red-200 text-[#DC2626] dark:text-red-400 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{createError}</span>
          </div>
        )}

        <form onSubmit={handleCreateDC} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">
                DC Number (Auto if blank)
              </label>
              <input
                type="text"
                value={newDcNumber}
                onChange={(e) => setNewDcNumber(e.target.value)}
                placeholder="e.g. OUT/26-27/0012"
                className="input font-mono"
              />
            </div>

            <div>
              <PartyCombobox
                id="outward-destination-party"
                label="Destination Party"
                value={destinationPartyInput}
                selectedId={newVendorId}
                parties={parties}
                placeholder="Search existing or type new destination party..."
                newActionPrefix="Use new party"
                onChange={(text, matchedId) => {
                  setDestinationPartyInput(text);
                  setNewVendorId(matchedId);
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">
                Client Reference (Optional)
              </label>
              <select
                value={newClientId}
                onChange={(e) => setNewClientId(e.target.value)}
                className="input"
              >
                <option value="">None</option>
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
                placeholder="e.g. Surface Treatment & Anodizing"
                className="input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">
                Expected Return Date
              </label>
              <input
                type="date"
                value={newExpectedReturnDate}
                onChange={(e) => setNewExpectedReturnDate(e.target.value)}
                className="input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Vehicle No</label>
              <input
                type="text"
                value={newVehicle}
                onChange={(e) => setNewVehicle(e.target.value)}
                placeholder="e.g. MH-14-BT-1122"
                className="input font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Transporter</label>
              <input
                type="text"
                value={newTransporter}
                onChange={(e) => setNewTransporter(e.target.value)}
                placeholder="e.g. TCI Freight"
                className="input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Driver Name &amp; Phone</label>
              <input
                type="text"
                value={newDriver}
                onChange={(e) => setNewDriver(e.target.value)}
                placeholder="e.g. Sunil Kadam"
                className="input"
              />
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#172033] dark:text-slate-200 uppercase">Line Items (Parts Requested)</label>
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
                      value={itm.requested_quantity}
                      onChange={(e) => {
                        const updated = [...newItems];
                        updated[idx].requested_quantity = parseInt(e.target.value) || 1;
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
              Create Outward DC
            </Button>
          </div>
        </form>
      </Modal>

      {/* Allocate Physical Unit Modal */}
      <Modal
        open={showAllocModal && Boolean(selectedItemForAlloc)}
        onClose={() => setShowAllocModal(false)}
        title="Select or Scan Physical Unit for Dispatch"
        subtitle={
          selectedItemForAlloc
            ? `${selectedItemForAlloc.part_number} — ${selectedItemForAlloc.part_name} at ${dispatchFacility}`
            : ''
        }
        size="lg"
      >
        <div className="p-3 mb-4 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] text-[#172033] dark:text-slate-200 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-[#172033] dark:text-white">
            <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
            <span>Strict Source-Receipt Traceability Enforced</span>
          </div>
          <p className="text-[11px] text-[#64748B] dark:text-slate-300">
            Every dispatched unit binds directly to its active inward receipt. Duplicate allocation of an already-dispatched receipt is blocked automatically.
          </p>
        </div>

        {/* Scan QR / Enter UID to Dispatch directly */}
        <form onSubmit={handleScanAndDispatch} className="mb-4 flex flex-col min-[420px]:flex-row gap-2">
          <div className="relative flex-1">
            <QrCode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={qrScanInput}
              onChange={(e) => setQrScanInput(e.target.value)}
              placeholder="Scan unit QR code or type UID / Serial to dispatch directly..."
              className="input pl-9 font-mono text-xs"
            />
          </div>
          <Button type="submit" variant="primary" disabled={allocSubmitting || !qrScanInput.trim()} className="w-full min-[420px]:w-auto">
            <Send className="w-3.5 h-3.5" />
            <span>Scan &amp; Dispatch</span>
          </Button>
        </form>

        {allocError && (
          <div className="p-3 mb-4 rounded-lg bg-red-50 border border-red-200 text-[#DC2626] dark:text-red-400 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{allocError}</span>
          </div>
        )}

        {allocSuccess && (
          <div className="p-3 mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-[#16A34A] dark:text-emerald-400 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{allocSuccess}</span>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-[#64748B] dark:text-slate-300">
            <span>
              Eligible Units at <strong className="font-mono text-[#172033] dark:text-white">{dispatchFacility}</strong>:{' '}
              <strong className="text-[#172033] dark:text-white">{eligibleUnits.length}</strong>
            </span>
            {loadingEligible && <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#2563EB] dark:text-blue-400" />}
          </div>

          {eligibleUnits.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B] dark:text-slate-400 bg-[#F8FAFC] dark:bg-[#17243A] rounded-lg border border-dashed border-slate-300">
              {loadingEligible
                ? 'Checking physical inventory at this facility...'
                : `No available units in stock for ${selectedItemForAlloc?.part_number} at ${dispatchFacility}. Receive units via an Inward DC first.`}
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {eligibleUnits.map((u: any) => (
                <div
                  key={u.uid}
                  className="p-3 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] hover:border-navy-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-[#172033] dark:text-white text-sm">{u.uid}</span>
                      <StatusBadge status={u.current_status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B] dark:text-slate-300 font-mono">
                      <span>Serial: <strong className="text-[#172033] dark:text-white">{u.serial_number}</strong></span>
                      <span>Lot: <strong className="text-[#172033] dark:text-white">{u.lot_number}</strong></span>
                    </div>
                    <div className="text-[10px] text-[#64748B] dark:text-slate-400 font-mono truncate">
                      Source Receipt: <strong className="text-[#172033] dark:text-slate-200">{u.inward_unit_receipt_id}</strong>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant="primary"
                    disabled={allocSubmitting}
                    onClick={() => setPendingDispatchUnit(u)}
                    className="w-full sm:w-auto shrink-0"
                  >
                    <Send className="w-3 h-3" />
                    <span>Dispatch</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end pt-4 mt-4 border-t border-[#E2E8F0] dark:border-[#24344D]">
          <Button variant="secondary" type="button" onClick={() => setShowAllocModal(false)}>
            Done
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDispatchUnit)}
        onClose={() => setPendingDispatchUnit(null)}
        onConfirm={async () => {
          if (!pendingDispatchUnit) return;
          const unitToSend = pendingDispatchUnit;
          setPendingDispatchUnit(null);
          await handleAllocateUnit(unitToSend);
        }}
        title="Confirm Outward Unit Dispatch"
        description={
          pendingDispatchUnit
            ? `Allocate and dispatch physical UID ${pendingDispatchUnit.uid} (Serial: ${pendingDispatchUnit.serial_number}, Lot: ${pendingDispatchUnit.lot_number}) on Challan ${selectedDC?.dc_number}? This action is permanently recorded in the movement ledger.`
            : ''
        }
        confirmLabel="Confirm Dispatch"
        loading={allocSubmitting}
      />

      {/* Delivery Challan PDF Preview Modal */}
      <Modal
        open={Boolean(pdfPreviewUrl)}
        onClose={() => {
          if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
          setPdfPreviewUrl(null);
        }}
        title={`Delivery Challan Preview — ${selectedDC?.dc_number || ''}`}
        size="xl"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
                setPdfPreviewUrl(null);
              }}
            >
              Close
            </Button>
            {selectedDC && (
              <Button variant="primary" onClick={() => handleDownloadPDF(selectedDC.id)} leftIcon={<Download className="w-3.5 h-3.5" />}>
                Open / Print PDF
              </Button>
            )}
          </>
        }
      >
        {pdfPreviewUrl && (
          <div className="space-y-2">
            <iframe
              src={pdfPreviewUrl}
              title="Delivery Challan PDF Preview"
              className="w-full h-[52vh] sm:h-[65vh] border border-[#E2E8F0] dark:border-[#24344D] rounded bg-slate-100 dark:bg-[#0B1220]"
            />
            <p className="sm:hidden text-[11px] text-[#64748B] dark:text-slate-400 text-center">
              On mobile browsers, tap &ldquo;Open / Print PDF&rdquo; below to view multi-page challans cleanly.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
};
