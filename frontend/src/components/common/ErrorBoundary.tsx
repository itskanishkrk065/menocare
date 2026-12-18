import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught React component error:', error, errorInfo);
  }

  private handleReset = () => {
    localStorage.removeItem('menocare_token');
    localStorage.removeItem('menocare_user');
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen mc-canvas-bg flex items-center justify-center p-4">
          <div className="mc-studio-card p-8 max-w-md w-full text-center space-y-4">
            <div className="w-12 h-12 bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)] rounded-full flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-serif font-semibold text-[var(--text-primary)]">
              Something unexpected happened
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              We encountered an issue displaying this page. Reloading will safely refresh your view without losing saved information.
            </p>
            {this.state.error?.message && (
              <div className="bg-[var(--surface-tint)] rounded-xl p-3 text-xs font-mono text-[var(--text-secondary)] text-left overflow-auto max-h-32 border border-[var(--border-hairline)]">
                {this.state.error.message}
              </div>
            )}
            <div className="flex gap-3 justify-center pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mc-press px-4 py-2.5 bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] rounded-full text-xs font-semibold border border-[var(--border-subtle)] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleReset}
                className="mc-press px-4 py-2.5 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Session
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
