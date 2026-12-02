import React from 'react';

// ---- Badge ----
export type BadgeVariant = 'blue' | 'navy' | 'green' | 'amber' | 'red' | 'slate' | 'purple' | 'cyan';

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
}

export const Badge: React.FC<BadgeProps> = ({ variant = 'slate', children, className = '', dot }) => {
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
      {dot && <span className={`status-dot status-dot-${dotVariant}`} />}
      {children}
    </span>
  );
};

// ---- Semantic Industrial Status Badge ----
const STATUS_VARIANT_MAP: Record<string, BadgeVariant> = {
  Available: 'green',
  'In Stock': 'green',
  Inspected: 'green',
  Completed: 'green',
  Delivered: 'green',
  Passed: 'green',
  OK: 'green',
  Received: 'blue',
  Returned: 'blue',
  Registered: 'navy',
  Allocated: 'purple',
  Dispatched: 'purple',
  'In Transit': 'purple',
  Partial: 'amber',
  'Partially Returned': 'amber',
  'Under Inspection': 'amber',
  'Under Repair': 'amber',
  Pending: 'amber',
  Rework: 'amber',
  Short: 'amber',
  Draft: 'slate',
  Retired: 'slate',
  Quarantined: 'red',
  Rejected: 'red',
  Damaged: 'red',
  Lost: 'red',
  Cancelled: 'red',
};

