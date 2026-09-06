import { useState } from 'react';
import { Wrench, Download, Upload, RotateCcw, ChevronDown } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useEditorStore } from '../../store/useEditorStore';
import { EDITOR_JOINTS, jointLabel } from '../../data/editorJoints';
import { exportFormsJson, importFormsJson } from '../../lib/poseIO';
import { resolveStepPoses } from '../../lib/poseResolve';

const DEG = 180 / Math.PI;
const toDeg = (r: number) => Math.round(r * DEG * 10) / 10;
const toRad = (d: number) => d / DEG;

const AXES: { key: 0 | 1 | 2; label: string; color: string }[] = [
  { key: 0, label: 'X', color: 'text-red-400' },
  { key: 1, label: 'Y', color: 'text-emerald-400' },
  { key: 2, label: 'Z', color: 'text-blue-400' },
];

export const EditorPanel = () => {
  const mode = useEditorStore((s) => s.mode);
  const target = useEditorStore((s) => s.target);
  const setTarget = useEditorStore((s) => s.setTarget);
  const overrides = useEditorStore((s) => s.overrides);
  const smooth = useEditorStore((s) => s.smoothTransitions);
  const toggleSmooth = useEditorStore((s) => s.toggleSmooth);
  const setJoint = useEditorStore((s) => s.setJoint);
  const resetJoint = useEditorStore((s) => s.resetJoint);
  const resetStep = useEditorStore((s) => s.resetStep);
  const setMode = useEditorStore((s) => s.setMode);

  const currentForm = usePlayerStore((s) => s.currentForm);
  const currentStepIndex = usePlayerStore((s) => s.currentStepIndex);
  const goToStep = usePlayerStore((s) => s.goToStep);

  const [collapsed, setCollapsed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  if (mode !== 'edit') return null;

  const step = currentForm.steps[currentStepIndex];
  if (!step) return null;

  const key = `${currentForm.id}:${step.stepNumber}:${target}`;
  const entry = overrides[key];

  // Seed-on-first-edit: materialize the procedural pose into sliders so the
  // user tweaks the *look they see* instead of starting from zeros.
  const seedIfEmpty = () => {
    if (entry) return;
    const baked = resolveStepPoses(currentForm.id, step);
    const src = target === 'chamber' ? baked.chamber : baked.execution;
    useEditorStore.getState().setKeyframe({
      bones: src ? { ...src.bones } : {},
      rootPosition: [0, 0, 0],
      rootRotationY: 0,
    });
  };
  const seedAndSetJoint = (bone: string, axis: 0 | 1 | 2) => {
    seedIfEmpty();
    const cur = useEditorStore.getState().overrides[key]?.bones[bone]?.[axis] ?? 0;
    setJoint(bone, axis, cur + toRad(10));
  };
  const poseBones = EDITOR_JOINTS.filter((b) => entry?.bones[`mixamorig${b}`]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2500);
  };

  const handleExport = () => {
    const json = exportFormsJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'poses.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded poses.json');
  };

  const handleImport = (file: File) => {
    file.text().then((text) => {
      try {
        const n = importFormsJson(text);
        showToast(`Imported ${n} keyframe${n === 1 ? '' : 's'}`);
      } catch (e) {
        showToast(`Import failed: ${(e as Error).message}`);
      }
    });
  };

  const handleCopyFrom = () => {
    // Duplicate this keyframe into the step's other keyframe, then switch to editing that one
    if (!entry) {
      showToast('Nothing to copy — this keyframe has no edits yet');
      return;
    }
    const other = target === 'chamber' ? 'execution' : 'chamber';
    const otherKey = `${currentForm.id}:${step.stepNumber}:${other}`;
    useEditorStore.setState((s) => ({
      target: other,
      overrides: { ...s.overrides, [otherKey]: JSON.parse(JSON.stringify(entry)) },
    }));
    showToast(`Copied ${target} → ${other}. Now tweak the ${other} pose.`);
  };

  return (
    <div className="absolute top-20 right-3 z-40 w-[340px] max-h-[calc(100vh-200px)] flex flex-col rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-amber-500/40 shadow-2xl shadow-black/60 text-slate-200">
      {/* Panel header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-amber-400" />
          <span className="text-sm font-bold text-amber-300">Pose Editor</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">
            Step {step.stepNumber}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={toggleSmooth}
            title="Smooth transitions between poses"
            className={`px-2 py-1 rounded-lg text-[10px] font-semibold ${smooth ? 'bg-emerald-600/40 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}
          >
            {smooth ? 'Smooth' : 'Snap'}
          </button>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"
          >
            <ChevronDown className={`w-4 h-4 transition-transform ${collapsed ? '-rotate-90' : ''}`} />
          </button>
          <button
            onClick={() => setMode('train')}
            className="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            Done
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-3">
          {/* Step picker */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => goToStep(Math.max(0, currentStepIndex - 1))}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
            >
              ◀
            </button>
            <select
              value={currentStepIndex}
              onChange={(e) => goToStep(parseInt(e.target.value, 10))}
              className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs"
            >
              {currentForm.steps.map((s, i) => (
                <option key={s.stepNumber} value={i}>
                  {s.stepNumber}. {s.englishTitle}
                </option>
              ))}
            </select>
            <button
              onClick={() => goToStep(Math.min(currentForm.steps.length - 1, currentStepIndex + 1))}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
            >
              ▶
            </button>
          </div>

          {/* Chamber / Execution tabs */}
          <div className="flex rounded-xl bg-slate-950/70 p-1 border border-slate-800">
            {(['chamber', 'execution'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTarget(t)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${
                  target === t ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t} pose
              </button>
            ))}
          </div>

          {/* Active joints */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Active joints ({poseBones.length})
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={handleCopyFrom}
                  className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="Copy this pose into the other keyframe and switch to it"
                >
                  Copy → other
                </button>
                <button
                  onClick={resetStep}
                  className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-red-900/40 hover:bg-red-800/60 text-red-300"
                  title="Reset this keyframe to the current procedural pose"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>
            </div>

            {poseBones.length === 0 && (
              <p className="text-[11px] text-slate-500 italic py-1">
                No hand edits yet — this is the procedural pose. Add joints below to override.
              </p>
            )}

            {poseBones.map((bone) => {
              const full = `mixamorig${bone}`;
              const vals = entry?.bones[full] ?? [0, 0, 0];
              return (
                <div key={bone} className="mb-2 rounded-xl bg-slate-950/60 border border-slate-800 p-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-slate-300">{jointLabel(bone)}</span>
                    <button
                      onClick={() => resetJoint(full)}
                      className="text-[10px] text-slate-500 hover:text-red-400"
                    >
                      clear
                    </button>
                  </div>
                  {AXES.map((ax) => (
                    <div key={ax.label} className="flex items-center gap-2">
                      <span className={`w-4 text-[10px] font-black ${ax.color}`}>{ax.label}</span>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={0.5}
                        value={toDeg(vals[ax.key])}
                        onChange={(e) => setJoint(full, ax.key, toRad(parseFloat(e.target.value)))}
                        className="flex-1 accent-amber-500"
                      />
                      <span className="w-12 text-right text-[10px] font-mono text-slate-400">
                        {toDeg(vals[ax.key]).toFixed(1)}°
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}

            {/* Add joint */}
            <details className="text-xs">
              <summary className="cursor-pointer text-blue-400 font-semibold py-1">+ Add joint…</summary>
              <div className="flex flex-wrap gap-1 pt-1">
                {EDITOR_JOINTS.filter((b) => !poseBones.includes(b)).map((bone) => (
                  <button
                    key={bone}
                    onClick={() => seedAndSetJoint(`mixamorig${bone}`, 0)}
                    className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300"
                  >
                    {jointLabel(bone)}
                  </button>
                ))}
              </div>
            </details>
          </div>

          {/* Data IO */}
          <div className="flex items-center gap-2 pb-1">
            <button
              onClick={handleExport}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold hover:bg-emerald-600/50"
            >
              <Download className="w-3.5 h-3.5" /> Export poses.json
            </button>
            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600/30 border border-blue-500/40 text-blue-300 text-xs font-bold hover:bg-blue-600/50 cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Import
              <input
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImport(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {toast && (
            <div className="text-[11px] font-semibold text-emerald-300 bg-emerald-900/40 border border-emerald-700/50 rounded-lg px-2 py-1.5">
              {toast}
            </div>
          )}

          <p className="text-[10px] text-slate-500 leading-relaxed pb-2">
            Edits save automatically in this browser. Rotations are local joint
            angles composed on top of the model's bind pose. X = red (flex),
            Y = green (twist), Z = blue (spread).
          </p>
        </div>
      )}
    </div>
  );
};
