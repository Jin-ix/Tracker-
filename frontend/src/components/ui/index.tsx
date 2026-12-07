import React, { useEffect } from 'react';
import {
  CheckCircle2,
  Truck,
  Clock,
  XCircle,
  PackageCheck,
  CircleDot,
  ChevronRight,
  X
} from 'lucide-react';
import { Link } from 'react-router-dom';

// ---- Badge ----
export type BadgeVariant = 'blue' | 'navy' | 'green' | 'amber' | 'red' | 'slate' | 'purple' | 'cyan';

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
  icon?: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({ variant = 'slate', children, className = '', dot, icon }) => {
  const variantClass = `badge-${variant}`;
  const dotVariant =
    variant === 'green'
      ? 'green'
      : variant === 'amber'
      ? 'amber'
      : variant === 'red'
      ? 'red'
      : variant === 'slate' || variant === 'navy'
      ? 'slate'
      : 'blue';
  return (
    <span className={`badge ${variantClass} ${className}`}>
      {icon}
      {!icon && dot && <span className={`status-dot status-dot-${dotVariant}`} aria-hidden="true" />}
      {children}
    </span>
  );
};

// ---- Semantic Industrial Status Badge ----
const STATUS_CONFIG_MAP: Record<string, { variant: BadgeVariant; kind: 'ok' | 'transit' | 'pending' | 'bad' | 'info' | 'neutral' }> = {
  Available: { variant: 'green', kind: 'ok' },
  'In Stock': { variant: 'green', kind: 'ok' },
  Inspected: { variant: 'green', kind: 'ok' },
  Completed: { variant: 'green', kind: 'ok' },
  Delivered: { variant: 'green', kind: 'ok' },
  Passed: { variant: 'green', kind: 'ok' },
  OK: { variant: 'green', kind: 'ok' },
  Received: { variant: 'blue', kind: 'info' },
  Returned: { variant: 'blue', kind: 'info' },
  Registered: { variant: 'navy', kind: 'neutral' },
  Allocated: { variant: 'purple', kind: 'transit' },
  Dispatched: { variant: 'purple', kind: 'transit' },
  'In Transit': { variant: 'purple', kind: 'transit' },
  Partial: { variant: 'amber', kind: 'pending' },
  'Partially Returned': { variant: 'amber', kind: 'pending' },
  'Under Inspection': { variant: 'amber', kind: 'pending' },
  'Under Repair': { variant: 'amber', kind: 'pending' },
  Pending: { variant: 'amber', kind: 'pending' },
  Rework: { variant: 'amber', kind: 'pending' },
  Short: { variant: 'amber', kind: 'pending' },
  Draft: { variant: 'slate', kind: 'neutral' },
  Retired: { variant: 'slate', kind: 'neutral' },
  Quarantined: { variant: 'red', kind: 'bad' },
  Rejected: { variant: 'red', kind: 'bad' },
  Damaged: { variant: 'red', kind: 'bad' },
  Lost: { variant: 'red', kind: 'bad' },
  Cancelled: { variant: 'red', kind: 'bad' },
};

const renderStatusIcon = (kind: string) => {
  const cls = 'w-3 h-3 shrink-0';
  switch (kind) {
    case 'ok':
      return <CheckCircle2 className={cls} aria-hidden="true" />;
    case 'transit':
      return <Truck className={cls} aria-hidden="true" />;
    case 'pending':
      return <Clock className={cls} aria-hidden="true" />;
    case 'bad':
      return <XCircle className={cls} aria-hidden="true" />;
    case 'info':
      return <PackageCheck className={cls} aria-hidden="true" />;
    default:
      return <CircleDot className={cls} aria-hidden="true" />;
  }
};

export const StatusBadge: React.FC<{ status?: string; dot?: boolean; className?: string }> = ({
  status = 'Unknown',
  dot = true,
  className = '',
}) => {
  const cfg = STATUS_CONFIG_MAP[status] || { variant: 'slate' as BadgeVariant, kind: 'neutral' };
  return (
    <Badge
      variant={cfg.variant}
      dot={dot}
      icon={dot ? renderStatusIcon(cfg.kind) : undefined}
      className={className}
    >
      {status}
    </Badge>
  );
};

