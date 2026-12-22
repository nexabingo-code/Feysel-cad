import React from 'react';
import { AlertTriangle, Download, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  handleExportBackup = () => {
    try {
      const savedProjectsRaw = window.localStorage.getItem('feysel_cad_saved_projects_v1');
      const openTakeoffRaw = window.localStorage.getItem('feysel_cad_opentakeoff_state_v1');
      const etabsRaw = window.localStorage.getItem('feysel_cad_etabs_library_v1');
      const paymentMetaRaw = window.localStorage.getItem('feysel_cad_payment_meta_v1');
      if (!savedProjectsRaw && !openTakeoffRaw && !etabsRaw && !paymentMetaRaw) return;
      const payload = {
        format: 'feysel-cad-recovery-backup',
        exportedAt: new Date().toISOString(),
        savedProjects: savedProjectsRaw ? JSON.parse(savedProjectsRaw) : null,
        estimateWorkspace: openTakeoffRaw ? JSON.parse(openTakeoffRaw) : null,
        etabsLibrary: etabsRaw ? JSON.parse(etabsRaw) : null,
        paymentMeta: paymentMetaRaw ? JSON.parse(paymentMetaRaw) : null,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `feysel-cad-recovery-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Ignore storage access failures in restricted environments
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const hasSavedBackup = (() => {
      try {
        return Boolean(
          window.localStorage.getItem('feysel_cad_saved_projects_v1') ||
            window.localStorage.getItem('feysel_cad_opentakeoff_state_v1') ||
            window.localStorage.getItem('feysel_cad_etabs_library_v1') ||
            window.localStorage.getItem('feysel_cad_payment_meta_v1')
        );
      } catch {
        return false;
      }
    })();

    return (
      <div
        className="min-h-screen w-screen bg-[#14171C] text-slate-100 flex items-center justify-center p-6"
        role="alert"
      >
        <div className="max-w-md w-full bg-[#1C2026] border border-[#2D333C] rounded-xl shadow-2xl overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-[#D93025] via-[#2563EB] to-[#38BDF8]" />
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-base font-bold text-white">
                  Workspace Recovery
                </h1>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  FEYSEL CAD encountered an unexpected runtime error. You can download a recovery backup, try resuming, or reload the workspace.
                </p>
              </div>
            </div>

            <div className="p-2.5 bg-[#14171C] border border-[#2A3038] rounded-md text-[11px] font-mono-tabular text-slate-300 break-words">
              {this.state.errorMessage}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
              {hasSavedBackup && (
                <button
                  type="button"
                  onClick={this.handleExportBackup}
                  className="px-3 py-1.5 text-xs font-medium bg-[#252A32] hover:bg-[#2F3640] text-slate-200 border border-[#38404C] rounded-md flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Backup</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="px-3 py-1.5 text-xs font-medium bg-[#252A32] hover:bg-[#2F3640] text-slate-200 border border-[#38404C] rounded-md transition-colors"
              >
                Try Resume
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-md flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reload Workspace</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
