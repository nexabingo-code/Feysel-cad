import React, { useEffect, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';

interface SplashScreenProps {
  onFinish: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onFinish }) => {
  const [progress, setProgress] = useState(18);
  const [fading, setFading] = useState(false);
  const skipTimerRef = React.useRef<number | null>(null);
  const finishedRef = React.useRef(false);

  const finishOnce = React.useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish();
  }, [onFinish]);

  const handleClose = React.useCallback(() => {
    if (finishedRef.current || skipTimerRef.current !== null) return;
    setFading(true);
    skipTimerRef.current = window.setTimeout(finishOnce, 180);
  }, [finishOnce]);

  useEffect(() => {
    const t1 = window.setTimeout(() => setProgress(52), 260);
    const t2 = window.setTimeout(() => setProgress(84), 640);
    const t3 = window.setTimeout(() => setProgress(100), 1020);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      if (skipTimerRef.current !== null) {
        window.clearTimeout(skipTimerRef.current);
      }
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleClose]);

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-[#14171C] text-slate-100 transition-opacity duration-200 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        backgroundImage:
          'linear-gradient(to right, rgba(59,130,246,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(59,130,246,0.06) 1px, transparent 1px)',
        backgroundSize: '36px 36px',
      }}
    >
      <div className="relative w-full max-w-lg mx-4 rounded-xl border border-[#2D333C] bg-[#1C2026]/95 shadow-2xl overflow-hidden">
        {/* Top accent strip */}
        <div className="h-1 w-full bg-gradient-to-r from-[#D93025] via-[#2563EB] to-[#38BDF8]" />

        <button
          type="button"
          onClick={handleClose}
          aria-label="Close splash screen"
          title="Close (Esc)"
          className="absolute top-3.5 right-3.5 p-1.5 text-slate-400 hover:text-white hover:bg-[#2A3038] rounded-md transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="px-9 py-10 flex flex-col items-start">
          {/* Geometric AutoCAD-inspired Mark */}
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-lg bg-gradient-to-br from-[#D93025] to-[#991B1B] shadow-lg flex items-center justify-center border border-white/15 shrink-0">
              <svg viewBox="0 0 32 32" className="w-9 h-9" fill="none">
                <path
                  d="M7 26L15 5H20L27 26H21.8L17.4 11.8L13 26H7Z"
                  fill="#FFFFFF"
                />
                <path
                  d="M11 20H21.5"
                  stroke="#FCA5A5"
                  strokeWidth="2.4"
                  strokeLinecap="square"
                />
                <rect x="6" y="25" width="4" height="2" fill="#38BDF8" />
                <rect x="22" y="25" width="5" height="2" fill="#38BDF8" />
              </svg>
            </div>

            <div>
              <div className="flex items-baseline gap-2.5">
                <h1 className="font-display text-3xl font-bold tracking-tight text-white">
                  FEYSEL CAD
                </h1>
                <span className="font-mono-tabular text-[11px] font-medium text-sky-400">
                  2026
                </span>
              </div>
              <p className="text-xs text-slate-400 tracking-wide mt-0.5">
                Structural Drafting · Bar Bending Schedule · Takeoff &amp; Estimating
              </p>
            </div>
          </div>

          {/* Loading line */}
          <div className="w-full mt-9 space-y-2">
            <div className="h-1 w-full bg-[#2A3038] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#2563EB] to-[#38BDF8] transition-all duration-300 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
              <span>
                {progress < 50
                  ? 'Initializing 2D CAD engine...'
                  : progress < 100
                  ? 'Loading grids, materials, BBS & estimating...'
                  : 'Ready — click Open Workspace or Close to begin'}
              </span>
              <span>{progress}%</span>
            </div>
          </div>

          {/* Close / Enter actions */}
          <div className="w-full mt-6 pt-4 border-t border-[#2A3038] flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              DWG · DXF · PDF · EC2 / BS 8666
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-[#252A32] hover:bg-[#303742] border border-[#38404C] rounded-md transition-colors"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md flex items-center gap-1.5 transition-colors"
              >
                <span>Open Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
