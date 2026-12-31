import { useState, useRef, useEffect, useMemo, Suspense } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import type { OrbitControls as OrbitControlsType } from 'three-stdlib';
import * as THREE from 'three';
import {
  extractStandardBones,
  captureRestPose,
  cloneModelWithIsolatedMaterials,
  type StandardBoneName,
} from '../../animation/rigAdapter';
import {
  CANONICAL_POSES,
  CANONICAL_STANCES,
  CANONICAL_HAND_SHAPES,
  CANONICAL_TECHNIQUES,
} from '../../data/canonical/canonicalData';
import type { Pose, LimbSide, Quat } from '../../domain/types';
import { validatePose } from '../../domain/validate';
import {
  Undo2,
  Redo2,
  Copy,
  Download,
  ArrowLeft,
  Sliders,
  Sparkles,
} from 'lucide-react';

// Euler angles helper in degrees -> Quat [x, y, z, w]
function eulerDegToQuat(pitchX: number, yawY: number, rollZ: number): Quat {
  const euler = new THREE.Euler(
    (pitchX * Math.PI) / 180,
    (yawY * Math.PI) / 180,
    (rollZ * Math.PI) / 180,
    'XYZ'
  );
  const q = new THREE.Quaternion().setFromEuler(euler);
  return [q.x, q.y, q.z, q.w];
}

function quatToEulerDeg(q: Quat): [number, number, number] {
  const threeQ = new THREE.Quaternion(q[0], q[1], q[2], q[3]);
  const euler = new THREE.Euler().setFromQuaternion(threeQ, 'XYZ');
  return [
    Math.round((euler.x * 180) / Math.PI),
    Math.round((euler.y * 180) / Math.PI),
    Math.round((euler.z * 180) / Math.PI),
  ];
}

// ── 3D Scene Inside Editor ───────────────────────────────────────────────────
function EditorAvatar({
  currentPose,
}: {
  currentPose: Pose;
}) {
  const gltf = useGLTF(`${import.meta.env.BASE_URL}models/sensei.glb`);

  const clonedScene = useMemo(() => {
    return cloneModelWithIsolatedMaterials(gltf.scene);
  }, [gltf.scene]);

  const bonesMap = useMemo(() => {
    return extractStandardBones(clonedScene);
  }, [clonedScene]);

  const restQuats = useMemo(() => {
    return captureRestPose(bonesMap);
  }, [bonesMap]);

  // Apply pose updates to rig
  useEffect(() => {
    // Reset to rest first
    bonesMap.forEach((bone, name) => {
      const restQ = restQuats.get(name);
      if (restQ) bone.quaternion.copy(restQ);
    });

    // Apply rotations from pose definition
    for (const [boneNameStr, quat] of Object.entries(currentPose.boneRotations)) {
      const bone = bonesMap.get(boneNameStr as StandardBoneName);
      if (bone) {
        bone.quaternion.set(quat[0], quat[1], quat[2], quat[3]);
      }
    }
  }, [currentPose, bonesMap, restQuats]);

  return (
    <group position={currentPose.pelvisPosition}>
      <primitive object={clonedScene} />
    </group>
  );
}

