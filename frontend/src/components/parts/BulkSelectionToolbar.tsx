import React from 'react';
import { Printer, X, QrCode } from 'lucide-react';
import { Button } from '../ui';

interface BulkSelectionToolbarProps {
  selectedCount: number;
  onPrint: () => void;
  onClear: () => void;
  canPrint?: boolean;
  labelNoun?: string;
}

export const BulkSelectionToolbar: React.FC<BulkSelectionToolbarProps> = ({
  selectedCount,
  onPrint,
  onClear,
  canPrint = true,
  labelNoun = 'QR Code',
}) => {
  if (!canPrint) return null;

  const pluralNoun = selectedCount === 1 ? labelNoun : `${labelNoun}s`;

  return (
    <div
      role="region"
      aria-label="Bulk QR printing toolbar"
      className={`rounded-lg border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
        selectedCount > 0
          ? 'bg-blue-50/90 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/70 shadow-sm'
          : 'bg-white dark:bg-[#111C2E] border-[#E2E8F0] dark:border-[#24344D]'
      }`}
    >
      <div className="flex items-center gap-2 text-xs">
        <span
          className={`p-1.5 rounded-md ${
            selectedCount > 0
              ? 'bg-[#2563EB] text-white'
              : 'bg-slate-100 dark:bg-[#17243A] text-[#64748B] dark:text-slate-400'
          }`}
        >
          <QrCode className="w-3.5 h-3.5" />
        </span>
        <div>
          <span className="font-bold text-[#172033] dark:text-white tabular-nums">
            Selected: {selectedCount} {pluralNoun}
          </span>
          <span className="hidden md:inline text-[#64748B] dark:text-slate-400 ml-2">
            {selectedCount > 0
              ? 'Ready to preview and print multi-label A4 sheets'
              : 'Select checkboxes below to print multiple QR labels together'}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {selectedCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<X className="w-3.5 h-3.5" />}
            onClick={onClear}
          >
            Clear Selection
          </Button>
        )}
        <Button
          variant="primary"
          size="sm"
          disabled={selectedCount === 0}
          leftIcon={<Printer className="w-3.5 h-3.5" />}
          onClick={onPrint}
        >
          Print Selected QR Codes
        </Button>
      </div>
    </div>
  );
};
