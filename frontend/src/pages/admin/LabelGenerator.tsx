import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Printer, QrCode, Plus, RefreshCw, History, ExternalLink, Layers, CheckCircle2
} from 'lucide-react';
import { trackerApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader, DataTable, DataTableColumn, StatusBadge, Button, Modal
} from '../../components/ui';
import { PartRegisterModal } from '../../components/parts/PartRegisterModal';
import { BulkSelectionToolbar } from '../../components/parts/BulkSelectionToolbar';
import { BulkQrPrintModal } from '../../components/parts/BulkQrPrintModal';
import { toggleSelectionKey } from '../../utils/qrSelection';
import type { PartUnit, LabelPrintHistoryEntry } from '../../types';

export const LabelGenerator: React.FC = () => {
  const { user, selectedLocation } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';
  const canEdit = user?.role === 'admin' || user?.role === 'staff' || user?.role === 'operator';

  const [units, setUnits] = useState<PartUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUnit, setSelectedUnit] = useState<PartUnit | null>(null);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>(null);
  const [labelSize, setLabelSize] = useState<'50x30' | '50x40' | '75x50'>('50x30');
  const [codeType, setCodeType] = useState<'qr' | 'datamatrix'>('qr');
  const [history, setHistory] = useState<LabelPrintHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Reprint Modal (replaces window.prompt)
  const [reprintUnit, setReprintUnit] = useState<PartUnit | null>(null);
  const [reprintReason, setReprintReason] = useState('Damaged or illegible floor tag');
  const [printing, setPrinting] = useState(false);

  // Register New Part Modal
  const [showRegisterModal, setShowRegisterModal] = useState(false);

  // Bulk QR Selection & Sheet Print Modal
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [showBulkModal, setShowBulkModal] = useState(false);

  const loadUnits = useCallback(async () => {
    setLoading(true);
    try {
      const locId = !isAdmin && selectedLocation && selectedLocation !== 'ALL' ? selectedLocation : undefined;
      const data = await trackerApi.getPartUnits({ location_id: locId });
      setUnits(data);
      if (data.length > 0 && !selectedUnit) {
        setSelectedUnit(data[0]);
      }
    } catch (err: any) {
      toast.error('Failed to load part units', err.message);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, selectedLocation, toast]);

  useEffect(() => {
    loadUnits();
  }, [loadUnits]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (!selectedUnit) {
      setQrPreviewUrl(null);
      setHistory([]);
      return;
    }

    trackerApi.getQrPreviewUrl(selectedUnit.uid)
      .then((url) => {
        if (active) {
          objectUrl = url;
          setQrPreviewUrl(url);
        }
      })
      .catch(() => {
        if (active) setQrPreviewUrl(null);
      });

    setLoadingHistory(true);
    trackerApi.getLabelPrintHistory(selectedUnit.uid)
      .then((h) => {
        if (active) setHistory(h);
      })
      .catch(() => {
        if (active) setHistory([]);
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedUnit]);

  const parseSize = (): { width_mm: number; height_mm: number } => {
    const [w, h] = labelSize.split('x').map(Number);
    return { width_mm: w || 50, height_mm: h || 30 };
  };

  const handlePrintPdf = async (unit: PartUnit, reason = 'Standard thermal batch print') => {
    setPrinting(true);
    try {
      const { width_mm, height_mm } = parseSize();
      await trackerApi.openLabelPdf(unit.uid, {
        code_type: codeType,
        reason,
        width_mm,
        height_mm
      });
      toast.success('Label PDF ready', `Generated ${width_mm}×${height_mm}mm label for ${unit.uid}`);
      if (selectedUnit?.uid === unit.uid) {
        const refreshed = await trackerApi.getLabelPrintHistory(unit.uid);
        setHistory(refreshed);
      }
      setReprintUnit(null);
    } catch (err: any) {
      toast.error('Label generation failed', err.message);
    } finally {
      setPrinting(false);
    }
  };

  const columns: DataTableColumn<PartUnit>[] = [
    {
      key: 'uid',
      header: 'Permanent UID',
      sortable: true,
      render: (u) => (
        <button
          type="button"
          onClick={() => setSelectedUnit(u)}
          className={`font-mono font-semibold text-left hover:underline ${selectedUnit?.uid === u.uid ? 'text-navy-900 underline' : 'text-slate-900'
            }`}
        >
          {u.uid}
        </button>
      )
    },
    {
      key: 'part_number',
      header: 'Part Spec',
      sortable: true,
      render: (u) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{u.part_number}</p>
          <p className="text-[11px] text-slate-500 truncate max-w-[160px]">{u.part_name}</p>
        </div>
      )
    },
    {
      key: 'serial_number',
      header: 'Serial / Lot',
      render: (u) => (
        <div className="font-mono text-[11px] text-slate-600">
          <div>SN: {u.serial_number || '—'}</div>
          <div>Lot: {u.lot_number || '—'}</div>
        </div>
      )
    },
    {
      key: 'current_location_id',
      header: 'Facility',
      sortable: true,
      render: (u) => (
        <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-700">
          {u.current_location_id}
        </span>
      )
    },
    {
      key: 'current_status',
      header: 'Status',
      sortable: true,
      render: (u) => <StatusBadge status={u.current_status} />
    },
    {
      key: 'actions',
      header: 'Print',
      align: 'right',
      exportValue: () => '',
      render: (u) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setSelectedUnit(u)}>
            Preview
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setReprintUnit(u);
              setReprintReason('Thermal tag print / reprint');
            }}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </Button>
        </div>
      )
    }
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Industrial QR Label Generator"
        subtitle="Generate, preview, and audit 50×30mm / 50×40mm / 75×50mm serialized QR labels for shop-floor parts"
        badge={
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            <QrCode className="w-3.5 h-3.5" />
            ISO Thermal Tagging
          </span>
        }
        action={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={loadUnits}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            {canEdit && (
              <Button variant="primary" onClick={() => setShowRegisterModal(true)}>
                <Plus className="w-4 h-4" />
                <span>Register & Tag Part</span>
              </Button>
            )}
          </div>
        }
      />

      <BulkSelectionToolbar
        selectedCount={selectedUids.length}
        canPrint={canEdit}
        onPrint={() => setShowBulkModal(true)}
        onClear={() => setSelectedUids([])}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Left: Unit Selector Table */}
        <div className="lg:col-span-2">
          <DataTable
            data={units}
            columns={columns}
            rowKey={(u) => u.uid}
            loading={loading}
            searchableKeys={(u) => [u.uid, u.part_number || '', u.part_name || '', u.serial_number || '', u.lot_number || '', u.current_location_id]}
            searchPlaceholder="Search UID, part number, serial, or lot..."
            exportFilename="unit_label_register"
            emptyTitle="No serialized part units registered"
            emptyDescription="Register a part unit or process an Inward Delivery Challan to generate QR labels."
            selectable={canEdit}
            selectedKeys={selectedUids}
            onSelectionChange={setSelectedUids}
          />
        </div>

        {/* Right: Live Label Preview & Print Audit */}
        <div className="space-y-4">
          <div className="card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-navy-700" />
                <h3 className="text-sm font-semibold text-slate-900">Thermal Label Preview</h3>
              </div>
              {selectedUnit && (
                <Link
                  to={`/parts/${encodeURIComponent(selectedUnit.uid)}`}
                  className="text-xs font-medium text-navy-700 hover:underline inline-flex items-center gap-1"
                >
                  <span>Passport</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Label Dimensions</label>
                <select
                  value={labelSize}
                  onChange={(e) => setLabelSize(e.target.value as any)}
                  className="input py-1.5 text-xs font-mono"
                >
                  <option value="50x30">50 × 30 mm (Standard)</option>
                  <option value="50x40">50 × 40 mm (Tall)</option>
                  <option value="75x50">75 × 50 mm (Pallet / Crate)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Symbology</label>
                <select
                  value={codeType}
                  onChange={(e) => setCodeType(e.target.value as any)}
                  className="input py-1.5 text-xs font-mono"
                >
                  <option value="qr">QR Code (Signed)</option>
                  <option value="datamatrix">DataMatrix</option>
                </select>
              </div>
            </div>

            {selectedUnit ? (
              <>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center">
                  <div className="bg-white border-2 border-slate-900 rounded-lg p-3 w-full max-w-[290px] flex items-center gap-3 shadow-sm">
                    <div className="w-20 h-20 rounded border border-slate-200 bg-white flex items-center justify-center shrink-0 overflow-hidden">
                      {qrPreviewUrl ? (
                        <img src={qrPreviewUrl} alt={`QR ${selectedUnit.uid}`} className="w-full h-full object-contain" />
                      ) : (
                        <QrCode className="w-10 h-10 text-slate-300" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5 text-slate-900">
                      <p className="text-[9px] font-mono uppercase tracking-wider text-slate-500">PartTrace Industrial</p>
                      <p className="font-mono font-bold text-xs truncate">{selectedUnit.uid}</p>
                      <p className="font-mono text-[11px] font-semibold text-slate-800 truncate">{selectedUnit.part_number}</p>
                      <p className="text-[10px] text-slate-600 truncate">{selectedUnit.part_name}</p>
                      <p className="font-mono text-[9px] text-slate-500 truncate">
                        SN: {selectedUnit.serial_number || '—'} · {selectedUnit.current_location_id}
                      </p>
                    </div>
                  </div>
                </div>

                <Button
                  variant="primary"
                  className="w-full justify-center"
                  onClick={() => handlePrintPdf(selectedUnit, 'Shop-floor thermal label print')}
                  disabled={printing}
                >
                  <Printer className="w-4 h-4" />
                  <span>{printing ? 'Generating PDF...' : `Download ${labelSize}mm Label PDF`}</span>
                </Button>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                Select any serialized unit from the register to preview its thermal tag.
              </div>
            )}
          </div>

          {/* Label Print History */}
          {selectedUnit && (
            <div className="card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-navy-700" />
                  <span>Label Print Audit ({history.length})</span>
                </h4>
              </div>
              {loadingHistory ? (
                <p className="text-xs text-slate-500">Loading print log...</p>
              ) : history.length === 0 ? (
                <p className="text-xs text-slate-500">No labels printed yet for {selectedUnit.uid}.</p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {history.map((entry) => (
                    <div key={entry.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-semibold text-slate-900 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          {entry.code_type?.toUpperCase() || 'QR'} · {entry.format || '50x30mm'}
                        </span>
                        <span className="text-slate-500">{String(entry.printed_at || '').slice(0, 10)}</span>
                      </div>
                      <p className="text-slate-600 text-[11px] mt-0.5">{entry.reason || 'Standard print'}</p>
                      <p className="text-slate-500 text-[10px] font-mono">By {entry.printed_by}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Reprint Reason Modal */}
      <Modal
        open={Boolean(reprintUnit)}
        onClose={() => setReprintUnit(null)}
        title="Confirm Label Print / Reprint"
        subtitle={reprintUnit ? `Log reason in audit trail for ${reprintUnit.uid}` : ''}
        size="sm"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Print / Reprint Reason *
            </label>
            <input
              type="text"
              value={reprintReason}
              onChange={(e) => setReprintReason(e.target.value)}
              placeholder="e.g. Damaged barcode on shop floor"
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setReprintUnit(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={printing || !reprintReason.trim()}
              onClick={() => reprintUnit && handlePrintPdf(reprintUnit, reprintReason.trim())}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{printing ? 'Generating...' : 'Generate Label PDF'}</span>
            </Button>
          </div>
        </div>
      </Modal>

      <PartRegisterModal
        open={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        onRegistered={(unit) => {
          loadUnits();
          if (unit) setSelectedUnit(unit);
        }}
      />

      {canEdit && (
        <BulkQrPrintModal
          open={showBulkModal}
          onClose={() => setShowBulkModal(false)}
          selectedUids={selectedUids}
          onRemoveUid={(uid) => setSelectedUids((prev) => toggleSelectionKey(prev, uid, false))}
          onPrinted={() => {
            if (selectedUnit) {
              trackerApi.getLabelPrintHistory(selectedUnit.uid).then(setHistory).catch(() => {});
            }
          }}
        />
      )}
    </div>
  );
};
