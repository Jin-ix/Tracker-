import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  title: string;
  message?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (title: string, message?: string, variant?: ToastVariant) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  success: () => {},
  error: () => {},
  warning: () => {},
  info: () => {},
});

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((title: string, message?: string, variant: ToastVariant = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, message, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      showToast,
      success: (t, m) => showToast(t, m, 'success'),
      error: (t, m) => showToast(t, m, 'error'),
      warning: (t, m) => showToast(t, m, 'warning'),
      info: (t, m) => showToast(t, m, 'info'),
    }),
    [showToast]
  );

  const styles: Record<ToastVariant, string> = {
    success: 'bg-white dark:bg-[#111C2E] border-[#E2E8F0] dark:border-[#24344D] border-l-4 border-l-[#16A34A] text-[#172033] dark:text-slate-100',
    error: 'bg-white dark:bg-[#111C2E] border-[#E2E8F0] dark:border-[#24344D] border-l-4 border-l-[#DC2626] text-[#172033] dark:text-slate-100',
    warning: 'bg-white dark:bg-[#111C2E] border-[#E2E8F0] dark:border-[#24344D] border-l-4 border-l-[#D97706] text-[#172033] dark:text-slate-100',
    info: 'bg-white dark:bg-[#111C2E] border-[#E2E8F0] dark:border-[#24344D] border-l-4 border-l-[#2563EB] text-[#172033] dark:text-slate-100',
  };

  const icons: Record<ToastVariant, React.ReactNode> = {
    success: <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />,
    error: <XCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />,
    warning: <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />,
    info: <Info className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />,
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto border rounded-lg shadow-lg p-3.5 flex items-start gap-2.5 fade-in ${styles[t.variant]}`}
          >
            {icons[t.variant]}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-[#172033] dark:text-white">{t.title}</p>
              {t.message && <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 leading-snug">{t.message}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-0.5 rounded"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => useContext(ToastContext);
