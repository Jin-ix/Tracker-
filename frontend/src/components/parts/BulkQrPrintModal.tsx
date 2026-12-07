import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Printer,
  Download,
  QrCode,
  Trash2,
  AlertTriangle,
  SlidersHorizontal,
  Loader2,
} from 'lucide-react';
import { trackerApi } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Modal, Button } from '../ui';
import type {
  BulkCodeType,
  BulkOrientation,
  BulkPageSize,
  BulkQrPreviewItem,
} from '../../types';
import { dedupeSelectionKeys } from '../../utils/qrSelection';

type LabelPresetKey = '45x30' | '55x35' | '68x45' | 'grid_auto';

interface LabelPresetConfig {
  label: string;
  labelsPerRow: number;
  labelsPerCol: number;
  labelHeightMm: number;
}

const LABEL_PRESETS: Record<Exclude<LabelPresetKey, 'grid_auto'>, LabelPresetConfig> = {
  '45x30': { label: '45×30mm Compact (4 × 8)', labelsPerRow: 4, labelsPerCol: 8, labelHeightMm: 30 },
  '55x35': { label: '55×35mm Standard (3 × 7)', labelsPerRow: 3, labelsPerCol: 7, labelHeightMm: 35 },
  '68x45': { label: '68×45mm Large (2 × 5)', labelsPerRow: 2, labelsPerCol: 5, labelHeightMm: 45 },
};

interface BulkQrPrintModalProps {
  open: boolean;
  onClose: () => void;
  selectedUids: string[];
  onRemoveUid?: (uid: string) => void;
  onPrinted?: () => void;
}