function EditorCameraControls() {
  const controlsRef = useRef<OrbitControlsType>(null);

  useFrame(() => {
    if (controlsRef.current) {
      controlsRef.current.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.08}
      minDistance={0.5}
      maxDistance={6.0}
    />
  );
}

// ── Main Pose Editor Component ───────────────────────────────────────────────
export function PoseEditor({ onExit }: { onExit?: () => void }) {
  // Available Poses Library
  const [poses, setPoses] = useState<Record<string, Pose>>(() => ({ ...CANONICAL_POSES }));
  const [selectedPoseId, setSelectedPoseId] = useState<string>('pose_left_stance_right_punch');

  // History stack for Undo/Redo
  const [history, setHistory] = useState<Pose[]>([]);
  const [future, setFuture] = useState<Pose[]>([]);

  const activePose = poses[selectedPoseId] || Object.values(poses)[0];

  // Update active pose with history push
  const updateActivePose = (updated: Pose) => {
    setHistory((prev) => [...prev.slice(-20), activePose]);
    setFuture([]);
    // Automatically mark as needsReview when modified
    const withReviewTag = {
      ...updated,
      reviewStatus: 'needsReview' as const,
      version: updated.version + 1,
    };
    setPoses((prev) => ({ ...prev, [selectedPoseId]: withReviewTag }));
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setFuture((f) => [activePose, ...f]);
    setHistory((h) => h.slice(0, -1));
    setPoses((p) => ({ ...p, [selectedPoseId]: prev }));
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setHistory((h) => [...h, activePose]);
    setFuture((f) => f.slice(1));
    setPoses((p) => ({ ...p, [selectedPoseId]: next }));
  };

  const handleDuplicate = () => {
    const newId = `${activePose.id}_copy_${Date.now().toString().slice(-4)}`;
    const duplicated: Pose = {
      ...activePose,
      id: newId,
      version: 1,
      reviewStatus: 'draft',
      reviewerNotes: `Draft duplicated from ${activePose.id}`,
    };
    setPoses((prev) => ({ ...prev, [newId]: duplicated }));
    setSelectedPoseId(newId);
  };

  // Joint angle helper for UI sliders
  const getJointEuler = (boneName: StandardBoneName): [number, number, number] => {
    const quat = activePose.boneRotations[boneName];
    if (!quat) return [0, 0, 0];
    return quatToEulerDeg(quat);
  };

  const setJointEuler = (boneName: StandardBoneName, axisIndex: 0 | 1 | 2, valDeg: number) => {
    const current = getJointEuler(boneName);
    current[axisIndex] = valDeg;
    const newQuat = eulerDegToQuat(current[0], current[1], current[2]);
    updateActivePose({
      ...activePose,
      boneRotations: {
        ...activePose.boneRotations,
        [boneName]: newQuat,
      },
    });
  };

  // Validation
  const validationErrors = useMemo(() => {
    return validatePose(activePose);
  }, [activePose]);

  // Export JSON
  const handleExportJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(activePose, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `${activePose.id}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans text-slate-100 select-none flex">
      {/* ── Left Sidebar: Hierarchy & Pose Parameters ────────────────────────── */}
      <aside className="w-96 h-full bg-slate-900/95 backdrop-blur-md border-r border-slate-800 flex flex-col z-20 overflow-y-auto p-4 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-amber-400" />
            <h1 className="font-bold text-sm tracking-wide text-white">Pose & Transition Editor</h1>
          </div>
          {onExit && (
            <button
              onClick={onExit}
              className="flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
        </div>

        {/* Toolbar: Undo, Redo, Duplicate, Save, Export */}
        <div className="flex items-center justify-between gap-1.5 bg-slate-950/60 p-1.5 rounded-xl border border-slate-800">
          <div className="flex items-center gap-1">
            <button
              onClick={handleUndo}
              disabled={history.length === 0}
              className="p-1.5 rounded hover:bg-slate-800 disabled:opacity-30 text-slate-300"
              title="Undo"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={future.length === 0}
              className="p-1.5 rounded hover:bg-slate-800 disabled:opacity-30 text-slate-300"
              title="Redo"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={handleDuplicate}
              className="flex items-center gap-1 text-xs px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
              title="Duplicate current pose"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Duplicate</span>
            </button>
            <button
              onClick={handleExportJSON}
              className="flex items-center gap-1 text-xs px-2 py-1 rounded bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 border border-indigo-500/40"
              title="Export Pose JSON"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
          </div>
        </div>

        {/* Pose Selection */}
        <section className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Active Pose Definition
          </label>
          <select
            value={selectedPoseId}
            onChange={(e) => setSelectedPoseId(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
          >
            {Object.keys(poses).map((pid) => (
              <option key={pid} value={pid}>
                {pid} (v{poses[pid].version})
              </option>
            ))}
          </select>
        </section>

        {/* Decoupled Sides: Stance Lead vs Acting Limb */}
        <section className="space-y-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
          <h2 className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Decoupled Mechanics</span>
          </h2>

          {/* Stance & Lead Foot */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Stance</label>
              <select
                value={activePose.stanceId}
                onChange={(e) => updateActivePose({ ...activePose, stanceId: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs"
              >
                {CANONICAL_STANCES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Stance Lead Foot</label>
              <select
                value={activePose.stanceLead}
                onChange={(e) => updateActivePose({ ...activePose, stanceLead: e.target.value as LimbSide })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs"
              >
                <option value="left">Left Forward</option>
                <option value="right">Right Forward</option>
                <option value="neutral">Neutral / Parallel</option>
              </select>
            </div>
          </div>

          {/* Technique & Striking Side */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Technique</label>
              <select
                value={activePose.techniqueId}
                onChange={(e) => updateActivePose({ ...activePose, techniqueId: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs"
              >
                {CANONICAL_TECHNIQUES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Striking/Acting Side</label>
              <select
                value={activePose.techniqueSide}
                onChange={(e) => updateActivePose({ ...activePose, techniqueSide: e.target.value as LimbSide })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-semibold text-amber-200"
              >
                <option value="left">Left Side</option>
                <option value="right">Right Side</option>
                <option value="neutral">Both / Neutral</option>
              </select>
            </div>
          </div>

          {/* Hand Shapes */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Left Hand Shape</label>
              <select
                value={activePose.leftHandShapeId}
                onChange={(e) => updateActivePose({ ...activePose, leftHandShapeId: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs"
              >
                {CANONICAL_HAND_SHAPES.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Right Hand Shape</label>
              <select
                value={activePose.rightHandShapeId}
                onChange={(e) => updateActivePose({ ...activePose, rightHandShapeId: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs"
              >
                {CANONICAL_HAND_SHAPES.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Pelvis Height / Stance Sink */}
        <section className="space-y-1.5 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">Pelvis Height (m):</span>
            <span className="font-mono text-amber-300 font-bold">{activePose.pelvisPosition[1].toFixed(2)} m</span>
          </div>
          <input
            type="range"
            min="0.6"
            max="1.1"
            step="0.01"
            value={activePose.pelvisPosition[1]}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              updateActivePose({
                ...activePose,
                pelvisPosition: [activePose.pelvisPosition[0], val, activePose.pelvisPosition[2]],
              });
            }}
            className="w-full accent-amber-500"
          />
        </section>

        {/* Joint Sliders: Right Arm / Striking Limb */}
        <section className="space-y-2 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
          <h2 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
            Right Arm (Striking Limb)
          </h2>

          {/* Right Arm Shoulder Pitch */}
          <div>
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Arm Elevation (Pitch):</span>
              <span className="font-mono text-slate-200">{getJointEuler('RightArm')[0]}°</span>
            </div>
            <input
              type="range"
              min="-180"
              max="90"
              value={getJointEuler('RightArm')[0]}
              onChange={(e) => setJointEuler('RightArm', 0, parseInt(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>

          {/* Right ForeArm Pronation/Supination */}
          <div>
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Forearm Twist (Pronation):</span>
              <span className="font-mono text-slate-200">{getJointEuler('RightForeArm')[1]}°</span>
            </div>
            <input
              type="range"
              min="-90"
              max="180"
              value={getJointEuler('RightForeArm')[1]}
              onChange={(e) => setJointEuler('RightForeArm', 1, parseInt(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>
        </section>

        {/* Joint Sliders: Left Arm / Chamber */}
        <section className="space-y-2 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
          <h2 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
            Left Arm (Chamber Limb)
          </h2>

          <div>
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Arm Elevation (Pitch):</span>
              <span className="font-mono text-slate-200">{getJointEuler('LeftArm')[0]}°</span>
            </div>
            <input
              type="range"
              min="-180"
              max="90"
              value={getJointEuler('LeftArm')[0]}
              onChange={(e) => setJointEuler('LeftArm', 0, parseInt(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Elbow Flexion:</span>
              <span className="font-mono text-slate-200">{getJointEuler('LeftForeArm')[0]}°</span>
            </div>
            <input
              type="range"
              min="-150"
              max="0"
              value={getJointEuler('LeftForeArm')[0]}
              onChange={(e) => setJointEuler('LeftForeArm', 0, parseInt(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>
        </section>

        {/* Review Notes */}
        <section className="space-y-1 text-xs">
          <label className="text-[10px] text-slate-400 font-semibold uppercase">Reviewer Notes</label>
          <textarea
            rows={2}
            value={activePose.reviewerNotes || ''}
            onChange={(e) => updateActivePose({ ...activePose, reviewerNotes: e.target.value })}
            placeholder="Kukkiwon technical comments..."
            className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-slate-200 focus:outline-none"
          />
        </section>

        {/* Validation Errors Box */}
        {validationErrors.length > 0 && (
          <div className="text-[10px] text-rose-300 bg-rose-950/50 border border-rose-800 rounded p-2.5 space-y-1">
            <span className="font-bold block">Validation Errors:</span>
            {validationErrors.map((err, i) => (
              <div key={i}>• {err.field}: {err.message}</div>
            ))}
          </div>
        )}
      </aside>

      {/* ── Center 3D Interactive Canvas Scene ────────────────────────────── */}
      <main className="flex-1 h-full relative">
        <Canvas
          shadows
          camera={{ position: [0, 1.2, 2.8], fov: 42 }}
          className="w-full h-full bg-gradient-to-b from-slate-900 via-slate-950 to-black"
        >
          <ambientLight intensity={0.7} />
          <directionalLight position={[3, 5, 3]} intensity={1.3} castShadow />
          <directionalLight position={[-3, 3, -3]} intensity={0.4} />

          {/* Ground Grid */}
          <gridHelper args={[8, 16, '#334155', '#1e293b']} position={[0, 0.001, 0]} />

          <Suspense fallback={null}>
            <EditorAvatar currentPose={activePose} />
          </Suspense>

          <EditorCameraControls />
        </Canvas>

        {/* Floating Controls HUD */}
        <div className="absolute top-4 right-6 bg-slate-900/80 backdrop-blur-md px-4 py-2 rounded-xl border border-slate-800 text-xs flex items-center gap-3">
          <span className="text-slate-400 font-mono">Status:</span>
          <span className={`font-semibold px-2 py-0.5 rounded text-[11px] ${
            activePose.reviewStatus === 'approved'
              ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/40'
              : 'bg-amber-600/30 text-amber-300 border border-amber-500/40'
          }`}>
            {activePose.reviewStatus}
          </span>
        </div>
      </main>
    </div>
  );
}
export default PoseEditor;
