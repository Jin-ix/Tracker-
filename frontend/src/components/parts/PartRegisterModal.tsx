import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { trackerApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { BusinessParty, PartCatalog, Location, InwardDC } from '../../types';
import {
  QrCode,
  Upload,
  CheckCircle2,
  Printer,
  ExternalLink,
  AlertCircle,
  Camera
} from 'lucide-react';
import { Button, Modal } from '../ui';

interface PartRegisterModalProps {
  open: boolean;
  onClose: () => void;
  onRegistered?: (unit: any) => void;
}

export const PartRegisterModal: React.FC<PartRegisterModalProps> = ({
  open,
  onClose,
  onRegistered
}) => {
  const { user, selectedLocation } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [catalogs, setCatalogs] = useState<PartCatalog[]>([]);
  const [parties, setParties] = useState<BusinessParty[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [inwardDcs, setInwardDcs] = useState<InwardDC[]>([]);

  const [createNewCatalog, setCreateNewCatalog] = useState(false);
  const [catalogId, setCatalogId] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [partName, setPartName] = useState('');
  const [material, setMaterial] = useState('');
  const [revision, setRevision] = useState('A');
  const [description, setDescription] = useState('');

  const [uid, setUid] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [clientId, setClientId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [receivedDate, setReceivedDate] = useState(new Date().toISOString().slice(0, 10));
  const [inwardDcId, setInwardDcId] = useState('');
  const [inwardDcNumber, setInwardDcNumber] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [locationId, setLocationId] = useState(selectedLocation || '');
  const [storageLocation, setStorageLocation] = useState('');
  const [custodianName, setCustodianName] = useState(user?.name || '');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registeredUnit, setRegisteredUnit] = useState<any | null>(null);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRegisteredUnit(null);
    setQrPreviewUrl(null);
    setError(null);
    Promise.all([
      trackerApi.getPartCatalog().catch(() => []),
      trackerApi.getBusinessParties().catch(() => []),
      trackerApi.getLocations().catch(() => []),
      trackerApi.getInwardDCs().catch(() => []),
    ]).then(([cats, prs, locs, dcs]) => {
      setCatalogs(cats || []);
      setParties(prs || []);
      setLocations(locs || []);
      setInwardDcs(dcs || []);
      if (cats?.length > 0 && !catalogId) {
        setCatalogId(cats[0].id);
      }
      if (locs?.length > 0 && !locationId) {
        setLocationId(locs[0].id);
      }
      const vendors = (prs || []).filter((p: any) => p.type === 'vendor' || p.type === 'both');
      const clients = (prs || []).filter((p: any) => p.type === 'client' || p.type === 'both');
      if (vendors.length > 0 && !supplierId) setSupplierId(vendors[0].id);
      if (clients.length > 0 && !clientId) setClientId(clients[0].id);
    });
  }, [open]);

  if (!open) return null;

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const payload: any = {
        uid: uid.trim() || undefined,
        catalog_id: createNewCatalog ? undefined : catalogId,
        part_number: createNewCatalog ? partNumber.trim().toUpperCase() : undefined,
        part_name: createNewCatalog ? partName.trim() : undefined,
        material: createNewCatalog ? material.trim() : undefined,
        revision: createNewCatalog ? revision.trim().toUpperCase() : undefined,
        description: description.trim() || undefined,
        serial_number: serialNumber.trim(),
        lot_number: lotNumber.trim() || 'LOT-STD',
        client_id: clientId || undefined,
        supplier_id: supplierId || undefined,
        purpose: purpose.trim() || undefined,
        received_date: receivedDate ? new Date(receivedDate).toISOString() : undefined,
        inward_dc_id: inwardDcId || undefined,
        inward_dc_number: !inwardDcId && inwardDcNumber.trim() ? inwardDcNumber.trim() : undefined,
        quantity: quantity || 1,
        current_status: 'Available',
        current_location_id: locationId,
        storage_location: storageLocation.trim() || undefined,
        custodian_name: custodianName.trim() || user?.name,
      };

      const created = await trackerApi.registerPartUnit(payload);

      if (photoFile) {
        await trackerApi.uploadAttachment(photoFile, 'part_unit', created.uid, 'photo');
      }

      const qrUrl = await trackerApi.getQrPreviewUrl(created.uid).catch(() => null);
      setQrPreviewUrl(qrUrl);
      setRegisteredUnit(created);
      toast.success('Part Registered', `Permanent UID ${created.uid} assigned and QR token signed.`);
      onRegistered?.(created);
    } catch (err: any) {
      setError(err.message || 'Failed to register physical part');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Register New Part & Generate QR Identity"
      subtitle="Creates permanent UID, non-guessable signed PT2 QR token, and initial INWARD ledger entry"
      size="lg"
    >
      {registeredUnit ? (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#16A34A] dark:text-emerald-400 shrink-0" />
            <div>
              <h4 className="font-bold text-xs text-emerald-950">Part Registered & QR Code Signed</h4>
              <p className="text-[11px] text-emerald-800">
                Permanent UID <strong className="font-mono">{registeredUnit.uid}</strong> saved with opaque token{' '}
                <span className="font-mono">{registeredUnit.qr_token}</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] rounded-xl p-4 items-center">
            <div className="bg-white dark:bg-[#111C2E] p-2.5 rounded-lg border border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-center mx-auto w-32 h-32">
              {qrPreviewUrl ? (
                <img src={qrPreviewUrl} alt="Part QR Code" className="w-28 h-28 object-contain" />
              ) : (
                <QrCode className="w-20 h-20 text-[#172033] dark:text-white" />
              )}
            </div>
            <div className="sm:col-span-2 space-y-1 text-xs">
              <div className="font-mono font-bold text-[#0F172A] text-base">{registeredUnit.uid}</div>
              <div className="font-bold text-[#172033] dark:text-white text-sm">
                {registeredUnit.part_name} ({registeredUnit.part_number})
              </div>
              <div className="text-[#64748B] dark:text-slate-300 font-mono">
                Serial: {registeredUnit.serial_number} • Qty: {registeredUnit.quantity}
              </div>
              <div className="text-[#64748B] dark:text-slate-300">
                Facility: {registeredUnit.current_location_id} ({registeredUnit.storage_location || 'Main Store'})
              </div>
              <div className="text-[11px] font-mono text-[#16A34A] dark:text-emerald-400 break-all pt-1">
                QR Ref: {registeredUnit.qr_payload}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-[#1E2E47]">
            <Button
              variant="secondary"
              onClick={() =>
                trackerApi.openLabelPdf(registeredUnit.uid, { code_type: 'QR', reason: 'Initial registration label' })
              }
              leftIcon={<Printer className="w-3.5 h-3.5" />}
            >
              Print 50×30mm Thermal Label
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                navigate(`/parts/${encodeURIComponent(registeredUnit.uid)}`);
              }}
              rightIcon={<ExternalLink className="w-3.5 h-3.5" />}
            >
              Open Part Lifecycle Page
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Catalog Selector vs New Part Spec */}
          <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#172033] dark:text-slate-200 uppercase tracking-wider">Part Specification</span>
              <label className="flex items-center gap-1.5 text-xs text-[#1E3A5F] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={createNewCatalog}
                  onChange={(e) => setCreateNewCatalog(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Create new catalog part number</span>
              </label>
            </div>

            {!createNewCatalog ? (
              <select
                required
                value={catalogId}
                onChange={(e) => setCatalogId(e.target.value)}
                className="input h-9"
              >
                <option value="">Select Catalog Part...</option>
                {catalogs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.part_number} — {c.name} (Rev {c.revision}, {c.material})
                  </option>
                ))}
              </select>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  required
                  placeholder="Part Number *"
                  value={partNumber}
                  onChange={(e) => setPartNumber(e.target.value.toUpperCase())}
                  className="input h-9 font-mono"
                />
                <input
                  required
                  placeholder="Part Name *"
                  value={partName}
                  onChange={(e) => setPartName(e.target.value)}
                  className="input h-9 sm:col-span-2"
                />
                <input
                  placeholder="Material"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  className="input h-9"
                />
              </div>
            )}

            <textarea
              rows={2}
              placeholder="Technical description / drawing notes / surface finish specs..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="label">Serial Number *</label>
              <input
                required
                placeholder="e.g. SN-2026-089"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                className="input h-9 font-mono"
              />
            </div>
            <div>
              <label className="label">Custom UID (Opt)</label>
              <input
                placeholder="Auto (PRT-2026-...)"
                value={uid}
                onChange={(e) => setUid(e.target.value.toUpperCase())}
                className="input h-9 font-mono"
              />
            </div>
            <div>
              <label className="label">Lot / Heat No</label>
              <input value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} className="input h-9 font-mono" />
            </div>
            <div>
              <label className="label">Quantity *</label>
              <input
                type="number"
                min={1}
                required
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                className="input h-9 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">Client / Owner</label>
              <select value={clientId} onChange={(e) => setClientId(e.target.value)} className="input h-9">
                <option value="">Internal / Unassigned</option>
                {parties.filter((p) => p.type === 'client' || p.type === 'both').map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Supplier / Vendor</label>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="input h-9">
                <option value="">In-House Manufactured</option>
                {parties.filter((p) => p.type === 'vendor' || p.type === 'both').map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Received Date</label>
              <input type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} className="input h-9 font-mono" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Inward DC Reference</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <select value={inwardDcId} onChange={(e) => setInwardDcId(e.target.value)} className="input md:h-9 flex-1">
                  <option value="">New / Optional DC Ref</option>
                  {inwardDcs.map((dc) => (
                    <option key={dc.id} value={dc.id}>
                      {dc.dc_number} ({dc.vendor_name})
                    </option>
                  ))}
                </select>
                {!inwardDcId && (
                  <input
                    placeholder="e.g. IN/26-27/0099"
                    value={inwardDcNumber}
                    onChange={(e) => setInwardDcNumber(e.target.value)}
                    className="input md:h-9 w-full sm:w-36 font-mono"
                  />
                )}
              </div>
            </div>
            <div>
              <label className="label">Purpose</label>
              <input value={purpose} onChange={(e) => setPurpose(e.target.value)} className="input h-9" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">Receiving Facility *</label>
              <select required value={locationId} onChange={(e) => setLocationId(e.target.value)} className="input h-9">
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>{l.name} ({l.id})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Storage Location / Bin</label>
              <input
                placeholder="e.g. Rack B-04 / Bay 2"
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
                className="input h-9"
              />
            </div>
            <div>
              <label className="label">Custodian</label>
              <input value={custodianName} onChange={(e) => setCustodianName(e.target.value)} className="input h-9" />
            </div>
          </div>

          <div className="p-3 bg-[#F8FAFC] dark:bg-[#17243A] border border-dashed border-slate-300 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {photoPreview ? (
                <img src={photoPreview} alt="Preview" className="w-11 h-11 rounded-lg object-cover border border-[#E2E8F0] dark:border-[#24344D] shrink-0" />
              ) : (
                <div className="w-11 h-11 rounded-lg bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-center text-slate-400 shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <span className="text-xs font-semibold text-[#172033] dark:text-slate-100 block">Part Photograph</span>
                <span className="text-[11px] text-[#64748B] dark:text-slate-400 truncate block">{photoFile ? photoFile.name : 'Capture or attach industrial photo (optional)'}</span>
              </div>
            </div>
            <label className="btn btn-sm btn-secondary cursor-pointer w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0">
              <Upload className="w-3.5 h-3.5" />
              <span>Choose Photo</span>
              <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
            </label>
          </div>

          <div className="flex flex-wrap-reverse sm:flex-row items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-[#1E2E47]">
            <Button variant="secondary" type="button" onClick={onClose} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={submitting} className="w-full sm:w-auto">
              Register Part &amp; Generate QR
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
