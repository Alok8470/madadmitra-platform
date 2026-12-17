import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Home, RefreshCw } from 'lucide-react';
import { reportClientError } from '../utils/telemetry';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  onResetToHome?: () => void;
  resetKeys?: unknown[];
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
  showDetails: boolean;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    errorStack: '',
    showDetails: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  public componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (!this.state.hasError) return;
    const prevKeys = prevProps.resetKeys || [];
    const nextKeys = this.props.resetKeys || [];
    const changed =
      prevKeys.length !== nextKeys.length ||
      prevKeys.some((val, idx) => !Object.is(val, nextKeys[idx]));
    if (changed) {
      this.setState({ hasError: false, errorMessage: '', errorStack: '', showDetails: false });
    }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('MadadMitra ErrorBoundary caught error:', error, errorInfo);
    reportClientError(error, 'error_boundary', this.props.fallbackTitle);
    this.setState({
      errorStack: errorInfo?.componentStack || error?.stack || '',
    });
  }

  private handleReload = () => {
    this.setState({ hasError: false, errorMessage: '', errorStack: '', showDetails: false });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  private handleBackHome = () => {
    this.setState({ hasError: false, errorMessage: '', errorStack: '', showDetails: false });
    if (this.props.onResetToHome) {
      this.props.onResetToHome();
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.pushState(null, '', '/');
      }
    } else if (typeof window !== 'undefined') {
      window.location.href = '/';
    }
  };

  private isDebugVisible(): boolean {
    return Boolean(import.meta.env?.DEV);
  }

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const canShowDebug = this.isDebugVisible();

    return (
      <div className="min-h-[65vh] flex items-center justify-center px-4 py-12 bg-slate-50">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 text-center shadow-lg space-y-4">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-600 border border-rose-200">
            <AlertTriangle className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-black text-slate-900">
              {this.props.fallbackTitle || 'Something went wrong on this screen'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              We hit an unexpected issue displaying this page. Your account and bookings remain safe.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="btn-primary flex-1 py-2.5 px-4 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Reload Page</span>
            </button>
            <button
              type="button"
              onClick={this.handleBackHome}
              className="btn-secondary flex-1 py-2.5 px-4 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Home className="h-4 w-4" />
              <span>Go to Home</span>
            </button>
          </div>

          {canShowDebug && (this.isDebugVisible() || this.state.showDetails) && (
            <div className="pt-2 text-left">
              <button
                type="button"
                onClick={() => this.setState((s) => ({ showDetails: !s.showDetails }))}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                <span>Technical details</span>
                {this.state.showDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {(this.state.showDetails || this.isDebugVisible()) && (
                <pre className="mt-2 max-h-40 overflow-auto rounded-xl bg-slate-900 p-3 text-[10px] font-mono text-rose-200 whitespace-pre-wrap break-words">
                  {this.state.errorMessage}
                  {this.state.errorStack ? `\n${this.state.errorStack}` : ''}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
}
