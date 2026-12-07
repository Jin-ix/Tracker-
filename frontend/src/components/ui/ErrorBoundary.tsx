import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'An unexpected error occurred while rendering this view.';
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('Module render error caught by ErrorBoundary:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="card p-6 border-l-4 border-l-red-600 max-w-2xl mx-auto my-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-400/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-[#DC2626] dark:text-red-400" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-sm font-bold text-[#172033] dark:text-white">
                {this.props.fallbackTitle || 'Failed to render this module'}
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-300 break-words">
                {this.state.message}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <button type="button" onClick={this.handleReset} className="btn btn-md btn-secondary">
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry View</span>
            </button>
            <button type="button" onClick={() => window.location.reload()} className="btn btn-md btn-primary">
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