// ---- Spinner ----
interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}
export const Spinner: React.FC<SpinnerProps> = ({ size = 'md', className = '' }) => {
  const sizeMap = { sm: 'w-4 h-4', md: 'w-6 h-6', lg: 'w-8 h-8' };
  return (
    <svg
      className={`animate-spin text-[#2563EB] dark:text-blue-400 ${sizeMap[size]} ${className}`}
      fill="none"
      viewBox="0 0 24 24"
      aria-label="Loading"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
};

// ---- Skeleton Loaders ----
interface SkeletonProps {
  className?: string;
  lines?: number;
}
export const Skeleton: React.FC<SkeletonProps> = ({ className = '', lines }) => {
  if (lines) {
    return (
      <div className={`space-y-2 ${className}`}>
        {Array.from({ length: lines }).map((_, i) => (
          <div key={i} className={`skeleton h-3.5 ${i === lines - 1 ? 'w-2/3' : 'w-full'}`} />
        ))}
      </div>
    );
  }
  return <div className={`skeleton ${className}`} />;
};

export const KpiSkeletonGrid: React.FC<{ count?: number }> = ({ count = 4 }) => {
  const colsCls =
    count >= 6
      ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
      : count === 5
      ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
      : count === 3
      ? 'grid-cols-1 sm:grid-cols-3'
      : 'grid-cols-2 lg:grid-cols-4';
  return (
    <div className={`grid ${colsCls} gap-3`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="kpi-card space-y-2.5">
          <div className="skeleton h-3 w-24" />
          <div className="skeleton h-6 w-16" />
          <div className="skeleton h-3 w-28" />
        </div>
      ))}
    </div>
  );
};

export const TableSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="card p-4 space-y-3">
    <div className="flex justify-between gap-3">
      <div className="skeleton h-8 w-56" />
      <div className="skeleton h-8 w-32" />
    </div>
    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#24344D]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton h-9 w-full" />
      ))}
    </div>
  </div>
);

// ---- Card ----
interface CardProps {
  children: React.ReactNode;
  className?: string;
  padded?: boolean;
  onClick?: () => void;
  hover?: boolean;
}
export const Card: React.FC<CardProps> = ({ children, className = '', padded = false, onClick, hover }) => (
  <div
    className={`card ${padded ? 'p-4 sm:p-5' : ''} ${
      hover ? 'hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer' : ''
    } ${onClick ? 'cursor-pointer' : ''} ${className}`}
    onClick={onClick}
  >
    {children}
  </div>
);

// ---- Button ----
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'navy';
type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}
export const Button: React.FC<ButtonProps> = ({
  variant = 'primary', size = 'md', loading, leftIcon, rightIcon, children, className = '', disabled, type = 'button', ...props
}) => (
  <button
    type={type}
    className={`btn btn-${size} btn-${variant} ${className}`}
    disabled={disabled || loading}
    {...props}
  >
    {loading ? <Spinner size="sm" className="text-current opacity-85" /> : leftIcon}
    {children}
    {!loading && rightIcon}
  </button>
);

