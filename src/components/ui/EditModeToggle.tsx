import { Wrench } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';

/** Floating Train/Edit mode switch, bottom-right above the playback bar. */
export const EditModeToggle = () => {
  const mode = useEditorStore((s) => s.mode);
  const toggleMode = useEditorStore((s) => s.toggleMode);

  return (
    <button
      onClick={toggleMode}
      title="Toggle Pose Editor (E)"
      className={`absolute bottom-28 right-4 z-40 flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all shadow-lg ${
        mode === 'edit'
          ? 'bg-amber-500 text-slate-950 shadow-amber-500/30'
          : 'bg-slate-900/90 text-slate-300 border border-slate-700/80 hover:text-white'
      }`}
    >
      <Wrench className="w-3.5 h-3.5" />
      {mode === 'edit' ? 'Editing — Back to Train' : 'Edit Poses (E)'}
    </button>
  );
};
