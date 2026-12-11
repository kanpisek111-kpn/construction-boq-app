import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิดในระบบ'
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  handleEmergencyExport = () => {
    try {
      const dump = {
        exportedAt: new Date().toISOString(),
        source: 'thai_boq_emergency_dump',
        projects: JSON.parse(localStorage.getItem('thai_boq_projects_list_v1') || '[]'),
        priceBook: JSON.parse(localStorage.getItem('thai_boq_price_book_v1') || 'null'),
        activeProjectId: localStorage.getItem('thai_boq_active_project_id_v1') || ''
      };
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ThaiBOQ_EmergencyBackup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Emergency export failed:', err);
    }
  };

  handleResetDraftAndReload = () => {
    try {
      window.sessionStorage.removeItem('thai_boq_active_draft_v1');
    } catch {}
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 font-sans">
          <div className="max-w-lg w-full bg-slate-900 border border-rose-500/40 rounded-2xl p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                <span className="material-symbols-outlined text-2xl">warning</span>
              </div>
              <div>
                <h1 className="text-base font-bold text-white">ระบบพบข้อผิดพลาดชั่วคราว</h1>
                <p className="text-xs text-slate-400">
                  ข้อมูลโครงการของคุณยังถูกเก็บไว้อย่างปลอดภัยในเครื่อง
                </p>
              </div>
            </div>

            {this.state.errorMessage && (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs font-mono text-rose-300 break-words">
                {this.state.errorMessage}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <span className="material-symbols-outlined text-base">refresh</span>
                โหลดหน้าเว็บใหม่
              </button>
              <button
                type="button"
                onClick={this.handleEmergencyExport}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <span className="material-symbols-outlined text-base">cloud_download</span>
                สำรองข้อมูลฉุกเฉิน
              </button>
            </div>

            <button
              type="button"
              onClick={this.handleResetDraftAndReload}
              className="text-[11px] text-slate-400 hover:text-amber-300 underline text-center transition"
            >
              ล้างแคช Draft ชั่วคราวแล้วเปิดใหม่ (ไม่ลบโครงการที่บันทึกไว้)
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