// ---- Input ----
interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helper?: string;
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
  dark?: boolean;
}
export const Input: React.FC<InputProps> = ({
  label, error, helper, leftIcon, rightElement, dark, className = '', id, required, ...props
}) => {
  const inputId = id || (label ? `inp-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="label">
          {label} {required && <span className="text-[#DC2626]" aria-hidden="true">*</span>}
        </label>
      )}
      <div className="relative">
        {leftIcon && (
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            {leftIcon}
          </div>
        )}
        <input
          id={inputId}
          required={required}
          aria-invalid={Boolean(error)}
          className={`${dark ? 'input-dark' : 'input'} ${leftIcon ? 'pl-9' : ''} ${rightElement ? 'pr-10' : ''} ${
            error ? 'border-[#DC2626] focus-visible:border-[#DC2626] focus-visible:ring-red-500/20' : ''
          } ${className}`}
          {...props}
        />
        {rightElement && (
          <div className="absolute inset-y-0 right-0 pr-2 flex items-center">
            {rightElement}
          </div>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-[#DC2626] dark:text-red-400 font-medium">{error}</p>}
      {helper && !error && <p className="mt-1 text-[11px] text-[#64748B] dark:text-slate-400">{helper}</p>}
    </div>
  );
};

// ---- Select ----
interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  helper?: string;
  dark?: boolean;
}
export const Select: React.FC<SelectProps> = ({ label, error, helper, dark, className = '', children, id, required, ...props }) => {
  const selectId = id || (label ? `sel-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={selectId} className="label">
          {label} {required && <span className="text-[#DC2626]" aria-hidden="true">*</span>}
        </label>
      )}
      <select
        id={selectId}
        required={required}
        aria-invalid={Boolean(error)}
        className={`${dark ? 'input-dark' : 'input'} ${error ? 'border-[#DC2626]' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="mt-1 text-xs text-[#DC2626] dark:text-red-400 font-medium">{error}</p>}
      {helper && !error && <p className="mt-1 text-[11px] text-[#64748B] dark:text-slate-400">{helper}</p>}
    </div>
  );
};

// ---- Textarea ----
interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helper?: string;
}
export const Textarea: React.FC<TextareaProps> = ({ label, error, helper, className = '', id, required, ...props }) => {
  const taId = id || (label ? `ta-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={taId} className="label">
          {label} {required && <span className="text-[#DC2626]" aria-hidden="true">*</span>}
        </label>
      )}
      <textarea
        id={taId}
        required={required}
        aria-invalid={Boolean(error)}
        className={`input min-h-[72px] py-2 ${error ? 'border-[#DC2626]' : ''} ${className}`}
        {...props}
      />
      {error && <p className="mt-1 text-xs text-[#DC2626] dark:text-red-400 font-medium">{error}</p>}
      {helper && !error && <p className="mt-1 text-[11px] text-[#64748B] dark:text-slate-400">{helper}</p>}
    </div>
  );
};

// ---- Breadcrumbs ----
export interface BreadcrumbItem {
  label: string;
  to?: string;
}
export const Breadcrumbs: React.FC<{ items: BreadcrumbItem[] }> = ({ items }) => (
  <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400 truncate">
    {items.map((item, idx) => {
      const isLast = idx === items.length - 1;
      return (
        <React.Fragment key={`${item.label}-${idx}`}>
          {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />}
          {item.to && !isLast ? (
            <Link to={item.to} className="hover:text-[#172033] dark:hover:text-white transition-colors truncate">
              {item.label}
            </Link>
          ) : (
            <span className={isLast ? 'font-semibold text-[#172033] dark:text-slate-100 truncate' : 'truncate'}>
              {item.label}
            </span>
          )}
        </React.Fragment>
      );
    })}
  </nav>
);

