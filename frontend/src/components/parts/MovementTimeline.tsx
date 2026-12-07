import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
  ShieldCheck,
  MapPin,
  Sliders,
  AlertTriangle,
  Search,
  ArrowUpDown,
  Clock
} from 'lucide-react';
import { StatusBadge } from '../ui';

interface MovementEvent {
  id: number | string;
  movement_type: string;
  reference_id?: string;
  from_location?: string;
  to_location?: string;
  quantity?: number;
  condition?: string;
  before_status?: string;
  after_status?: string;
  performed_by?: string;
  timestamp?: string;
  purpose?: string;
  notes?: string;
  is_adjustment?: boolean;
  adjustment_reason?: string;
}

interface MovementTimelineProps {
  events: MovementEvent[];
  typeFilter?: string;
  onTypeFilterChange?: (val: string) => void;
  search?: string;
  onSearchChange?: (val: string) => void;
  onSearchSubmit?: () => void;
  sortOrder?: 'asc' | 'desc';
  onToggleSort?: () => void;
  compact?: boolean;
}

const EVENT_CONFIG: Record<string, { badge: string; dot: string; icon: React.ComponentType<{ className?: string }> }> = {
  INWARD: {
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/30',
    dot: 'bg-[#16A34A] ring-emerald-100 dark:ring-emerald-950',
    icon: ArrowDownLeft,
  },
  OUTWARD: {
    badge: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-400/30',
    dot: 'bg-indigo-600 ring-indigo-100 dark:ring-indigo-950',
    icon: ArrowUpRight,
  },
  RETURN: {
    badge: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/30',
    dot: 'bg-[#2563EB] ring-blue-100 dark:ring-blue-950',
    icon: RotateCcw,
  },
  INSPECTION: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/30',
    dot: 'bg-[#D97706] ring-amber-100 dark:ring-amber-950',
    icon: ShieldCheck,
  },
  TRANSFER: {
    badge: 'bg-slate-100 text-[#172033] border-slate-300 dark:bg-[#17243A] dark:text-slate-200 dark:border-[#24344D]',
    dot: 'bg-[#17243A] ring-slate-200 dark:ring-slate-800',
    icon: MapPin,
  },
  ADJUSTMENT: {
    badge: 'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-400/30',
    dot: 'bg-orange-600 ring-orange-100 dark:ring-orange-950',
    icon: Sliders,
  },
};

export const MovementTimeline: React.FC<MovementTimelineProps> = ({
  events,
  typeFilter,
  onTypeFilterChange,
  search,
  onSearchChange,
  onSearchSubmit,
  sortOrder = 'desc',
  onToggleSort,
  compact = false,
}) => {
  const showControls = onTypeFilterChange || onSearchChange || onToggleSort;

  return (
    <div className="space-y-4">
      {showControls && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#24344D]">
          <div className="flex flex-col min-[420px]:flex-row sm:flex-wrap items-stretch min-[420px]:items-center gap-2 flex-1">
            {onSearchChange && (
              <div className="relative flex-1 min-[420px]:max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search || ''}
                  onChange={(e) => onSearchChange(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && onSearchSubmit?.()}
                  placeholder="Search DC number, notes, location..."
                  className="input pl-8 py-1.5 md:h-8 text-xs"
                />
              </div>
            )}

            {onTypeFilterChange && (
              <select
                value={typeFilter || ''}
                onChange={(e) => onTypeFilterChange(e.target.value)}
                aria-label="Filter movement event type"
                className="input py-1 md:h-8 text-xs w-full min-[420px]:w-44"
              >
                <option value="">All Lifecycle Events</option>
                <option value="INWARD">Initial Inward</option>
                <option value="OUTWARD">Outward Dispatch</option>
                <option value="RETURN">Return Receipt</option>
                <option value="INSPECTION">Quality Inspection</option>
                <option value="TRANSFER">Location / Bin Transfer</option>
                <option value="STATUS_CHANGE">Status Change</option>
                <option value="ADJUSTMENT">Traceable Adjustment</option>
              </select>
            )}
          </div>

          {onToggleSort && (
            <button
              type="button"
              onClick={onToggleSort}
              className="btn btn-sm btn-secondary text-[11px] md:h-8 w-full sm:w-auto justify-center"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
              <span>{sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}</span>
            </button>
          )}
        </div>
      )}

      {events.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">
          <Clock className="w-6 h-6 mx-auto mb-1.5 text-slate-300" />
          No chronological movement events found for current filter criteria.
        </div>
      ) : (
        <div className="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-[#E2E8F0] dark:before:bg-[#24344D]">
          {events.map((ev) => {
            const mType = (ev.movement_type || '').toUpperCase();
            const cfg = EVENT_CONFIG[mType] || {
              badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
              dot: 'bg-slate-500 ring-slate-100 dark:ring-slate-900',
              icon: Clock,
            };
            const Icon = cfg.icon;

            return (
              <div key={ev.id} className="relative">
                <div
                  className={`absolute -left-6 top-3 w-5 h-5 rounded-full flex items-center justify-center ring-4 text-white ${cfg.dot}`}
                >
                  <Icon className="w-3 h-3" />
                </div>

                <div className="bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] rounded-lg p-3 hover:border-slate-300 dark:hover:border-slate-600 transition text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold uppercase ${cfg.badge}`}>
                        {ev.movement_type}
                      </span>
                      {ev.reference_id && (
                        <span className="text-[11px] font-mono bg-slate-100 dark:bg-[#17243A] text-[#172033] dark:text-slate-200 px-1.5 py-0.5 rounded border border-[#E2E8F0] dark:border-[#24344D] font-semibold">
                          {ev.reference_id}
                        </span>
                      )}
                      {ev.is_adjustment && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30 px-1.5 py-0.5 rounded">
                          <AlertTriangle className="w-3 h-3" />
                          Exception / Adjustment
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 tabular-nums">{ev.timestamp}</span>
                  </div>

                  {!compact && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#64748B] dark:text-slate-400">
                      {(ev.from_location || ev.to_location) && (
                        <span>
                          Route: <strong className="text-[#172033] dark:text-slate-200">{ev.from_location || '—'}</strong> →{' '}
                          <strong className="text-[#172033] dark:text-white">{ev.to_location || '—'}</strong>
                        </span>
                      )}
                      <span>
                        Qty: <strong className="font-mono text-[#172033] dark:text-white tabular-nums">{ev.quantity || 1}</strong>
                      </span>
                      {ev.condition && (
                        <span>
                          Condition: <strong className="text-[#172033] dark:text-slate-200">{ev.condition}</strong>
                        </span>
                      )}
                      {ev.after_status && (
                        <span className="inline-flex items-center gap-1">
                          State: <span className="text-slate-400">{ev.before_status || 'New'}</span> →{' '}
                          <StatusBadge status={ev.after_status} dot={false} />
                        </span>
                      )}
                    </div>
                  )}

                  <div className="text-[11px] text-[#64748B] dark:text-slate-400">
                    Performed by <strong className="text-[#172033] dark:text-slate-200">{ev.performed_by || 'System'}</strong>
                    {ev.purpose && ` · Purpose: ${ev.purpose}`}
                    {ev.adjustment_reason && ` · Reason: ${ev.adjustment_reason}`}
                    {ev.notes && ` — ${ev.notes}`}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
