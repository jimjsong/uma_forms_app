import { useState, useEffect } from 'react';
import { Download, HelpCircle, ChevronDown, Check, Activity, Sliders, ExternalLink } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { FORMS_CATALOG } from '../../data/poomsaeData';
import { UMA_SCHOOL_URL } from '../canvas/DojoBackWall';

export const Header = ({
  onOpenAudit,
  onOpenEditor,
}: {
  onOpenAudit?: () => void;
  onOpenEditor?: () => void;
}) => {
  const currentForm = usePlayerStore((s) => s.currentForm);
  const selectForm = usePlayerStore((s) => s.selectForm);

  const [showFormModal, setShowFormModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } else {
      alert('To install this app on your device:\n\n• On iOS (Safari): Tap the Share icon, then "Add to Home Screen".\n• On Android/Chrome: Tap the 3 dots menu, then "Install App".');
    }
  };

  return (
    <>
      <header className="absolute top-0 left-0 right-0 z-30 h-14 sm:h-16 px-4 sm:px-6 flex items-center justify-between bg-slate-950/80 backdrop-blur-md border-b border-slate-800/80">
        {/* Left: Brand & Form Title */}
        <div className="flex items-center gap-3">
          {/* Taegeuk Icon */}
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-red-600 to-blue-600 p-0.5 flex items-center justify-center shadow-md shadow-blue-500/20">
            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center font-black text-xs text-white">
              {currentForm.trigram}
            </div>
          </div>

          {/* Form Selector Dropdown Button */}
          <button
            onClick={() => setShowFormModal(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 transition-all text-left group"
          >
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-xs sm:text-sm font-bold text-white group-hover:text-blue-400 transition-colors">
                  {currentForm.name}
                </h1>
                <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
                  ({currentForm.koreanName})
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-400 transition-colors" />
              </div>
              <p className="text-[10px] text-slate-400 hidden xs:block">{currentForm.beltLevel}</p>
            </div>
          </button>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2">
          {/* Direct School Website Link */}
          <a
            href={UMA_SCHOOL_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Visit Universal Martial Arts (uma-musado.com)"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 text-slate-200 hover:text-white text-xs font-semibold transition-all"
          >
            <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
            <span className="hidden md:inline">uma-musado.com</span>
            <span className="md:hidden">UMA</span>
          </a>

          {/* Authoring Pose Editor Button */}
          {onOpenEditor && (
            <button
              onClick={onOpenEditor}
              title="3D Pose & Transition Authoring Editor (Shift+E)"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-300 text-xs font-semibold transition-all"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Editor</span>
            </button>
          )}

          {/* Diagnostic Audit Mode Button */}
          {onOpenAudit && (
            <button
              onClick={onOpenAudit}
              title="Character Diagnostic Audit (Shift+D)"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 text-xs font-semibold transition-all"
            >
              <Activity className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Audit</span>
            </button>
          )}

          {/* PWA Install Button */}
          <button
            onClick={handleInstall}
            title="Install App as Progressive Web App"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 text-xs font-semibold transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Install App</span>
          </button>

          {/* Help Button */}
          <button
            onClick={() => setShowHelpModal(true)}
            title="Guide & Keyboard Shortcuts"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 transition-all"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>
      </header>


      {/* Form Catalog Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-5 max-h-[85vh] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-white">Select Form</h2>
              <button
                onClick={() => setShowFormModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-2">
              {FORMS_CATALOG.map((f) => {
                const isSelected = f.id === currentForm.id;
                const isAvailable = f.steps.length > 0;
                return (
                  <div
                    key={f.id}
                    onClick={() => {
                      if (isAvailable) {
                        selectForm(f.id);
                        setShowFormModal(false);
                      }
                    }}
                    className={`p-3 rounded-2xl border transition-all flex items-center justify-between ${
                      isSelected
                        ? 'bg-blue-600/20 border-blue-500/60'
                        : isAvailable
                        ? 'bg-slate-800/50 hover:bg-slate-800 border-slate-700/60 cursor-pointer'
                        : 'bg-slate-950/40 border-slate-800/50 opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-lg font-black text-slate-300 w-6 text-center">
                        {f.trigram}
                      </span>
                      <div>
                        <div className="text-sm font-bold text-white">{f.name}</div>
                        <div className="text-xs text-slate-400">{f.beltLevel}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isAvailable ? (
                        <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                          {f.steps.length} Steps (Active)
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400">Coming Soon</span>
                      )}
                      {isSelected && <Check className="w-4 h-4 text-blue-400" />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}


      {/* Help Modal */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-6 shadow-2xl text-xs flex flex-col gap-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h2 className="text-base font-bold text-white">How to Use the 3D Trainer</h2>
              <button
                onClick={() => setShowHelpModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-slate-300">
              <div>
                <span className="font-bold text-blue-400 block mb-0.5">3D Camera Controls:</span>
                <p>• <strong>Rotate:</strong> Click/touch and drag to orbit 360° around the model.</p>
                <p>• <strong>Zoom:</strong> Scroll mouse wheel or pinch on mobile touchscreens.</p>
                <p>• <strong>Pan:</strong> Right-click and drag (or two-finger drag).</p>
              </div>

              <div>
                <span className="font-bold text-amber-400 block mb-0.5">Quick Camera Views:</span>
                <p>Use the camera toolbar on the right for instant <strong>Front</strong>, <strong>Side</strong>, or <strong>Top-Down</strong> floor pattern views.</p>
              </div>

              <div>
                <span className="font-bold text-emerald-400 block mb-0.5">Mirror Mode:</span>
                <p>Toggle Mirror Mode so you can practice facing the screen just like following an instructor in a dojang mirror!</p>
              </div>

              <div>
                <span className="font-bold text-purple-400 block mb-0.5">Keyboard Shortcuts:</span>
                <p>• <strong>Spacebar:</strong> Play / Pause</p>
                <p>• <strong>Left / Right Arrow:</strong> Previous / Next Step</p>
                <p>• <strong>M:</strong> Toggle Mirror Mode</p>
                <p>• <strong>L:</strong> Toggle Step Loop</p>
              </div>
            </div>

            <button
              onClick={() => setShowHelpModal(false)}
              className="mt-2 w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition-all"
            >
              Got it, let's train!
            </button>
          </div>
        </div>
      )}
    </>
  );
};