export const BulkQrPrintModal: React.FC<BulkQrPrintModalProps> = ({
  open,
  onClose,
  selectedUids,
  onRemoveUid,
  onPrinted,
}) => {
  const toast = useToast();
  const normalizedUids = useMemo(() => dedupeSelectionKeys(selectedUids), [selectedUids]);

  const [preset, setPreset] = useState<LabelPresetKey>('55x35');
  const [codeType, setCodeType] = useState<BulkCodeType>('QR');
  const [pageSize, setPageSize] = useState<BulkPageSize>('A4');
  const [orientation, setOrientation] = useState<BulkOrientation>('portrait');
  const [labelsPerRow, setLabelsPerRow] = useState<number>(3);
  const [labelsPerCol, setLabelsPerCol] = useState<number>(7);
  const [labelHeightMm, setLabelHeightMm] = useState<number>(35);
  const [marginMm, setMarginMm] = useState<number>(10);
  const [gapMm, setGapMm] = useState<number>(4);
  const [includePartNumber, setIncludePartNumber] = useState<boolean>(true);
  const [includeSerialLot, setIncludeSerialLot] = useState<boolean>(true);
  const [reason, setReason] = useState<string>('');

  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewItems, setPreviewItems] = useState<BulkQrPreviewItem[]>([]);
  const [skippedUids, setSkippedUids] = useState<string[]>([]);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const printCleanupTimerRef = useRef<number | null>(null);

  const handlePresetChange = (next: LabelPresetKey) => {
    setPreset(next);
    if (next !== 'grid_auto') {
      const cfg = LABEL_PRESETS[next];
      setLabelsPerRow(cfg.labelsPerRow);
      setLabelsPerCol(cfg.labelsPerCol);
      setLabelHeightMm(cfg.labelHeightMm);
    }
  };

  useEffect(() => {
    if (!open) return;
    if (normalizedUids.length === 0) {
      setPreviewItems([]);
      setSkippedUids([]);
      setPreviewError(null);
      return;
    }

    let cancelled = false;
    setLoadingPreview(true);
    setPreviewError(null);

    trackerApi
      .previewBulkQrLabels(normalizedUids, codeType)
      .then((res) => {
        if (cancelled) return;
        setPreviewItems(res.items || []);
        setSkippedUids(res.skipped_uids || []);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setPreviewItems([]);
        setPreviewError(err?.message || 'Failed to load QR label preview');
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, normalizedUids, codeType]);

  // Clean up print DOM state if component unmounts mid-print
  useEffect(() => {
    return () => {
      document.body.classList.remove('printing-bulk-qr');
      const existingStyle = document.getElementById('bulk-qr-dynamic-page-style');
      if (existingStyle) existingStyle.remove();
      if (printCleanupTimerRef.current) window.clearTimeout(printCleanupTimerRef.current);
    };
  }, []);

  const perPageCapacity = Math.max(1, labelsPerRow * labelsPerCol);
  const labelPages = useMemo(() => {
    const pages: BulkQrPreviewItem[][] = [];
    for (let i = 0; i < previewItems.length; i += perPageCapacity) {
      pages.push(previewItems.slice(i, i + perPageCapacity));
    }
    return pages;
  }, [previewItems, perPageCapacity]);

  const activeUids = useMemo(() => previewItems.map((i) => i.uid), [previewItems]);

  const handleRemovePreviewItem = (uid: string) => {
    setPreviewItems((prev) => prev.filter((item) => item.uid !== uid));
    if (onRemoveUid) onRemoveUid(uid);
  };

  const handleBrowserPrint = async () => {
    if (activeUids.length === 0) return;
    setPrinting(true);
    try {
      await trackerApi.recordBulkPrintAudit({
        uids: activeUids,
        code_type: codeType,
        label_format: `${preset}_${pageSize}_${orientation}_${labelsPerRow}x${labelsPerCol}`,
        operation_type: 'browser_print',
        reason: reason.trim() || undefined,
      });

      const oldStyle = document.getElementById('bulk-qr-dynamic-page-style');
      if (oldStyle) oldStyle.remove();
      const styleEl = document.createElement('style');
      styleEl.id = 'bulk-qr-dynamic-page-style';
      styleEl.textContent = `@page { size: ${pageSize} ${orientation}; margin: ${marginMm}mm; }`;
      document.head.appendChild(styleEl);

      const cleanup = () => {
        document.body.classList.remove('printing-bulk-qr');
        styleEl.remove();
        window.removeEventListener('afterprint', cleanup);
        if (printCleanupTimerRef.current) {
          window.clearTimeout(printCleanupTimerRef.current);
          printCleanupTimerRef.current = null;
        }
      };

      document.body.classList.add('printing-bulk-qr');
      window.addEventListener('afterprint', cleanup);
      printCleanupTimerRef.current = window.setTimeout(cleanup, 60000);

      window.requestAnimationFrame(() => {
        window.print();
      });

      toast.success('Print Job Prepared', `Sent ${activeUids.length} QR labels to print sheet.`);
      if (onPrinted) onPrinted();
    } catch (err: any) {
      document.body.classList.remove('printing-bulk-qr');
      toast.error('Print Failed', err?.message || 'Unable to log or prepare bulk print job.');
    } finally {
      setPrinting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (activeUids.length === 0) return;
    setDownloadingPdf(true);
    try {
      const { blob, filename } = await trackerApi.downloadBulkLabelSheetPdf({
        uids: activeUids,
        code_type: codeType,
        page_size: pageSize,
        orientation,
        labels_per_row: labelsPerRow,
        labels_per_col: labelsPerCol,
        margin_mm: marginMm,
        gap_mm: gapMm,
        label_height_mm: labelHeightMm,
        include_part_number: includePartNumber,
        include_serial_lot: includeSerialLot,
        label_format: `${preset}_${pageSize}_${orientation}_${labelsPerRow}x${labelsPerCol}`,
        reason: reason.trim() || undefined,
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || `tracker_qr_labels_${activeUids.length}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('PDF Label Sheet Downloaded', `Generated ${labelPages.length}-page ${pageSize} sheet with ${activeUids.length} labels.`);
      if (onPrinted) onPrinted();
    } catch (err: any) {
      toast.error('PDF Generation Failed', err?.message || 'Unable to generate A4 PDF label sheet.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const qrPreviewImgSizeMm = Math.max(14, Math.min(28, labelHeightMm - 8));

  const printPortalNode =
    open && previewItems.length > 0
      ? (() => {
          let portalHost = document.getElementById('bulk-qr-print-root');
          if (!portalHost) {
            portalHost = document.createElement('div');
            portalHost.id = 'bulk-qr-print-root';
            document.body.appendChild(portalHost);
          }
          return createPortal(
            <div>
              {labelPages.map((pageItems, pageIdx) => (
                <div
                  key={`sheet-page-${pageIdx}`}
                  className={pageIdx < labelPages.length - 1 ? 'bulk-qr-print-page-break' : ''}
                >
                  <div
                    className="bulk-qr-print-grid"
                    style={{
                      gridTemplateColumns: `repeat(${labelsPerRow}, minmax(0, 1fr))`,
                      gap: `${gapMm}mm`,
                    }}
                  >
                    {pageItems.map((item) => {
                      const serialLotText = item.serial_number
                        ? `S/N: ${item.serial_number}`
                        : item.lot_number
                        ? `LOT: ${item.lot_number}`
                        : `QTY: ${item.quantity || 1}`;
                      return (
                        <div
                          key={`print-lbl-${item.uid}`}
                          className="bulk-qr-print-cell"
                          style={{ minHeight: `${labelHeightMm}mm`, height: `${labelHeightMm}mm` }}
                        >
                          <div className="flex flex-col items-center shrink-0">
                            <img
                              src={item.qr_data_url}
                              alt={`QR ${item.uid}`}
                              className="bulk-qr-print-img"
                              style={{
                                width: `${qrPreviewImgSizeMm}mm`,
                                height: `${qrPreviewImgSizeMm}mm`,
                              }}
                            />
                            <div
                              style={{
                                fontSize: '6.5pt',
                                fontWeight: 700,
                                fontFamily: 'monospace',
                                lineHeight: 1.15,
                                marginTop: '1mm',
                                color: '#0F172A',
                              }}
                            >
                              {item.uid}
                            </div>
                          </div>
                          <div className="min-w-0 flex-1 overflow-hidden">
                            <div
                              style={{
                                fontSize: '8pt',
                                fontWeight: 700,
                                lineHeight: 1.2,
                                color: '#0F172A',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                              }}
                            >
                              {item.name}
                            </div>
                            {includePartNumber && (
                              <div
                                style={{
                                  fontSize: '7pt',
                                  color: '#334155',
                                  fontFamily: 'monospace',
                                  marginTop: '0.8mm',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                PN: {item.part_number}
                              </div>
                            )}
                            {includeSerialLot && (
                              <div
                                style={{
                                  fontSize: '6.5pt',
                                  color: '#475569',
                                  fontFamily: 'monospace',
                                  marginTop: '0.6mm',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {serialLotText}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>,
            portalHost,
          );
        })()
      : null;

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        size="xl"
        title="Bulk QR Code Print & Sheet Preview"
        subtitle={`${activeUids.length} label${activeUids.length === 1 ? '' : 's'} queued • ${labelPages.length || 1} ${pageSize} ${orientation} page${labelPages.length === 1 ? '' : 's'}`}
        footer={
          <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <span className="text-xs font-medium text-[#64748B] dark:text-slate-400">
              {activeUids.length > 0
                ? `${activeUids.length} QR labels • ${labelsPerRow}×${labelsPerCol} per ${pageSize} sheet`
                : 'No printable labels selected'}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="secondary"
                leftIcon={<Download className="w-3.5 h-3.5" />}
                loading={downloadingPdf}
                disabled={loadingPreview || activeUids.length === 0 || printing}
                onClick={handleDownloadPdf}
              >
                Download {pageSize} PDF
              </Button>
              <Button
                variant="primary"
                leftIcon={<Printer className="w-3.5 h-3.5" />}
                loading={printing}
                disabled={loadingPreview || activeUids.length === 0 || downloadingPdf}
                onClick={handleBrowserPrint}
              >
                Print {activeUids.length} QR {activeUids.length === 1 ? 'Code' : 'Codes'}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Sheet & Label Settings */}
          <div className="p-3.5 rounded-lg border border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-slate-200">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#2563EB]" />
                Sheet & Label Layout Configuration
              </div>
              <span className="text-[11px] font-mono text-[#64748B] dark:text-slate-400">
                {perPageCapacity} labels / page
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400 mb-1">
                  Label Preset
                </label>
                <select
                  value={preset}
                  onChange={(e) => handlePresetChange(e.target.value as LabelPresetKey)}
                  className="input py-1.5 text-xs"
                >
                  <option value="45x30">{LABEL_PRESETS['45x30'].label}</option>
                  <option value="55x35">{LABEL_PRESETS['55x35'].label}</option>
                  <option value="68x45">{LABEL_PRESETS['68x45'].label}</option>
                  <option value="grid_auto">Grid Auto (Custom)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400 mb-1">
                  Paper Size & Orientation
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(e.target.value as BulkPageSize)}
                    className="input py-1.5 text-xs"
                    aria-label="Page Size"
                  >
                    <option value="A4">A4</option>
                    <option value="LETTER">Letter</option>
                  </select>
                  <select
                    value={orientation}
                    onChange={(e) => setOrientation(e.target.value as BulkOrientation)}
                    className="input py-1.5 text-xs"
                    aria-label="Page Orientation"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400 mb-1">
                  Labels per Row / Height (mm)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={labelsPerRow}
                    onChange={(e) => {
                      setPreset('grid_auto');
                      setLabelsPerRow(Number(e.target.value));
                    }}
                    className="input py-1.5 text-xs"
                    aria-label="Labels per row"
                  >
                    {[2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} / row
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={24}
                    max={80}
                    value={labelHeightMm}
                    onChange={(e) => {
                      setPreset('grid_auto');
                      setLabelHeightMm(Math.max(24, Math.min(80, Number(e.target.value) || 35)));
                    }}
                    className="input py-1.5 text-xs"
                    aria-label="Label height in millimeters"
                    title="Label height (mm)"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400 mb-1">
                  Symbology & Spacing
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={codeType}
                    onChange={(e) => setCodeType(e.target.value as BulkCodeType)}
                    className="input py-1.5 text-xs"
                    aria-label="Code Type"
                  >
                    <option value="QR">QR Code</option>
                    <option value="DATAMATRIX">DataMatrix</option>
                  </select>
                  <select
                    value={gapMm}
                    onChange={(e) => setGapMm(Number(e.target.value))}
                    className="input py-1.5 text-xs"
                    aria-label="Label Gap"
                  >
                    <option value={2}>2mm gap</option>
                    <option value={4}>4mm gap</option>
                    <option value={6}>6mm gap</option>
                    <option value={8}>8mm gap</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#E2E8F0] dark:border-[#24344D] text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#172033] dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={includePartNumber}
                    onChange={(e) => setIncludePartNumber(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-[#2563EB]"
                  />
                  <span>Show Part Number</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#172033] dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={includeSerialLot}
                    onChange={(e) => setIncludeSerialLot(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-[#2563EB]"
                  />
                  <span>Show Serial / Lot</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[#172033] dark:text-slate-200">
                  <span className="text-[11px] text-[#64748B] dark:text-slate-400">Margins:</span>
                  <select
                    value={marginMm}
                    onChange={(e) => setMarginMm(Number(e.target.value))}
                    className="input py-0.5 px-2 text-xs w-20"
                  >
                    <option value={6}>6mm</option>
                    <option value={10}>10mm</option>
                    <option value={14}>14mm</option>
                  </select>
                </label>
              </div>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional audit note (e.g. Shelf Relabeling Batch)"
                className="input py-1 text-xs sm:w-64"
              />
            </div>
          </div>

          {skippedUids.length > 0 && (
            <div className="p-3 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">
                  {skippedUids.length} selected record{skippedUids.length === 1 ? ' was' : 's were'} skipped
                </span>{' '}
                (missing UID or outside your facility scope):{' '}
                <span className="font-mono">{skippedUids.slice(0, 6).join(', ')}</span>
                {skippedUids.length > 6 ? ` +${skippedUids.length - 6} more` : ''}
              </div>
            </div>
          )}

          {/* Label Grid Preview */}
          {loadingPreview ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#64748B] dark:text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
              <span>Rendering QR labels for {normalizedUids.length} selected parts...</span>
            </div>
          ) : previewError ? (
            <div className="p-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {previewError}
            </div>
          ) : previewItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B] dark:text-slate-400">
              <QrCode className="w-8 h-8 mx-auto mb-2 text-slate-400" />
              No QR labels remain in this print batch.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#64748B] dark:text-slate-400 px-0.5">
                <span className="font-semibold text-[#172033] dark:text-slate-200">
                  Preview ({previewItems.length} QR {previewItems.length === 1 ? 'Label' : 'Labels'})
                </span>
                <span>Click trash icon to exclude a label before printing</span>
              </div>

              <div className="grid grid-cols-1 min-[440px]:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                {previewItems.map((item) => {
                  const serialLot = item.serial_number
                    ? `S/N ${item.serial_number}`
                    : item.lot_number
                    ? `Lot ${item.lot_number}`
                    : `Qty ${item.quantity || 1}`;
                  return (
                    <div
                      key={item.uid}
                      className="group relative flex items-center gap-3 p-2.5 rounded-lg border border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#0F172A] shadow-sm"
                    >
                      <div className="flex flex-col items-center shrink-0">
                        <div className="p-1.5 rounded bg-white border border-slate-200">
                          <img
                            src={item.qr_data_url}
                            alt={`QR label for ${item.uid}`}
                            className="w-16 h-16 aspect-square object-contain"
                            style={{ imageRendering: 'pixelated' }}
                          />
                        </div>
                        <span className="mt-1 font-mono text-[10px] font-bold text-[#172033] dark:text-slate-200">
                          {item.uid}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 pr-6 space-y-0.5">
                        <div className="text-xs font-bold text-[#172033] dark:text-white line-clamp-2 leading-snug">
                          {item.name}
                        </div>
                        {includePartNumber && (
                          <div className="font-mono text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                            {item.part_number}
                          </div>
                        )}
                        {includeSerialLot && (
                          <div className="font-mono text-[10px] text-[#64748B] dark:text-slate-400 truncate">
                            {serialLot}
                          </div>
                        )}
                        {item.location_name && (
                          <div className="text-[10px] text-[#2563EB] dark:text-blue-400 truncate">
                            {item.location_name}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemovePreviewItem(item.uid)}
                        title={`Remove ${item.uid} from batch`}
                        aria-label={`Remove ${item.uid}`}
                        className="absolute top-2 right-2 p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </Modal>
      {printPortalNode}
    </>
  );
};
