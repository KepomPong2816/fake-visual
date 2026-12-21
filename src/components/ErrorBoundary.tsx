import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Download, FolderOpen, RefreshCw, AlertTriangle } from 'lucide-react';
import { getBridge } from '../services/bridge';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected renderer error',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    getBridge().reportRendererError({
      source: 'react-boundary',
      message: error?.message || 'Unexpected renderer error',
      stack: error?.stack,
      context: info?.componentStack ?? undefined,
    });
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#0B0E14] p-6 text-slate-200">
        <div className="w-full max-w-lg rounded-xl border border-rose-500/40 bg-[#121722] p-6 shadow-2xl">
          <div className="mb-3 flex items-center gap-2.5 text-rose-400">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h1 className="text-base font-semibold">Fake Visual Studio Encountered an Error</h1>
          </div>
          <p className="mb-3 text-xs text-slate-400">
            The crash details have been saved automatically to your local error log so you can share
            them when reporting an issue.
          </p>
          <pre className="mb-5 max-h-32 overflow-auto rounded-lg border border-[#1E2636] bg-[#0B0E14] p-3 font-mono text-[11px] text-rose-300">
            {this.state.message}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void getBridge().openLogsFolder()}
              className="flex items-center gap-1.5 rounded-lg border border-[#1E2636] bg-[#171D2B] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1E2636]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Open Logs Folder
            </button>
            <button
              type="button"
              onClick={() => void getBridge().exportErrorLog()}
              className="flex items-center gap-1.5 rounded-lg border border-[#1E2636] bg-[#171D2B] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1E2636]"
            >
              <Download className="h-3.5 w-3.5" />
              Save Error Log
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ml-auto flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload Studio
            </button>
          </div>
        </div>
      </div>
    );
  }
}
