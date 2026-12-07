import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Search, X } from 'lucide-react';
import type { BusinessParty } from '../../types';

export interface PartyComboboxProps {
  id: string;
  label: string;
  value: string;
  selectedId: string;
  parties: BusinessParty[];
  placeholder?: string;
  newActionPrefix?: string;
  required?: boolean;
  onChange: (text: string, matchedId: string) => void;
}

export function normalizePartyText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function findExactParty(parties: BusinessParty[], text: string): BusinessParty | undefined {
  const normalized = normalizePartyText(text).toLowerCase();
  if (!normalized) return undefined;
  return parties.find(
    (p) =>
      normalizePartyText(p.name).toLowerCase() === normalized ||
      p.code.trim().toLowerCase() === normalized
  );
}

export const PartyCombobox: React.FC<PartyComboboxProps> = ({
  id,
  label,
  value,
  selectedId,
  parties,
  placeholder = 'Search existing or type a new name...',
  newActionPrefix = 'Use new',
  required = true,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const normalizedQuery = normalizePartyText(value);
  const suggestions = useMemo(() => {
    const q = normalizedQuery.toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) => p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)
    );
  }, [parties, normalizedQuery]);

  const exactMatch = useMemo(() => findExactParty(parties, value), [parties, value]);
  const isNewEntry = normalizedQuery.length >= 2 && !exactMatch && !selectedId;

  return (
    <div ref={rootRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label htmlFor={id} className="block text-xs font-semibold text-[#172033] dark:text-slate-200">
          {label} {required && '*'}
        </label>
        {isNewEntry && (
          <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-blue-400 border border-blue-200 dark:border-blue-400/30">
            New Record
          </span>
        )}
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value, '');
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder={placeholder}
          required={required}
          autoComplete="off"
          className="input pl-8 pr-20 md:pr-14"
        />
        <div className="absolute inset-y-0 right-0 flex items-center gap-0.5 pr-1">
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange('', '');
                setOpen(true);
              }}
              aria-label={`Clear ${label}`}
              className="min-w-[36px] min-h-[36px] md:min-w-0 md:min-h-0 flex items-center justify-center p-1.5 md:p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
            >
              <X className="w-4 h-4 md:w-3.5 md:h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-label={`Toggle ${label} options`}
            className="min-w-[36px] min-h-[36px] md:min-w-0 md:min-h-0 flex items-center justify-center p-1.5 md:p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
          >
            <ChevronDown className="w-4 h-4 md:w-3.5 md:h-3.5" />
          </button>
        </div>
      </div>

      {open && (
        <div
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-50 mt-1 w-full max-h-60 overflow-y-auto rounded-lg border border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#111C2E] shadow-lg divide-y divide-[#F1F5F9] dark:divide-[#1E2E47] text-xs"
        >
          {suggestions.map((p) => {
            const isSelected = selectedId === p.id || exactMatch?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(p.name, p.id);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] md:min-h-0 md:py-2 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-[#17243A] transition-colors ${
                  isSelected ? 'bg-blue-50/70 dark:bg-blue-500/15 font-semibold' : ''
                }`}
              >
                <span className="text-[#172033] dark:text-slate-100 truncate">{p.name}</span>
                <span className="font-mono text-[10px] text-[#64748B] dark:text-slate-400 shrink-0 uppercase">
                  {p.code}
                </span>
              </button>
            );
          })}

          {normalizedQuery.length >= 2 && !exactMatch && (
            <button
              type="button"
              onClick={() => {
                onChange(normalizedQuery, '');
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2.5 min-h-[44px] md:min-h-0 md:py-2 flex items-center gap-2 text-[#2563EB] dark:text-blue-400 bg-blue-50/50 dark:bg-blue-500/10 hover:bg-blue-50 dark:hover:bg-blue-500/20 font-medium"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {newActionPrefix}: &ldquo;{normalizedQuery}&rdquo;
              </span>
            </button>
          )}

          {suggestions.length === 0 && normalizedQuery.length < 2 && (
            <div className="px-3 py-2 text-[#64748B] dark:text-slate-400">
              Type at least 2 characters to search existing records or add a new entry.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