export const StatusBadge: React.FC<{ status?: string; dot?: boolean; className?: string }> = ({
  status = 'Unknown',
  dot = true,
  className = '',
}) => {
  const variant = STATUS_VARIANT_MAP[status] || 'slate';
  return (
    <Badge variant={variant} dot={dot} className={className}>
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
    <svg className={`animate-spin text-[#0F172A] ${sizeMap[size]} ${className}`} fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
};

// ---- Skeleton ----
interface SkeletonProps {
  className?: string;
  lines?: number;
}
export const Skeleton: React.FC<SkeletonProps> = ({ className = '', lines }) => {
  if (lines) {
    return (
      <div className={`space-y-2 ${className}`}>
        {Array.from({ length: lines }).map((_, i) => (
          <div key={i} className={`skeleton h-4 ${i === lines - 1 ? 'w-3/4' : 'w-full'}`} />
        ))}
      </div>
    );
  }
  return <div className={`skeleton ${className}`} />;
};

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
    className={`card ${padded ? 'p-5' : ''} ${hover ? 'hover:shadow-card-md hover:border-slate-300 transition-all duration-150 cursor-pointer' : ''} ${onClick ? 'cursor-pointer' : ''} ${className}`}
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
  variant = 'primary', size = 'md', loading, leftIcon, rightIcon, children, className = '', disabled, ...props
}) => (
  <button
    className={`btn btn-${size} btn-${variant} ${className}`}
    disabled={disabled || loading}
    {...props}
  >
    {loading ? <Spinner size="sm" className="text-current opacity-80" /> : leftIcon}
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
export const Input: React.FC<InputProps> = ({ label, error, helper, leftIcon, rightElement, dark, className = '', ...props }) => (
  <div className="w-full">
    {label && <label className="label">{label}</label>}
    <div className="relative">
      {leftIcon && (
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
          {leftIcon}
        </div>
      )}
      <input
        className={`${dark ? 'input-dark' : 'input'} ${leftIcon ? 'pl-9' : ''} ${rightElement ? 'pr-10' : ''} ${error ? 'border-red-500 focus:border-red-600 focus:ring-red-500/20' : ''} ${className}`}
        {...props}
      />
      {rightElement && (
        <div className="absolute inset-y-0 right-0 pr-2 flex items-center">
          {rightElement}
        </div>
      )}
    </div>
    {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    {helper && !error && <p className="mt-1 text-xs text-slate-400">{helper}</p>}
  </div>
);

// ---- Select ----
interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  dark?: boolean;
}
export const Select: React.FC<SelectProps> = ({ label, error, dark, className = '', children, ...props }) => (
  <div className="w-full">
    {label && <label className="label">{label}</label>}
    <select
      className={`${dark ? 'input-dark' : 'input'} ${error ? 'border-red-500' : ''} ${className}`}
      {...props}
    >
      {children}
    </select>
    {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
  </div>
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
  if (!open) return null;
  const sizeMap = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 fade-in">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-[1px]" onClick={onClose} />
      <div className={`relative bg-white border border-slate-200 rounded-xl shadow-2xl w-full ${sizeMap[size]} max-h-[90vh] flex flex-col slide-up`}>
        {title && (
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 rounded-t-xl">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">{title}</h3>
              {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 transition-colors">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/60 rounded-b-xl flex items-center justify-end gap-2">{footer}</div>}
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
  <div className="flex flex-col items-center justify-center py-14 text-center px-4">
    {icon && <div className="mb-3 p-3.5 bg-slate-100 rounded-xl text-slate-400 border border-slate-200">{icon}</div>}
    <h3 className="font-semibold text-slate-800 text-sm mb-1">{title}</h3>
    {description && <p className="text-xs text-slate-500 max-w-xs mb-4">{description}</p>}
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
    <div>
      {breadcrumb && <div className="mb-1">{breadcrumb}</div>}
      <div className="flex items-center gap-2 flex-wrap">
        <h1 className="page-title">{title}</h1>
        {badge}
      </div>
      {subtitle && <p className="page-subtitle">{subtitle}</p>}
    </div>
    {action && <div className="flex flex-wrap items-center gap-2 shrink-0">{action}</div>}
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
    navy:   { icon: 'bg-slate-100 text-[#0F172A]',    border: 'border-t-[#0F172A]' },
    blue:   { icon: 'bg-sky-50 text-sky-700',         border: 'border-t-sky-600' },
    green:  { icon: 'bg-emerald-50 text-emerald-700', border: 'border-t-emerald-600' },
    amber:  { icon: 'bg-amber-50 text-amber-700',     border: 'border-t-amber-500' },
    red:    { icon: 'bg-red-50 text-red-700',         border: 'border-t-red-600' },
    purple: { icon: 'bg-indigo-50 text-indigo-700',   border: 'border-t-indigo-600' },
    slate:  { icon: 'bg-slate-100 text-slate-700',    border: 'border-t-slate-500' },
  };
  const c = colorMap[color];
  return (
    <div
      onClick={onClick}
      className={`kpi-card border-t-2 ${c.border} ${onClick ? 'cursor-pointer hover:border-slate-300 hover:shadow-card-md transition-all' : ''}`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">{label}</p>
          <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{value}</p>
          {sub && <p className="text-[11px] text-slate-500 mt-0.5 truncate">{sub}</p>}
          {trend && (
            <div className={`flex items-center gap-1 mt-1 text-[11px] font-semibold ${trend.value >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              {trend.value >= 0 ? '↑' : '↓'} {Math.abs(trend.value)}%
              {trend.label && <span className="text-slate-400 font-normal">{trend.label}</span>}
            </div>
          )}
        </div>
        {icon && <div className={`p-2 rounded-lg ${c.icon} shrink-0`}>{icon}</div>}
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
  <div className={`card ${className}`}>
    <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-slate-200">
      <div>
        <h2 className="font-bold text-slate-900 text-xs uppercase tracking-wider">{title}</h2>
        {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
    {children}
  </div>
);

// ---- Tooltip ----
interface TooltipProps {
  content: string;
  children: React.ReactNode;
}
export const Tooltip: React.FC<TooltipProps> = ({ content, children }) => (
  <div className="relative group inline-flex">
    {children}
    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2.5 py-1.5 bg-[#0F172A] text-white text-xs rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 shadow-xl">
      {content}
      <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-[#0F172A]" />
    </div>
  </div>
);

export { DataTable } from './DataTable';
export type { DataTableColumn } from './DataTable';
export { ConfirmDialog } from './ConfirmDialog';
