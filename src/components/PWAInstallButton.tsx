import { Download, MonitorDown } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="Install as Desktop Software"
        className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#1a2c4a] px-3 py-1.5 text-[11px] font-semibold text-[#c4f934] transition-colors hover:bg-white/15 whitespace-nowrap"
      >
        <MonitorDown className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden xl:inline">Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        title="Install as Desktop Software"
        aria-label="How to install as desktop software"
        className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#1a2c4a] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/15 hover:text-[#c4f934] whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden xl:inline">Install App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Install Software Guide"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-white">
            <h3 className="text-base font-bold text-[#0f1e36] dark:text-white">
              Install as System Software
            </h3>
            {isIOS ? (
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                1. Tap the <strong>Share</strong> button in Safari.<br />
                2. Tap <strong>Add to Home Screen</strong> to install offline.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <p>
                  <strong>Chrome / Edge (Desktop):</strong> Click the install icon in the address bar (or menu → <strong>Save and share → Install page as app</strong>) to get a standalone offline desktop window &amp; taskbar icon.
                </p>
                <p>
                  <strong>With Local MongoDB:</strong> Download the project ZIP, open{' '}
                  <code className="rounded bg-slate-100 px-1 font-mono text-[11px] text-[#0f1e36] dark:bg-slate-800 dark:text-[#c4f934]">
                    MONGODB_DESKTOP_SETUP.md
                  </code>
                  , and run <code className="rounded bg-slate-100 px-1 font-mono text-[11px] dark:bg-slate-800">server/mongo-server.mjs</code>.
                </p>
              </div>
            )}
            <div className="mt-5 flex flex-col gap-2">
              <a
                href="/svj-lasertech-project.zip"
                download="hr-ledger-project.zip"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-[#0f1e36] transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Project ZIP</span>
              </a>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full rounded-xl bg-[#0f1e36] py-2 text-xs font-semibold text-[#c4f934] hover:bg-[#1a2f52]"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
