import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest, trackerApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { MovementTimeline } from '../../components/parts/MovementTimeline';
import {
  MapPin,
  Clock,
  ShieldCheck,
  QrCode,
  Truck,
  ArrowLeft,
  AlertOctagon,
  Package,
  Printer,
  ArrowDownLeft,
  CheckCircle2,
  Image as ImageIcon,
  FileText,
  Sliders,
  AlertTriangle,
  History,
  User as UserIcon,
  X,
  Upload,
  Eye,
  ExternalLink
} from 'lucide-react';
import { Button, Modal, Spinner, StatusBadge } from '../../components/ui';

export const PartInfoPage: React.FC = () => {
  const { partId, uid } = useParams<{ partId?: string; uid?: string }>();
  const targetUid = uid || partId;
  const { user, selectedLocation } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isReadOnly = !user || user.role === 'viewer' || searchParams.get('mode') === 'view';

  const [partData, setPartData] = useState<any>(null);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'timeline' | 'quality' | 'attachments' | 'labels'>('overview');

  // Dropdown reference data
  const [parties, setParties] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [outwardDcs, setOutwardDcs] = useState<any[]>([]);
  const [inwardDcs, setInwardDcs] = useState<any[]>([]);

  // History filter & sort controls
  const [historyTypeFilter, setHistoryTypeFilter] = useState<string>('');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historySort, setHistorySort] = useState<'desc' | 'asc'>('desc');

  // Modals
  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showLifecycleModal, setShowLifecycleModal] = useState(false);
  const [showReprintModal, setShowReprintModal] = useState(false);
  const [reprintReason, setReprintReason] = useState('Damaged or illegible floor tag');
  const [attachDocType, setAttachDocType] = useState<'photo' | 'certificate' | 'drawing' | 'challan'>('photo');

  // Outward Dispatch Form
  const [dispOutwardDcId, setDispOutwardDcId] = useState('');
  const [dispVendorId, setDispVendorId] = useState('');
  const [dispDestLocId, setDispDestLocId] = useState('');
  const [dispDate, setDispDate] = useState(new Date().toISOString().slice(0, 10));
  const [dispPurpose, setDispPurpose] = useState('Subcontract Processing / Outward Dispatch');
  const [dispQty, setDispQty] = useState(1);
  const [dispVehicle, setDispVehicle] = useState('');
  const [dispRemarks, setDispRemarks] = useState('');
  const [dispPhoto, setDispPhoto] = useState<File | null>(null);
  const [dispSubmitting, setDispSubmitting] = useState(false);
  const [dispError, setDispError] = useState<string | null>(null);

  // Return / Inward Receipt Form
  const [retAllocId, setRetAllocId] = useState('');
  const [retInwardDcId, setRetInwardDcId] = useState('');
  const [retDcNumber, setRetDcNumber] = useState('');
  const [retDate, setRetDate] = useState(new Date().toISOString().slice(0, 10));
  const [retQty, setRetQty] = useState(1);
  const [retCondition, setRetCondition] = useState<'OK' | 'Damaged' | 'Short'>('OK');
  const [retStatus, setRetStatus] = useState('Available');
  const [retFacilityId, setRetFacilityId] = useState(selectedLocation || 'PLANT-1');
  const [retStorageLoc, setRetStorageLoc] = useState('');
  const [retRemarks, setRetRemarks] = useState('');
  const [retIsException, setRetIsException] = useState(false);
  const [retExceptionReason, setRetExceptionReason] = useState('');
  const [retPhoto, setRetPhoto] = useState<File | null>(null);
  const [retSubmitting, setRetSubmitting] = useState(false);
  const [retError, setRetError] = useState<string | null>(null);

  // Lifecycle (Inspect / Transfer / Status / Adjustment) Form
  const [lcTab, setLcTab] = useState<'inspect' | 'transfer' | 'status_change' | 'adjustment'>('inspect');
  const [lcInspResult, setLcInspResult] = useState<'Passed' | 'Rework' | 'Rejected'>('Passed');
  const [lcNewStatus, setLcNewStatus] = useState('Available');
  const [lcLocationId, setLcLocationId] = useState('');
  const [lcStorageLoc, setLcStorageLoc] = useState('');
  const [lcCustodian, setLcCustodian] = useState('');
  const [lcQty, setLcQty] = useState(1);
  const [lcReason, setLcReason] = useState('');
  const [lcNotes, setLcNotes] = useState('');
  const [lcSubmitting, setLcSubmitting] = useState(false);
  const [lcError, setLcError] = useState<string | null>(null);

  const fetchDossier = async () => {
    if (!targetUid) return;
    try {
      setLoading(true);
      setError(null);
      let data: any;
      try {
        const unitData = await trackerApi.getPartUnitDossier(targetUid, {
          movement_type: historyTypeFilter || undefined,
          search: historySearch.trim() || undefined,
          sort: historySort,
        });
        if (unitData && unitData.uid) {
          data = {
            ...unitData,
            id: unitData.uid,
            is_part_unit: true,
            part_number: unitData.catalog?.part_number || unitData.part_number,
            name: unitData.catalog?.name || unitData.part_name,
            revision: unitData.catalog?.revision || 'A',
            material: unitData.catalog?.material || '',
            current_location: unitData.current_location_id,
            status: unitData.current_status,
            lot: unitData.lot_number,
            serial: unitData.serial_number,
          };
          trackerApi.getQrPreviewUrl(unitData.uid).then(setQrPreviewUrl).catch(() => {});
        }
      } catch {
        const legacy = await apiRequest(`/parts/${encodeURIComponent(targetUid)}`);
        data = {
          ...legacy,
          uid: legacy.id,
          is_part_unit: false,
          part_number: legacy.part_number,
          name: legacy.name,
          material: legacy.material,
          revision: legacy.revision || 'A',
          serial_number: legacy.serial,
          lot_number: legacy.lot,
          movement_history: legacy.history || [],
          attachments: legacy.attachments || [],
          outstanding_dispatches: [],
          label_history: [],
        };
      }

      setPartData(data);
      setLcLocationId(data.current_location_id || data.current_location || 'PLANT-1');
      setLcStorageLoc(data.storage_location || '');
      setLcCustodian(data.custodian_name || '');
      setLcQty(data.quantity || 1);
      setLcNewStatus(data.status || 'Available');
      setRetFacilityId(selectedLocation || data.current_location_id || 'PLANT-1');
      setRetStorageLoc(data.storage_location || '');
      if (data.outstanding_dispatches?.length > 0 && !retAllocId) {
        setRetAllocId(data.outstanding_dispatches[0].allocation_id);
        setRetQty(data.outstanding_dispatches[0].outstanding_quantity || 1);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load part passport record');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDossier();
  }, [targetUid, historyTypeFilter, historySort]);

  useEffect(() => {
    Promise.all([
      trackerApi.getBusinessParties().catch(() => []),
      trackerApi.getLocations().catch(() => []),
      trackerApi.getOutwardDCs().catch(() => []),
      trackerApi.getInwardDCs().catch(() => []),
    ]).then(([prs, locs, oDcs, iDcs]) => {
      setParties(prs || []);
      setLocations(locs || []);
      setOutwardDcs(oDcs || []);
      setInwardDcs(iDcs || []);
      const destParties = (prs || []).filter((p: any) => p.type === 'vendor' || p.type === 'both');
      const defaultParty = destParties[0] || (prs || [])[0];
      if (defaultParty) setDispVendorId(defaultParty.id);
    });
  }, []);

  const handlePrintOrReprint = async () => {
    if (!partData) return;
    const hasPrintedBefore = (partData.label_history?.length || 0) > 0;
    if (hasPrintedBefore) {
      setShowReprintModal(true);
    } else {
      await executePrintLabel('Initial QR tag print');
    }
  };

  const executePrintLabel = async (reason?: string) => {
    try {
      await trackerApi.openLabelPdf(partData.uid, { code_type: 'QR', reason });
      setShowReprintModal(false);
      toast.success('Industrial QR Label Generated', '50×30mm thermal label compiled and recorded in print audit log.');
      fetchDossier();
    } catch (e: any) {
      toast.error('Print Label Failed', e.message);
    }
  };

  const handleUploadDirectAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !partData) return;
    try {
      await trackerApi.uploadAttachment(file, 'part_unit', partData.uid, attachDocType);
      toast.success('Document Attached', `"${file.name}" saved to Digital Part Passport.`);
      fetchDossier();
    } catch (err: any) {
      toast.error('Attachment Upload Failed', err.message);
    }
  };

  const handleDispatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDispSubmitting(true);
    setDispError(null);
    try {
      const res = await trackerApi.dispatchPartUnit(partData.uid, {
        outward_dc_id: dispOutwardDcId || undefined,
        create_new_dc: !dispOutwardDcId,
        destination_party_id: dispVendorId || undefined,
        dispatch_date: dispDate ? new Date(dispDate).toISOString() : undefined,
        purpose: dispPurpose.trim() || undefined,
        quantity: dispQty,
        vehicle_number: dispVehicle.trim() || undefined,
        remarks: dispRemarks.trim() || undefined,
      });
      if (dispPhoto) {
        await trackerApi.uploadAttachment(dispPhoto, 'part_unit', partData.uid, 'photo');
      }
      setShowDispatchModal(false);
      setDispPhoto(null);
      setDispRemarks('');
      toast.success('Outward Dispatch Recorded', res.message || `Part ${partData.uid} dispatched.`);
      fetchDossier();
    } catch (err: any) {
      setDispError(err.message || 'Dispatch failed');
    } finally {
      setDispSubmitting(false);
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRetSubmitting(true);
    setRetError(null);
    try {
      const res = await trackerApi.returnPartUnit(partData.uid, {
        outward_allocation_id: retAllocId || undefined,
        inward_dc_id: retInwardDcId || undefined,
        return_dc_number: !retInwardDcId && retDcNumber.trim() ? retDcNumber.trim() : undefined,
        received_date: retDate ? new Date(retDate).toISOString() : undefined,
        quantity_received: retQty,
        condition: retCondition,
        resulting_status: retStatus,
        receiving_location_id: retFacilityId,
        storage_location: retStorageLoc.trim() || undefined,
        remarks: retRemarks.trim() || undefined,
        is_exception: retIsException,
        exception_reason: retIsException ? retExceptionReason.trim() : undefined,
      });
      if (retPhoto) {
        await trackerApi.uploadAttachment(retPhoto, 'part_unit', partData.uid, 'photo');
      }
      setShowReturnModal(false);
      setRetPhoto(null);
      setRetRemarks('');
      setRetIsException(false);
      setRetExceptionReason('');
      toast.success('Return Receipt Recorded', res.message || `Return recorded for ${partData.uid}.`);
      fetchDossier();
    } catch (err: any) {
      setRetError(err.message || 'Return receipt failed');
    } finally {
      setRetSubmitting(false);
    }
  };

  const handleLifecycleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLcSubmitting(true);
    setLcError(null);
    try {
      await trackerApi.updatePartUnitLifecycle(partData.uid, {
        action: lcTab,
        inspection_result: lcTab === 'inspect' ? lcInspResult : undefined,
        new_status: lcTab === 'status_change' || lcTab === 'adjustment' ? lcNewStatus : undefined,
        location_id: lcTab === 'transfer' ? lcLocationId : undefined,
        storage_location: lcTab === 'transfer' || lcTab === 'status_change' ? lcStorageLoc : undefined,
        custodian_name: lcTab === 'transfer' || lcTab === 'status_change' ? lcCustodian : undefined,
        quantity: lcTab === 'adjustment' ? lcQty : undefined,
        reason: lcReason.trim() || undefined,
        notes: lcNotes.trim() || undefined,
      });
      setShowLifecycleModal(false);
      toast.success('Lifecycle Updated', `Updated ${partData.uid} (${lcTab}).`);
      fetchDossier();
    } catch (err: any) {
      setLcError(err.message || 'Lifecycle update failed');
    } finally {
      setLcSubmitting(false);
    }
  };

  if (loading && !partData) {
    return (
      <div className="card p-16 text-center">
        <Spinner size="lg" className="mx-auto mb-3" />
        <p className="text-xs text-[#64748B] dark:text-slate-400 font-medium">Loading Digital Part Passport & audit trail...</p>
      </div>
    );
  }

  if (error || !partData) {
    return (
      <div className="card p-12 text-center max-w-lg mx-auto my-8">
        <div className="w-12 h-12 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-[#DC2626] dark:text-red-400 mx-auto mb-3">
          <AlertOctagon className="w-6 h-6" />
        </div>
        <h2 className="text-base font-bold text-[#172033] dark:text-white mb-1">Part Identity Not Found</h2>
        <p className="text-xs text-[#64748B] dark:text-slate-400 mb-5">
          {error || `No registered mechanical unit found for UID: ${targetUid}`}
        </p>
        <Button variant="primary" size="md" onClick={() => navigate(isReadOnly ? '/viewer/parts' : '/scan')}>
          Return
        </Button>
      </div>
    );
  }

  const p = partData;
  const selectedOutAlloc = (p.outstanding_dispatches || []).find((a: any) => a.allocation_id === retAllocId);
  const outstandingMax = selectedOutAlloc ? selectedOutAlloc.outstanding_quantity : 0;
  const exceedsOutstanding = retAllocId ? retQty > outstandingMax : retQty > 0;

  const canDispatch =
    !isReadOnly &&
    p.is_part_unit &&
    !['Lost', 'Retired', 'Quarantined', 'Rejected'].includes(p.status) &&
    ((p.available_quantity ?? 1) > 0 || !['Dispatched', 'In Transit'].includes(p.status));

  const backTarget =
    user?.role === 'viewer' ? '/viewer/parts' : user?.role === 'admin' ? '/admin/parts' : '/scan';

  return (
    <div className="space-y-5">
      {/* Top Passport Navigation & Read-Only Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          onClick={() => navigate(backTarget)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] dark:text-slate-300 hover:text-[#0F172A]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Registry</span>
        </button>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A] dark:text-emerald-400" />
            <span>{isReadOnly ? 'Read-Only Part Dossier' : 'QR Verified Digital Part Passport'}</span>
          </span>
          {!isReadOnly && (
            <Button variant="secondary" size="sm" onClick={() => navigate('/scan')} leftIcon={<QrCode className="w-3.5 h-3.5" />}>
              Scan Next
            </Button>
          )}
        </div>
      </div>

      {/* Passport Hero Header Card */}
      <section className="card overflow-hidden">
        <div className="bg-[#0F172A] text-white px-4 sm:px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold bg-white/10 border border-white/20 px-2.5 py-0.5 rounded text-sky-300 break-all">
                {p.uid}
              </span>
              <span className="text-[11px] font-mono text-slate-300">
                {p.part_number} (Rev {p.revision})
              </span>
              <span className="text-[11px] font-mono text-emerald-300 bg-emerald-500/15 border border-emerald-400/20 px-2 py-0.5 rounded">
                {p.qr_version || 'PT2'} Cryptographic Token
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight break-words">{p.name}</h1>
            {p.description && <p className="text-xs text-slate-300 max-w-2xl">{p.description}</p>}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
            <div className="md:text-right">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block mb-1">Lifecycle State</span>
              <StatusBadge status={p.status} />
            </div>

            <div className="bg-white p-1.5 rounded-md border border-slate-300 shadow-sm shrink-0">
              {qrPreviewUrl ? (
                <img src={qrPreviewUrl} alt={`QR ${p.uid}`} className="w-16 h-16 object-contain" />
              ) : (
                <QrCode className="w-16 h-16 text-[#172033]" aria-hidden="true" />
              )}
            </div>
          </div>
        </div>

        {/* Distinct Available vs Dispatched Status Strip */}
        {(() => {
          const isDisp = ['Dispatched', 'In Transit', 'Allocated'].includes(p.status);
          const isBad = ['Quarantined', 'Rejected', 'Damaged', 'Lost', 'Retired'].includes(p.status);
          const isAvail = ['Available', 'In Stock', 'Inspected', 'Received', 'Returned'].includes(p.status);
          const barCls = isBad
            ? 'bg-red-50 border-red-200 text-red-900 dark:bg-red-500/15 dark:border-red-400/30 dark:text-red-200'
            : isDisp
            ? 'bg-indigo-50 border-indigo-200 text-indigo-950 dark:bg-indigo-500/15 dark:border-indigo-400/30 dark:text-indigo-200'
            : isAvail
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950 dark:bg-emerald-500/15 dark:border-emerald-400/30 dark:text-emerald-200'
            : 'bg-amber-50 border-amber-200 text-amber-950 dark:bg-amber-500/15 dark:border-amber-400/30 dark:text-amber-200';
          return (
            <div className={`px-5 py-2 border-b text-xs flex flex-wrap items-center justify-between gap-2 ${barCls}`}>
              <div className="flex items-center gap-2 font-semibold">
                {isDisp ? (
                  <>
                    <Truck className="w-4 h-4 text-indigo-700 dark:text-indigo-300 shrink-0" aria-hidden="true" />
                    <span>DISPATCHED / OUTBOUND CUSTODY</span>
                    <span className="font-normal text-indigo-800 dark:text-indigo-300">
                      — {p.outstanding_dispatched_quantity || p.quantity || 1} unit(s) currently external / allocated
                    </span>
                  </>
                ) : isBad ? (
                  <>
                    <AlertOctagon className="w-4 h-4 text-[#DC2626] dark:text-red-400 shrink-0" aria-hidden="true" />
                    <span>HOLD / NON-CONFORMING ASSET ({p.status.toUpperCase()})</span>
                    <span className="font-normal text-red-800 dark:text-red-300">— Blocked from outward allocation</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <span>IN FACILITY STOCK ({p.status.toUpperCase()})</span>
                    <span className="font-normal text-emerald-800 dark:text-emerald-300">
                      — {p.available_quantity ?? p.quantity ?? 1} unit(s) available at {p.location_name || p.current_location_id}
                    </span>
                  </>
                )}
              </div>
              {isReadOnly && (
                <span className="text-[11px] font-mono uppercase tracking-wider opacity-80">View-Only Passport</span>
              )}
            </div>
          );
        })()}

        {/* Operational Action Command Strip */}
        <div className="px-4 sm:px-5 py-3 bg-[#F8FAFC] dark:bg-[#17243A] border-b border-[#E2E8F0] dark:border-[#24344D] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#64748B] dark:text-slate-300">
            <span>
              <strong className="text-[#172033] dark:text-slate-100">Serial:</strong>{' '}
              <span className="font-mono">{p.serial_number || p.serial || 'N/A'}</span>
            </span>
            <span>
              <strong className="text-[#172033] dark:text-slate-100">Lot / Heat:</strong>{' '}
              <span className="font-mono">{p.lot_number || p.lot || 'N/A'}</span>
            </span>
            <span>
              <strong className="text-[#172033] dark:text-slate-100">Qty:</strong>{' '}
              <span className="font-mono font-bold text-[#172033] dark:text-white tabular-nums">
                {p.quantity || 1}
              </span>
              {p.outstanding_dispatches?.length > 0 && (
                <span className="text-[#D97706] dark:text-amber-400 font-semibold ml-1">
                  ({p.outstanding_dispatched_quantity} out)
                </span>
              )}
            </span>
            <span>
              <strong className="text-[#172033] dark:text-slate-100">Facility:</strong>{' '}
              <span className="font-mono font-semibold text-[#0F172A]">{p.location_name || p.current_location_id}</span>
            </span>
            <span>
              <strong className="text-[#172033] dark:text-slate-100">Custodian:</strong> {p.custodian_name || 'System Operator'}
            </span>
          </div>

          {!isReadOnly && (
            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
              {p.is_part_unit && (
                <>
                  <button
                    id="open-dispatch-modal-btn"
                    type="button"
                    disabled={!canDispatch}
                    onClick={() => {
                      setDispError(null);
                      setDispQty(p.available_quantity || 1);
                      if (!dispVendorId && parties.length > 0) {
                        const preferred = parties.find((bp: any) => bp.type === 'vendor' || bp.type === 'both') || parties[0];
                        if (preferred) setDispVendorId(preferred.id);
                      }
                      setShowDispatchModal(true);
                    }}
                    className="btn btn-sm btn-primary"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Outward Dispatch</span>
                  </button>

                  <button
                    id="open-return-modal-btn"
                    type="button"
                    onClick={() => {
                      setRetError(null);
                      if (p.outstanding_dispatches?.length > 0) {
                        setRetAllocId(p.outstanding_dispatches[0].allocation_id);
                        setRetQty(p.outstanding_dispatches[0].outstanding_quantity);
                      }
                      setShowReturnModal(true);
                    }}
                    className="btn btn-sm btn-success"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Return / Inward Receipt</span>
                  </button>

                  <button
                    id="open-lifecycle-modal-btn"
                    type="button"
                    onClick={() => {
                      setLcError(null);
                      setShowLifecycleModal(true);
                    }}
                    className="btn btn-sm btn-secondary"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>Inspect / Move / Adjust</span>
                  </button>
                </>
              )}

              <Button variant="secondary" size="sm" onClick={handlePrintOrReprint} leftIcon={<Printer className="w-3.5 h-3.5" />}>
                {(p.label_history?.length || 0) > 0 ? 'Reprint Label' : 'Print Label'}
              </Button>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="px-3 sm:px-5 flex items-center gap-1 overflow-x-auto bg-white dark:bg-[#111C2E]">
          {[
            { id: 'overview', label: 'Overview & Custody', icon: Package },
            { id: 'timeline', label: `Movement Timeline (${(p.movement_history || []).length})`, icon: Clock },
            { id: 'quality', label: `Quality & Receipts (${(p.inward_receipts || []).length})`, icon: ShieldCheck },
            { id: 'attachments', label: `Attachments (${(p.attachments || []).length})`, icon: FileText },
            { id: 'labels', label: `Label Audit (${(p.label_history || []).length})`, icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-3.5 py-2.5 min-h-[44px] sm:min-h-0 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'border-[#2563EB] text-[#172033] dark:text-white'
                    : 'border-transparent text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* TAB 1: Overview & Custody */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Engineering Specs & Ownership */}
            <div className="card p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-slate-200 border-b border-slate-100 dark:border-[#1E2E47] pb-2">
                <Package className="w-4 h-4 text-[#0F172A]" />
                <span>Specifications & Ownership</span>
              </div>
              <dl className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <dt className="text-[11px] text-slate-400">Material Spec</dt>
                  <dd className="font-semibold text-[#172033] dark:text-slate-100">{p.material || 'Standard Alloy'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-400">Revision</dt>
                  <dd className="font-mono font-semibold text-[#172033] dark:text-slate-100">Rev {p.revision}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-400">Client / Owner</dt>
                  <dd className="font-semibold text-[#172033] dark:text-slate-100">{p.client_name || 'Internal Owned'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-400">Vendor / Supplier</dt>
                  <dd className="font-semibold text-[#172033] dark:text-slate-100">{p.supplier_name || 'In-House Production'}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[11px] text-slate-400">Operational Purpose</dt>
                  <dd className="font-medium text-[#172033] dark:text-slate-100">{p.purpose || 'Standard Inventory & Traceability'}</dd>
                </div>
              </dl>
            </div>

            {/* Facility, Storage Bin & Accountability */}
            <div className="card p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-slate-200 border-b border-slate-100 dark:border-[#1E2E47] pb-2">
                <MapPin className="w-4 h-4 text-[#0F172A]" />
                <span>Custody & Location Accountability</span>
              </div>
              <div className="space-y-2 text-xs">
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-between">
                  <span className="text-[#64748B] dark:text-slate-400">Current Facility</span>
                  <strong className="font-mono text-[#0F172A]">{p.location_name || p.current_location_id}</strong>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-between">
                  <span className="text-[#64748B] dark:text-slate-400">Storage Location / Bin</span>
                  <strong className="font-mono text-[#172033] dark:text-slate-100">{p.storage_location || 'Main Store'}</strong>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-between">
                  <span className="text-[#64748B] dark:text-slate-400">Current Custodian</span>
                  <strong className="text-[#172033] dark:text-slate-100 flex items-center gap-1">
                    <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                    {p.custodian_name || 'System Operator'}
                  </strong>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-between">
                  <span className="text-[#64748B] dark:text-slate-400">Registered By</span>
                  <strong className="text-[#172033] dark:text-slate-200">{p.registered_by || p.created_by || 'System'}</strong>
                </div>
              </div>
            </div>

            {/* Cryptographic QR Identity */}
            <div className="card p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-slate-200 border-b border-slate-100 dark:border-[#1E2E47] pb-2">
                <QrCode className="w-4 h-4 text-[#0F172A]" />
                <span>QR Identity Metadata</span>
              </div>
              <div className="space-y-2 text-xs">
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D]">
                  <span className="text-[11px] text-slate-400 block">Opaque QR Token</span>
                  <code className="font-mono text-xs font-bold text-[#0F172A]">{p.qr_token || p.uid}</code>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D]">
                  <span className="text-[11px] text-slate-400 block">Signed Payload Reference</span>
                  <code className="font-mono text-[11px] text-[#64748B] dark:text-slate-300 break-all">{p.qr_payload || p.uid}</code>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#64748B] dark:text-slate-400 pt-1">
                  <span>Generated: {p.qr_generated_at || p.created_at || 'N/A'}</span>
                  <span>Prints: <strong className="text-[#172033] dark:text-slate-100">{(p.label_history || []).length}</strong></span>
                </div>
              </div>
            </div>
          </div>

          {/* Outstanding Dispatches */}
          {(p.outstanding_dispatches || []).length > 0 && (
            <div className="card border-indigo-200 overflow-hidden">
              <div className="px-4 py-3 bg-indigo-50/70 border-b border-indigo-200 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-indigo-700" />
                  Outstanding Dispatches Awaiting Return ({p.outstanding_dispatches.length})
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-[#1E2E47]">
                {p.outstanding_dispatches.map((alc: any) => (
                  <div key={alc.allocation_id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#0F172A]">{alc.dc_number}</span>
                        <StatusBadge status={alc.status} />
                        <span className="text-[#64748B] dark:text-slate-400">→ {alc.vendor || 'Partner'}</span>
                      </div>
                      <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 mt-1">
                        Dispatched: {alc.quantity_dispatched} • Returned: {alc.quantity_returned} •{' '}
                        <strong className="text-[#D97706] dark:text-amber-400">Outstanding: {alc.outstanding_quantity}</strong>
                      </p>
                    </div>
                    {!isReadOnly && (
                      <Button
                        variant="success"
                        size="sm"
                        onClick={() => {
                          setRetAllocId(alc.allocation_id);
                          setRetQty(alc.outstanding_quantity);
                          setShowReturnModal(true);
                        }}
                      >
                        Receive Return
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Compact Timeline Preview */}
          <div className="card p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-slate-100">
                Recent Movement Timeline
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('timeline')}
                className="text-xs font-semibold text-[#1E3A5F] hover:underline"
              >
                Explore Full Timeline →
              </button>
            </div>
            <MovementTimeline events={(p.movement_history || []).slice(0, 5)} compact />
          </div>
        </div>
      )}

      {/* TAB 2: Full Chronological Movement Timeline */}
      {activeTab === 'timeline' && (
        <div className="card p-5">
          <MovementTimeline
            events={p.movement_history || []}
            typeFilter={historyTypeFilter}
            onTypeFilterChange={setHistoryTypeFilter}
            search={historySearch}
            onSearchChange={setHistorySearch}
            onSearchSubmit={fetchDossier}
            sortOrder={historySort}
            onToggleSort={() => setHistorySort((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
          />
        </div>
      )}

      {/* TAB 3: Quality Inspections & Inward/Outward Receipts */}
      {activeTab === 'quality' && (
        <div className="space-y-5">
          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#24344D] bg-slate-50/70">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-slate-100">
                Inward Receipts & Quality Inspections ({(p.inward_receipts || []).length})
              </h3>
            </div>
            {(p.inward_receipts || []).length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-400">No inward unit receipt records logged.</p>
            ) : (
              <>
                <div className="md:hidden divide-y divide-[#E2E8F0] dark:divide-[#24344D]">
                  {p.inward_receipts.map((rec: any) => (
                    <div key={rec.receipt_id} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-[#172033] dark:text-white block">{rec.receipt_id}</span>
                          <span className="font-mono text-[11px] text-[#64748B] dark:text-slate-400">
                            {rec.dc_number} · {rec.received_date}
                          </span>
                        </div>
                        <span className="font-mono font-bold bg-slate-100 dark:bg-[#17243A] px-2 py-0.5 rounded">
                          Qty {rec.quantity_received}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={rec.condition} dot={false} />
                        <StatusBadge status={rec.inspection_status} dot={false} />
                      </div>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-300">
                        {rec.inspector !== 'N/A' && <strong>{rec.inspector}: </strong>}
                        {rec.remarks || rec.inspection_notes || '—'}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="data-table">
                  <thead>
                    <tr>
                      <th>Receipt ID</th>
                      <th>Inward DC</th>
                      <th>Received Date</th>
                      <th>Qty</th>
                      <th>Condition</th>
                      <th>Inspection</th>
                      <th>Inspector / Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.inward_receipts.map((rec: any) => (
                      <tr key={rec.receipt_id}>
                        <td className="font-mono font-bold text-[#0F172A]">{rec.receipt_id}</td>
                        <td className="font-mono text-[#172033] dark:text-slate-200">{rec.dc_number}</td>
                        <td className="font-mono text-[#64748B] dark:text-slate-400">{rec.received_date}</td>
                        <td className="font-mono font-bold">{rec.quantity_received}</td>
                        <td><StatusBadge status={rec.condition} dot={false} /></td>
                        <td><StatusBadge status={rec.inspection_status} dot={false} /></td>
                        <td className="text-[11px] text-[#64748B] dark:text-slate-300">
                          {rec.inspector !== 'N/A' && <strong>{rec.inspector}: </strong>}
                          {rec.remarks || rec.inspection_notes || '—'}
                          {rec.is_exception && (
                            <span className="ml-1 text-[#DC2626] dark:text-red-400 font-semibold">[Exception: {rec.exception_reason}]</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#24344D] bg-slate-50/70 dark:bg-[#17243A]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-slate-100">
                Outward Allocations History ({(p.outward_allocations || []).length})
              </h3>
            </div>
            {(p.outward_allocations || []).length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-400">No outward dispatch allocations logged.</p>
            ) : (
              <>
                <div className="md:hidden divide-y divide-[#E2E8F0] dark:divide-[#24344D]">
                  {p.outward_allocations.map((alc: any) => (
                    <div key={alc.allocation_id} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-[#172033] dark:text-white block">{alc.allocation_id}</span>
                          <span className="font-mono text-[11px] text-[#64748B] dark:text-slate-400">{alc.dc_number}</span>
                        </div>
                        <StatusBadge status={alc.status} />
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-[#64748B] dark:text-slate-400 block">Destination</span>
                          <span className="font-medium">{alc.vendor || alc.destination_location || '—'}</span>
                        </div>
                        <div>
                          <span className="text-[#64748B] dark:text-slate-400 block">Disp / Returned</span>
                          <span className="font-mono font-semibold">{alc.quantity_dispatched} / {alc.quantity_returned}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="data-table">
                  <thead>
                    <tr>
                      <th>Allocation ID</th>
                      <th>Outward DC</th>
                      <th>Destination</th>
                      <th>Dispatched / Returned</th>
                      <th>Source Receipt</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.outward_allocations.map((alc: any) => (
                      <tr key={alc.allocation_id}>
                        <td className="font-mono font-bold text-[#0F172A]">{alc.allocation_id}</td>
                        <td className="font-mono">{alc.dc_number}</td>
                        <td>{alc.vendor || alc.destination_location || '—'}</td>
                        <td className="font-mono">{alc.quantity_dispatched} / {alc.quantity_returned}</td>
                        <td className="font-mono text-[#64748B] dark:text-slate-400">{alc.source_receipt_id}</td>
                        <td><StatusBadge status={alc.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Attachments & Documents Vault */}
      {activeTab === 'attachments' && (
        <div className="card p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-[#24344D] pb-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-slate-100">
                Photographs, Certificates, Drawings &amp; Challans
              </h3>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">Multi-file evidence attached to {p.uid}</p>
            </div>

            {!isReadOnly && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <select
                  value={attachDocType}
                  onChange={(e) => setAttachDocType(e.target.value as any)}
                  aria-label="Attachment category"
                  className="input py-1 md:h-8 text-xs w-full sm:w-40"
                >
                  <option value="photo">Photograph</option>
                  <option value="certificate">QC Certificate</option>
                  <option value="drawing">Eng. Drawing</option>
                  <option value="challan">Challan Copy</option>
                </select>
                <label className="btn btn-sm btn-primary cursor-pointer min-h-[44px] sm:min-h-0 justify-center">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload File / Photo</span>
                  <input type="file" accept="image/*,.pdf,.doc,.docx" onChange={handleUploadDirectAttachment} className="hidden" />
                </label>
              </div>
            )}
          </div>

          {(p.attachments || []).length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              <ImageIcon className="w-7 h-7 mx-auto mb-2 text-slate-300" />
              No photographs or documents attached yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {p.attachments.map((att: any) => {
                const isImage = /\.(png|jpe?g|webp|gif)$/i.test(att.file_name || att.url) || att.type === 'photo';
                return (
                  <div key={att.id} className="border border-[#E2E8F0] dark:border-[#24344D] rounded-lg overflow-hidden bg-[#F8FAFC] dark:bg-[#17243A] flex flex-col justify-between">
                    {isImage ? (
                      <a href={att.url} target="_blank" rel="noreferrer" className="block h-36 bg-slate-200 overflow-hidden">
                        <img src={att.url} alt={att.file_name || 'Attachment'} loading="lazy" className="w-full h-full object-cover" />
                      </a>
                    ) : (
                      <div className="h-24 bg-slate-100 dark:bg-[#17243A] flex items-center justify-center text-slate-400">
                        <FileText className="w-8 h-8" />
                      </div>
                    )}
                    <div className="p-3 bg-white dark:bg-[#111C2E] flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="badge badge-slate uppercase text-[9px] mb-1">{att.type}</span>
                        <div className="font-semibold text-[#172033] dark:text-slate-100 truncate">{att.file_name || att.id}</div>
                      </div>
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm btn-secondary shrink-0"
                        title="Open file"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Label Print & Reprint Audit History */}
      {activeTab === 'labels' && (
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#24344D] bg-slate-50/70 dark:bg-[#17243A] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-slate-100">
              Industrial QR Label Print &amp; Reprint Audit History
            </h3>
            {!isReadOnly && (
              <Button variant="primary" size="sm" onClick={handlePrintOrReprint} leftIcon={<Printer className="w-3.5 h-3.5" />}>
                {(p.label_history?.length || 0) > 0 ? 'Reprint Label' : 'Print Initial Label'}
              </Button>
            )}
          </div>
          {(p.label_history || []).length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-400">No physical thermal labels printed yet.</p>
          ) : (
            <>
              <div className="md:hidden divide-y divide-[#E2E8F0] dark:divide-[#24344D]">
                {p.label_history.map((lh: any) => (
                  <div key={lh.id} className="p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`badge ${lh.copy_type === 'Initial' ? 'badge-green' : 'badge-amber'}`}>
                        {lh.copy_type}
                      </span>
                      <span className="font-mono text-[11px] text-[#64748B] dark:text-slate-400">{lh.printed_at}</span>
                    </div>
                    <div className="font-mono font-semibold text-[#172033] dark:text-white">
                      {lh.code_type} ({lh.format}) · By {lh.printed_by}
                    </div>
                    {lh.reason && <p className="text-[11px] text-[#64748B] dark:text-slate-300">{lh.reason}</p>}
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="data-table">
                <thead>
                  <tr>
                    <th>Copy Type</th>
                    <th>Symbology & Format</th>
                    <th>Reason</th>
                    <th>Printed By</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {p.label_history.map((lh: any) => (
                    <tr key={lh.id}>
                      <td>
                        <span className={`badge ${lh.copy_type === 'Initial' ? 'badge-green' : 'badge-amber'}`}>
                          {lh.copy_type}
                        </span>
                      </td>
                      <td className="font-mono">{lh.code_type} ({lh.format})</td>
                      <td>{lh.reason || '—'}</td>
                      <td>{lh.printed_by}</td>
                      <td className="font-mono text-[#64748B] dark:text-slate-400">{lh.printed_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODAL 1: Outward / Dispatch Workflow */}
      <Modal
        open={showDispatchModal}
        onClose={() => setShowDispatchModal(false)}
        title={`Outward / Dispatch Transaction (${p.uid})`}
        subtitle={`Available at ${p.current_location_id}: ${p.available_quantity ?? p.quantity} unit(s)`}
        size="md"
      >
        <form onSubmit={handleDispatchSubmit} className="space-y-3.5">
          {dispError && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{dispError}</span>
            </div>
          )}

          <div>
            <label className="label">Outward Delivery Challan</label>
            <select value={dispOutwardDcId} onChange={(e) => setDispOutwardDcId(e.target.value)} className="input">
              <option value="">Create New Outward DC Automatically</option>
              {outwardDcs.map((dc) => (
                <option key={dc.id} value={dc.id}>
                  {dc.dc_number} → {dc.vendor_name}
                </option>
              ))}
            </select>
          </div>

          {!dispOutwardDcId && (
            <div>
              <label className="label">Destination Vendor / Client *</label>
              <select required value={dispVendorId} onChange={(e) => setDispVendorId(e.target.value)} className="input">
                <option value="">-- Select Destination Vendor / Client --</option>
                {parties.map((bp) => (
                  <option key={bp.id} value={bp.id}>
                    {bp.name} ({bp.type})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Dispatch Date</label>
              <input type="date" value={dispDate} onChange={(e) => setDispDate(e.target.value)} className="input font-mono" />
            </div>
            <div>
              <label className="label">Quantity *</label>
              <input
                type="number"
                min={1}
                max={p.available_quantity || p.quantity || 1}
                value={dispQty}
                onChange={(e) => setDispQty(Math.max(1, parseInt(e.target.value) || 1))}
                className="input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Purpose *</label>
              <input required value={dispPurpose} onChange={(e) => setDispPurpose(e.target.value)} className="input" />
            </div>
            <div>
              <label className="label">Vehicle Number</label>
              <input
                placeholder="e.g. MH-12-TR-4401"
                value={dispVehicle}
                onChange={(e) => setDispVehicle(e.target.value.toUpperCase())}
                className="input font-mono"
              />
            </div>
          </div>

          <div>
            <label className="label">Dispatch Photograph (Opt)</label>
            <input type="file" accept="image/*" onChange={(e) => setDispPhoto(e.target.files?.[0] || null)} className="text-xs text-[#64748B] dark:text-slate-300" />
          </div>

          <div>
            <label className="label">Remarks</label>
            <textarea
              rows={2}
              value={dispRemarks}
              onChange={(e) => setDispRemarks(e.target.value)}
              placeholder="Packaging, seal ID, carrier notes..."
              className="input resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-[#1E2E47]">
            <Button variant="secondary" type="button" onClick={() => setShowDispatchModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit" loading={dispSubmitting}>
              Confirm Outward Dispatch
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: Return / Inward Receipt Workflow */}
      <Modal
        open={showReturnModal}
        onClose={() => setShowReturnModal(false)}
        title={`Return / Inward Receipt (${p.uid})`}
        subtitle="Links return receipt to original outward transaction (supports partial & multi-returns)"
        size="md"
      >
        <form onSubmit={handleReturnSubmit} className="space-y-3.5">
          {retError && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{retError}</span>
            </div>
          )}

          <div>
            <label className="label">Original Outward Transaction *</label>
            <select
              value={retAllocId}
              onChange={(e) => {
                setRetAllocId(e.target.value);
                const found = (p.outstanding_dispatches || []).find((a: any) => a.allocation_id === e.target.value);
                if (found) setRetQty(found.outstanding_quantity);
              }}
              className="input"
            >
              <option value="">-- No Active Dispatch (Exception Required) --</option>
              {(p.outstanding_dispatches || []).map((alc: any) => (
                <option key={alc.allocation_id} value={alc.allocation_id}>
                  {alc.dc_number} → {alc.vendor || 'Partner'} (Outstanding: {alc.outstanding_quantity}/{alc.quantity_dispatched})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Return Inward DC Number</label>
              <input
                placeholder="Auto or e.g. IN/RET/2026/01"
                value={retDcNumber}
                onChange={(e) => setRetDcNumber(e.target.value)}
                className="input font-mono"
              />
            </div>
            <div>
              <label className="label">Received Date</label>
              <input type="date" value={retDate} onChange={(e) => setRetDate(e.target.value)} className="input font-mono" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">Qty Received *</label>
              <input
                type="number"
                min={1}
                required
                value={retQty}
                onChange={(e) => setRetQty(Math.max(1, parseInt(e.target.value) || 1))}
                className="input font-mono"
              />
            </div>
            <div>
              <label className="label">Condition</label>
              <select value={retCondition} onChange={(e) => setRetCondition(e.target.value as any)} className="input">
                <option value="OK">OK (Good)</option>
                <option value="Damaged">Damaged</option>
                <option value="Short">Short / Incomplete</option>
              </select>
            </div>
            <div>
              <label className="label">Next Status</label>
              <select value={retStatus} onChange={(e) => setRetStatus(e.target.value)} className="input">
                <option value="Available">Available</option>
                <option value="Received">Received</option>
                <option value="Under Inspection">Under Inspection</option>
                <option value="Under Repair">Under Repair</option>
                <option value="Quarantined">Quarantined</option>
              </select>
            </div>
          </div>

          {(exceedsOutstanding || retIsException) && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg space-y-2 text-xs">
              <div className="flex items-center gap-2 text-amber-800 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Quantity ({retQty}) exceeds outstanding dispatch ({outstandingMax}). Authorized exception required.
                </span>
              </div>
              <label className="flex items-center gap-2 text-[#172033] dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={retIsException}
                  onChange={(e) => setRetIsException(e.target.checked)}
                  className="rounded border-slate-400"
                />
                <span>Record Authorized Over-Return Exception</span>
              </label>
              {retIsException && (
                <input
                  required
                  placeholder="Required exception justification..."
                  value={retExceptionReason}
                  onChange={(e) => setRetExceptionReason(e.target.value)}
                  className="input"
                />
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Receiving Facility *</label>
              <select value={retFacilityId} onChange={(e) => setRetFacilityId(e.target.value)} className="input">
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>{l.name} ({l.id})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Storage Bin / Rack</label>
              <input value={retStorageLoc} onChange={(e) => setRetStorageLoc(e.target.value)} placeholder="e.g. Bay C-02" className="input" />
            </div>
          </div>

          <div>
            <label className="label">Inspection Photo (Opt)</label>
            <input type="file" accept="image/*" onChange={(e) => setRetPhoto(e.target.files?.[0] || null)} className="text-xs text-[#64748B] dark:text-slate-300" />
          </div>

          <div>
            <label className="label">Remarks</label>
            <textarea
              rows={2}
              value={retRemarks}
              onChange={(e) => setRetRemarks(e.target.value)}
              placeholder="Receiving findings, seal check, condition notes..."
              className="input resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-[#1E2E47]">
            <Button variant="secondary" type="button" onClick={() => setShowReturnModal(false)}>Cancel</Button>
            <Button variant="success" type="submit" loading={retSubmitting}>
              Confirm Return Receipt
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL 3: Inspection / Transfer / Status / Traceable Adjustment */}
      <Modal
        open={showLifecycleModal}
        onClose={() => setShowLifecycleModal(false)}
        title={`Lifecycle Action — ${p.uid}`}
        subtitle="Creates immutable audit event without altering past ledger records"
        size="md"
      >
        <form onSubmit={handleLifecycleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 bg-slate-100 dark:bg-[#17243A] p-1 rounded-lg text-[11px] font-bold">
            {([
              ['inspect', 'Inspect'],
              ['transfer', 'Move'],
              ['status_change', 'Status'],
              ['adjustment', 'Adjust'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setLcTab(key)}
                className={`py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-md transition ${
                  lcTab === key ? 'bg-[#0F172A] text-white' : 'text-[#64748B] dark:text-slate-300 hover:text-[#172033] dark:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {lcError && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs">{lcError}</div>
          )}

          {lcTab === 'inspect' && (
            <div>
              <label className="label">QC Inspection Verdict</label>
              <select value={lcInspResult} onChange={(e) => setLcInspResult(e.target.value as any)} className="input">
                <option value="Passed">Passed → Available</option>
                <option value="Rework">Rework → Under Repair</option>
                <option value="Rejected">Rejected → Quarantined</option>
              </select>
            </div>
          )}

          {lcTab === 'transfer' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Target Facility</label>
                <select value={lcLocationId} onChange={(e) => setLcLocationId(e.target.value)} className="input">
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>{l.name} ({l.id})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">New Storage Bin / Rack</label>
                <input value={lcStorageLoc} onChange={(e) => setLcStorageLoc(e.target.value)} className="input" />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Custodian Name</label>
                <input value={lcCustodian} onChange={(e) => setLcCustodian(e.target.value)} className="input" />
              </div>
            </div>
          )}

          {(lcTab === 'status_change' || lcTab === 'adjustment') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Target Status</label>
                <select value={lcNewStatus} onChange={(e) => setLcNewStatus(e.target.value)} className="input">
                  {[
                    'Available',
                    'Received',
                    'Under Inspection',
                    'Under Repair',
                    'Quarantined',
                    'Lost',
                    'Retired',
                  ].map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
              {lcTab === 'adjustment' && (
                <div>
                  <label className="label">Adjusted Quantity *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={lcQty}
                    onChange={(e) => setLcQty(Math.max(0, parseInt(e.target.value) || 0))}
                    className="input font-mono"
                  />
                </div>
              )}
            </div>
          )}

          {lcTab === 'adjustment' && (
            <div>
              <label className="label">Traceable Adjustment Reason *</label>
              <input
                required
                placeholder="e.g. Physical cycle count reconciliation..."
                value={lcReason}
                onChange={(e) => setLcReason(e.target.value)}
                className="input"
              />
            </div>
          )}

          <div>
            <label className="label">Audit Notes</label>
            <textarea rows={2} value={lcNotes} onChange={(e) => setLcNotes(e.target.value)} className="input resize-none" />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-[#1E2E47]">
            <Button variant="secondary" type="button" onClick={() => setShowLifecycleModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit" loading={lcSubmitting}>
              Record Event
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL 4: Reprint Label Reason */}
      <Modal
        open={showReprintModal}
        onClose={() => setShowReprintModal(false)}
        title={`Reprint QR Label (${p.uid})`}
        subtitle="Creates an audited reprint entry in Label Print History"
        size="sm"
      >
        <div className="space-y-3">
          <div>
            <label className="label">Reason for Reprint *</label>
            <input
              value={reprintReason}
              onChange={(e) => setReprintReason(e.target.value)}
              className="input"
              placeholder="e.g. Damaged sticker during heat treatment"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-[#1E2E47]">
            <Button variant="secondary" size="sm" onClick={() => setShowReprintModal(false)}>Cancel</Button>
            <Button variant="primary" size="sm" onClick={() => executePrintLabel(reprintReason)}>
              Confirm Reprint PDF
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
