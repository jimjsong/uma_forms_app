import { Eye, ArrowLeft, ArrowRight, ArrowUp, FlipHorizontal, Footprints } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { CameraPreset } from '../../types';

export const CameraToolbar = () => {
  const cameraPreset = usePlayerStore((s) => s.cameraPreset);
  const setCameraPreset = usePlayerStore((s) => s.setCameraPreset);
  const isMirrorMode = usePlayerStore((s) => s.isMirrorMode);
  const toggleMirror = usePlayerStore((s) => s.toggleMirror);
  const showFootwork = usePlayerStore((s) => s.showFootwork);
  const toggleFootwork = usePlayerStore((s) => s.toggleFootwork);

  const presets: { id: CameraPreset; label: string; icon: typeof Eye }[] = [
    { id: 'front', label: 'Front', icon: Eye },
    { id: 'side-left', label: 'Left', icon: ArrowLeft },
    { id: 'side-right', label: 'Right', icon: ArrowRight },
    { id: 'top', label: 'Top', icon: ArrowUp }
  ];

  return (
    <div className="absolute top-16 right-4 sm:top-20 sm:right-6 z-20 flex flex-col gap-2 bg-slate-900/85 backdrop-blur-md p-1.5 rounded-2xl border border-slate-700/60 shadow-xl shadow-black/40">
      <div className="text-[10px] font-semibold tracking-wider uppercase text-slate-400 text-center px-1 pt-1">
        Camera
      </div>

      <div className="flex flex-col gap-1">
        {presets.map((p) => {
          const Icon = p.icon;
          const isActive = cameraPreset === p.id;
          return (
            <button
              key={p.id}
              onClick={() => setCameraPreset(p.id)}
              title={`${p.label} View`}
              className={`p-2 rounded-xl flex items-center justify-center transition-all ${
                isActive
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-500/30'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}
      </div>

      <div className="w-full h-px bg-slate-800 my-0.5" />

      {/* Mirror Mode Button */}
      <button
        onClick={toggleMirror}
        title="Mirror Mode (Follow along like a gym mirror)"
        className={`p-2 rounded-xl flex items-center justify-center transition-all ${
          isMirrorMode
            ? 'bg-amber-500 text-slate-950 font-bold shadow-md shadow-amber-500/30 ring-2 ring-amber-400/50'
            : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
        }`}
      >
        <FlipHorizontal className="w-4 h-4" />
      </button>

      {/* Footwork Grid Toggle */}
      <button
        onClick={toggleFootwork}
        title="Toggle Floor Footwork Lines"
        className={`p-2 rounded-xl flex items-center justify-center transition-all ${
          showFootwork
            ? 'bg-emerald-600 text-white shadow-md shadow-emerald-500/30'
            : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
        }`}
      >
        <Footprints className="w-4 h-4" />
      </button>
    </div>
  );
};