// ---- Modal ----
interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: React.ReactNode;
}
export const Modal: React.FC<ModalProps> = ({ open, onClose, title, subtitle, children, size = 'md', footer }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const sizeMap = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Dialog'}
    >
      <div className="absolute inset-0 bg-[#0B1220]/70 backdrop-blur-[1px]" onClick={onClose} />
      <div
        className={`relative bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] rounded-lg shadow-2xl w-full ${sizeMap[size]} max-h-[92dvh] overflow-hidden flex flex-col slide-up`}
      >
        {title && (
          <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] rounded-t-lg">
            <div className="min-w-0 pr-2">
              <h3 className="font-bold text-[#172033] dark:text-white text-sm truncate">{title}</h3>
              {subtitle && <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 line-clamp-2">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 text-[#172033] dark:text-slate-200">{children}</div>
        {footer && (
          <div className="px-4 sm:px-5 py-3 border-t border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] rounded-b-lg flex flex-wrap-reverse sm:flex-row items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

// ---- Empty State ----
interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}
export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center py-12 text-center px-4">
    {icon && (
      <div className="mb-3 p-3 bg-slate-100 dark:bg-[#17243A] rounded-lg text-[#64748B] dark:text-slate-400 border border-[#E2E8F0] dark:border-[#24344D]">
        {icon}
      </div>
    )}
    <h3 className="font-semibold text-[#172033] dark:text-slate-100 text-sm mb-1">{title}</h3>
    {description && <p className="text-xs text-[#64748B] dark:text-slate-400 max-w-sm mb-4">{description}</p>}
    {action}
  </div>
);

// ---- Page Header ----
interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  breadcrumb?: React.ReactNode;
}
export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, badge, action, breadcrumb }) => (
  <div className="page-header">
    <div className="min-w-0">
      {breadcrumb && <div className="mb-1 text-xs text-[#64748B] dark:text-slate-400">{breadcrumb}</div>}
      <div className="flex items-center gap-2 flex-wrap">
        <h1 className="page-title">{title}</h1>
        {badge}
      </div>
      {subtitle && <p className="page-subtitle">{subtitle}</p>}
    </div>
    {action && <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-start sm:justify-end">{action}</div>}
  </div>
);

// ---- KPI Card ----
interface KpiCardProps {
  label: string;
  value: string | number;
  sub?: string;
  icon?: React.ReactNode;
  trend?: { value: number; label?: string };
  color?: 'blue' | 'navy' | 'green' | 'amber' | 'red' | 'purple' | 'slate';
  onClick?: () => void;
}
export const KpiCard: React.FC<KpiCardProps> = ({ label, value, sub, icon, trend, color = 'navy', onClick }) => {
  const colorMap = {
    navy:   { icon: 'bg-slate-100 text-[#17243A] dark:bg-[#17243A] dark:text-slate-200',    border: 'border-t-[#17243A] dark:border-t-slate-400' },
    blue:   { icon: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-blue-400',      border: 'border-t-[#2563EB]' },
    green:  { icon: 'bg-emerald-50 text-[#16A34A] dark:bg-emerald-500/15 dark:text-emerald-400', border: 'border-t-[#16A34A]' },
    amber:  { icon: 'bg-amber-50 text-[#D97706] dark:bg-amber-500/15 dark:text-amber-400',   border: 'border-t-[#D97706]' },
    red:    { icon: 'bg-red-50 text-[#DC2626] dark:bg-red-500/15 dark:text-red-400',         border: 'border-t-[#DC2626]' },
    purple: { icon: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-400', border: 'border-t-indigo-600' },
    slate:  { icon: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',     border: 'border-t-slate-500' },
  };
  const c = colorMap[color];
  return (
    <div
      onClick={onClick}
      className={`kpi-card border-t-2 ${c.border} ${
        onClick ? 'cursor-pointer hover:border-slate-300 dark:hover:border-slate-600 transition-colors' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 uppercase tracking-wider truncate">{label}</p>
          <p className="text-xl font-bold text-[#172033] dark:text-white mt-1 tabular-nums">{value}</p>
          {sub && <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 truncate">{sub}</p>}
          {trend && (
            <div className={`flex items-center gap-1 mt-1 text-[11px] font-semibold ${trend.value >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
              {trend.value >= 0 ? '↑' : '↓'} {Math.abs(trend.value)}%
              {trend.label && <span className="text-[#64748B] dark:text-slate-400 font-normal">{trend.label}</span>}
            </div>
          )}
        </div>
        {icon && <div className={`p-2 rounded-md ${c.icon} shrink-0`}>{icon}</div>}
      </div>
    </div>
  );
};

// ---- Section ----
interface SectionProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}
export const Section: React.FC<SectionProps> = ({ title, subtitle, action, children, className = '' }) => (
  <section className={`card ${className}`}>
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 border-b border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] rounded-t-lg">
      <div className="min-w-0">
        <h2 className="font-bold text-[#172033] dark:text-white text-xs uppercase tracking-wider">{title}</h2>
        {subtitle && <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0 max-w-full overflow-x-auto">{action}</div>}
    </div>
    {children}
  </section>
);

// ---- Tooltip ----
interface TooltipProps {
  content: string;
  children: React.ReactNode;
}
export const Tooltip: React.FC<TooltipProps> = ({ content, children }) => (
  <div className="relative group inline-flex">
    {children}
    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2.5 py-1 bg-[#17243A] text-white text-[11px] rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 shadow-lg border border-slate-700">
      {content}
    </div>
  </div>
);

export { DataTable } from './DataTable';
export type { DataTableColumn } from './DataTable';
export { ConfirmDialog } from './ConfirmDialog';
export { ErrorBoundary } from './ErrorBoundary';
export { PartyCombobox, findExactParty, normalizePartyText } from './PartyCombobox';
