import { useState, useRef, useEffect, useMemo, Suspense } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import type { OrbitControls as OrbitControlsType } from 'three-stdlib';
import * as THREE from 'three';
import {
  inspectModel,
  cloneModelWithIsolatedMaterials,
  applyMaterialMode,
  extractStandardBones,
  captureRestPose,
  applyDiagnosticPose,
  type RigInspectionResult,
  type MaterialAuditMode,
  type DiagnosticPoseId,
} from '../../animation/rigAdapter';
import {
  Eye,
  Camera,
  Activity,
  Layers,
  Box,
  Bone,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  ArrowLeft,
} from 'lucide-react';

type CameraAnglePreset = 'front' | 'back' | 'left' | 'right' | 'top' | 'free';
type CameraFramingPreset = 'full' | 'upper' | 'hands' | 'feet';

interface CameraTargetState {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const PRESET_CAMERAS: Record<CameraAnglePreset, (framing: CameraFramingPreset) => CameraTargetState> = {
  front: (framing) => {
    switch (framing) {
      case 'upper':
        return { position: new THREE.Vector3(0, 1.4, 1.3), target: new THREE.Vector3(0, 1.35, 0) };
      case 'hands':
        return { position: new THREE.Vector3(0.3, 1.05, 0.75), target: new THREE.Vector3(0.25, 0.95, 0.2) };
      case 'feet':
        return { position: new THREE.Vector3(0, 0.45, 1.4), target: new THREE.Vector3(0, 0.15, 0) };
      case 'full':
      default:
        return { position: new THREE.Vector3(0, 1.05, 2.7), target: new THREE.Vector3(0, 0.95, 0) };
    }
  },
  back: (framing) => {
    switch (framing) {
      case 'upper':
        return { position: new THREE.Vector3(0, 1.4, -1.3), target: new THREE.Vector3(0, 1.35, 0) };
      case 'hands':
        return { position: new THREE.Vector3(-0.3, 1.05, -0.75), target: new THREE.Vector3(-0.25, 0.95, -0.2) };
      case 'feet':
        return { position: new THREE.Vector3(0, 0.45, -1.4), target: new THREE.Vector3(0, 0.15, 0) };
      case 'full':
      default:
        return { position: new THREE.Vector3(0, 1.05, -2.7), target: new THREE.Vector3(0, 0.95, 0) };
    }
  },
  left: (framing) => {
    switch (framing) {
      case 'upper':
        return { position: new THREE.Vector3(-1.3, 1.4, 0), target: new THREE.Vector3(0, 1.35, 0) };
      case 'hands':
        return { position: new THREE.Vector3(-0.75, 1.05, 0.2), target: new THREE.Vector3(-0.2, 0.95, 0) };
      case 'feet':
        return { position: new THREE.Vector3(-1.4, 0.45, 0), target: new THREE.Vector3(0, 0.15, 0) };
      case 'full':
      default:
        return { position: new THREE.Vector3(-2.7, 1.05, 0), target: new THREE.Vector3(0, 0.95, 0) };
    }
  },
  right: (framing) => {
    switch (framing) {
      case 'upper':
        return { position: new THREE.Vector3(1.3, 1.4, 0), target: new THREE.Vector3(0, 1.35, 0) };
      case 'hands':
        return { position: new THREE.Vector3(0.75, 1.05, 0.2), target: new THREE.Vector3(0.2, 0.95, 0) };
      case 'feet':
        return { position: new THREE.Vector3(1.4, 0.45, 0), target: new THREE.Vector3(0, 0.15, 0) };
      case 'full':
      default:
        return { position: new THREE.Vector3(2.7, 1.05, 0), target: new THREE.Vector3(0, 0.95, 0) };
    }
  },
  top: () => ({
    position: new THREE.Vector3(0, 3.2, 0.01),
    target: new THREE.Vector3(0, 0.95, 0),
  }),
  free: () => ({
    position: new THREE.Vector3(0, 1.05, 2.7),
    target: new THREE.Vector3(0, 0.95, 0),
  }),
};

// ── Model Canvas Instance ─────────────────────────────────────────────────────
function AuditedCharacterModel({
  modelPath,
  modelName,
  materialMode,
  showSkeleton,
  selectedPose,
  onInspected,
}: {
  modelPath: string;
  modelName: string;
  materialMode: MaterialAuditMode;
  showSkeleton: boolean;
  selectedPose: DiagnosticPoseId;
  onInspected: (result: RigInspectionResult) => void;
}) {
  const gltf = useGLTF(modelPath);

  // 1. Clone scene & isolate materials to avoid mutating cached GLTF
  const clonedScene = useMemo(() => {
    return cloneModelWithIsolatedMaterials(gltf.scene);
  }, [gltf.scene]);

  // 2. Extract standard humanoid bones and capture rest quaternions
  const bonesMap = useMemo(() => {
    return extractStandardBones(clonedScene);
  }, [clonedScene]);

  const restQuats = useMemo(() => {
    return captureRestPose(bonesMap);
  }, [bonesMap]);

  // 3. Inspect geometry, topology, and rig
  useEffect(() => {
    const report = inspectModel(clonedScene, modelName);
    onInspected(report);
  }, [clonedScene, modelName, onInspected]);

  // 4. Apply material mode (original texture, clay, wireframe)
  useEffect(() => {
    applyMaterialMode(clonedScene, materialMode);
  }, [clonedScene, materialMode]);

  // 5. Apply selected diagnostic pose
  useEffect(() => {
    applyDiagnosticPose(selectedPose, bonesMap, restQuats);
  }, [selectedPose, bonesMap, restQuats]);

  // 6. Skeleton visualization helper
  const skeletonHelper = useMemo(() => {
    if (!showSkeleton) return null;
    const helper = new THREE.SkeletonHelper(clonedScene);
    (helper.material as THREE.LineBasicMaterial).linewidth = 2;
    (helper.material as THREE.LineBasicMaterial).depthTest = false;
    helper.renderOrder = 999;
    return helper;
  }, [clonedScene, showSkeleton]);

  return (
    <group position={[0, 0, 0]}>
      <primitive object={clonedScene} />
      {skeletonHelper && <primitive object={skeletonHelper} />}
    </group>
  );
}

// ── Diagnostic Camera Controller ──────────────────────────────────────────────
function AuditCameraController({
  angle,
  framing,
  setAngle,
}: {
  angle: CameraAnglePreset;
  framing: CameraFramingPreset;
  setAngle: (angle: CameraAnglePreset) => void;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsType>(null);
  const isTransitioningRef = useRef(false);
  const targetCamPos = useRef(new THREE.Vector3());
  const targetLookAt = useRef(new THREE.Vector3());

  useEffect(() => {
    if (angle === 'free') {
      isTransitioningRef.current = false;
      return;
    }

    const { position, target } = PRESET_CAMERAS[angle](framing);
    targetCamPos.current.copy(position);
    targetLookAt.current.copy(target);
    isTransitioningRef.current = true;
  }, [angle, framing]);

  useFrame((_, delta) => {
    if (!isTransitioningRef.current) return;

    // Smoothly interpolate camera position and orbit target
    camera.position.lerp(targetCamPos.current, Math.min(1, delta * 7.0));
    if (controlsRef.current) {
      controlsRef.current.target.lerp(targetLookAt.current, Math.min(1, delta * 7.0));
      controlsRef.current.update();
    }

    // Check convergence
    if (
      camera.position.distanceTo(targetCamPos.current) < 0.01 &&
      controlsRef.current?.target.distanceTo(targetLookAt.current)! < 0.01
    ) {
      isTransitioningRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.08}
      minDistance={0.3}
      maxDistance={8.0}
      onStart={() => {
        // User interacted directly: transition immediately to free mode
        isTransitioningRef.current = false;
        if (angle !== 'free') {
          setAngle('free');
        }
      }}
    />
  );
}

// ── Main Diagnostic Character Audit View ──────────────────────────────────────
export function CharacterAudit({ onExit }: { onExit?: () => void }) {
  const [selectedModel, setSelectedModel] = useState<'sensei' | 'avatar'>('sensei');
  const [materialMode, setMaterialMode] = useState<MaterialAuditMode>('original');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [selectedPose, setSelectedPose] = useState<DiagnosticPoseId>('rest');
  const [cameraAngle, setCameraAngle] = useState<CameraAnglePreset>('front');
  const [cameraFraming, setCameraFraming] = useState<CameraFramingPreset>('full');
  const [inspectionResult, setInspectionResult] = useState<RigInspectionResult | null>(null);

  const modelPath =
    selectedModel === 'sensei'
      ? `${import.meta.env.BASE_URL}models/sensei.glb`
      : `${import.meta.env.BASE_URL}models/avatar.glb`;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans text-slate-100 select-none flex">
      {/* ── Left Diagnostics & Inspection Panel ───────────────────────────── */}
      <aside className="w-84 h-full bg-slate-900/90 backdrop-blur-md border-r border-slate-800 flex flex-col z-20 overflow-y-auto p-4 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <Activity className="w-5 h-5 text-indigo-400" />
            <h1 className="font-semibold text-base tracking-wide text-white">Character Audit</h1>
          </div>
          {onExit && (
            <button
              onClick={onExit}
              className="flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
              title="Return to Student Trainer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
        </div>

        {/* Candidate Model Selection */}
        <section className="space-y-2">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <Box className="w-3.5 h-3.5 text-indigo-400" />
            <span>Candidate Model</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setSelectedModel('sensei')}
              className={`px-3 py-2 text-xs font-medium rounded-lg border transition-all ${
                selectedModel === 'sensei'
                  ? 'bg-indigo-600/30 border-indigo-500 text-white font-semibold'
                  : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:bg-slate-800'
              }`}
            >
              sensei.glb
            </button>
            <button
              onClick={() => setSelectedModel('avatar')}
              className={`px-3 py-2 text-xs font-medium rounded-lg border transition-all ${
                selectedModel === 'avatar'
                  ? 'bg-indigo-600/30 border-indigo-500 text-white font-semibold'
                  : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:bg-slate-800'
              }`}
            >
              avatar.glb
            </button>
          </div>
        </section>

        {/* Material & Render Mode */}
        <section className="space-y-2">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            <span>Material Mode</span>
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(['original', 'clay', 'wireframe'] as MaterialAuditMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => setMaterialMode(mode)}
                className={`px-2.5 py-1.5 text-xs rounded capitalize border transition-all ${
                  materialMode === mode
                    ? 'bg-cyan-600/30 border-cyan-400 text-cyan-200 font-semibold'
                    : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:bg-slate-800'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
          <div className="pt-1">
            <button
              onClick={() => setShowSkeleton(!showSkeleton)}
              className={`w-full flex items-center justify-between px-3 py-1.5 text-xs rounded border transition-all ${
                showSkeleton
                  ? 'bg-emerald-600/30 border-emerald-500 text-emerald-200'
                  : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Bone className="w-3.5 h-3.5" />
                <span>Skeleton Helper</span>
              </span>
              <span className="text-[10px] font-mono uppercase font-bold">
                {showSkeleton ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>
        </section>

        {/* Pose Selection */}
        <section className="space-y-2">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span>Diagnostic Pose</span>
          </label>
          <div className="space-y-1">
            {[
              { id: 'rest', label: '1. Bind / Rest Pose' },
              { id: 'fist_clench_check', label: '2. Fist Clench Test' },
              { id: 'punch_middle', label: '3. Middle Punch (Step 2)' },
              { id: 'high_block', label: '4. High Block (Step 13)' },
              { id: 'low_block', label: '5. Low Block (Arae)' },
              { id: 'front_kick_extension', label: '6. Kick Extension (Step 14)' },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setSelectedPose(p.id as DiagnosticPoseId)}
                className={`w-full text-left px-3 py-1.5 text-xs rounded border transition-all ${
                  selectedPose === p.id
                    ? 'bg-amber-600/30 border-amber-500 text-amber-200 font-medium'
                    : 'bg-slate-800/40 border-slate-700/60 text-slate-400 hover:bg-slate-800'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </section>

        {/* Inspection Data & Metrics */}
        {inspectionResult && (
          <section className="space-y-2 text-xs pt-2 border-t border-slate-800">
            <h2 className="font-semibold text-slate-300 uppercase tracking-wider text-[11px] flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-indigo-400" />
              <span>Model Metrics ({inspectionResult.modelName})</span>
            </h2>

            <div className="bg-slate-950/80 rounded-lg p-3 border border-slate-800 space-y-2 font-mono text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-400">Meshes:</span>
                <span className="text-slate-200 font-bold">{inspectionResult.totalMeshes}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Triangles:</span>
                <span className="text-indigo-300 font-bold">{inspectionResult.totalTriangles.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Vertices:</span>
                <span className="text-slate-200">{inspectionResult.totalVertices.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Height:</span>
                <span className="text-slate-200">{inspectionResult.heightMeters.toFixed(2)} m</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Bones:</span>
                <span className="text-slate-200">{inspectionResult.boneCount}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Finger Rig:</span>
                {inspectionResult.hasFingers ? (
                  <span className="text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Yes
                  </span>
                ) : (
                  <span className="text-rose-400 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> No
                  </span>
                )}
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Transforms:</span>
                {!inspectionResult.hasNonFiniteTransforms ? (
                  <span className="text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Finite
                  </span>
                ) : (
                  <span className="text-rose-400 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> NaN Detected
                  </span>
                )}
              </div>
            </div>

            {inspectionResult.missingStandardBones.length > 0 && (
              <div className="text-[10px] text-amber-300 bg-amber-950/40 border border-amber-800/60 rounded p-2">
                <span className="font-semibold block mb-0.5">Missing Standard Joints:</span>
                <span className="text-slate-300">
                  {inspectionResult.missingStandardBones.slice(0, 5).join(', ')}
                  {inspectionResult.missingStandardBones.length > 5 && ` (+${inspectionResult.missingStandardBones.length - 5} more)`}
                </span>
              </div>
            )}
          </section>
        )}
      </aside>

      {/* ── Center 3D Interactive Canvas Scene ────────────────────────────── */}
      <main className="flex-1 h-full relative">
        <Canvas
          shadows
          camera={{ position: [0, 1.05, 2.7], fov: 42 }}
          className="w-full h-full bg-gradient-to-b from-slate-900 via-slate-950 to-black"
        >
          {/* Lighting optimized for anatomical evaluation */}
          <ambientLight intensity={0.65} />
          <directionalLight
            position={[3, 5, 3]}
            intensity={1.2}
            castShadow
            shadow-mapSize={[2048, 2048]}
            shadow-bias={-0.0001}
          />
          <directionalLight position={[-3, 3, -3]} intensity={0.5} />
          <directionalLight position={[0, -2, 2]} intensity={0.2} />

          {/* Calibrated Studio Floor Mat */}
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0, 0]}
            receiveShadow
          >
            <planeGeometry args={[8, 8]} />
            <meshStandardMaterial
              color="#0f172a"
              roughness={0.9}
              metalness={0.1}
            />
          </mesh>
          <gridHelper args={[8, 16, '#334155', '#1e293b']} position={[0, 0.001, 0]} />

          {/* Model Suspense Boundary */}
          <Suspense fallback={null}>
            <AuditedCharacterModel
              modelPath={modelPath}
              modelName={selectedModel === 'sensei' ? 'sensei.glb' : 'avatar.glb'}
              materialMode={materialMode}
              showSkeleton={showSkeleton}
              selectedPose={selectedPose}
              onInspected={setInspectionResult}
            />
          </Suspense>

          {/* Camera Controller with smooth preset transitions and unlocked free orbit */}
          <AuditCameraController
            angle={cameraAngle}
            framing={cameraFraming}
            setAngle={setCameraAngle}
          />
        </Canvas>

        {/* ── Top Floating Camera Presets & Framing Dock ──────────────────── */}
        <div className="absolute top-4 left-6 right-6 flex items-center justify-between pointer-events-none">
          {/* Angle Presets */}
          <div className="flex items-center gap-1.5 bg-slate-900/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-800 shadow-xl pointer-events-auto">
            <Camera className="w-4 h-4 text-indigo-400 mr-1" />
            {(['front', 'back', 'left', 'right', 'top', 'free'] as CameraAnglePreset[]).map((angle) => (
              <button
                key={angle}
                onClick={() => setCameraAngle(angle)}
                className={`px-2.5 py-1 text-xs rounded-md capitalize transition-all ${
                  cameraAngle === angle
                    ? 'bg-indigo-600 text-white font-medium shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                {angle}
              </button>
            ))}
          </div>

          {/* Anatomical Framing Shortcuts */}
          <div className="flex items-center gap-1.5 bg-slate-900/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-800 shadow-xl pointer-events-auto">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mr-1">
              Framing:
            </span>
            {(['full', 'upper', 'hands', 'feet'] as CameraFramingPreset[]).map((framing) => (
              <button
                key={framing}
                onClick={() => setCameraFraming(framing)}
                className={`px-2.5 py-1 text-xs rounded-md capitalize transition-all ${
                  cameraFraming === framing
                    ? 'bg-cyan-600 text-white font-medium shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                {framing}
              </button>
            ))}
          </div>
        </div>

        {/* ── Bottom Instructional Callout / HUD ───────────────────────────── */}
        <div className="absolute bottom-4 left-6 right-6 flex items-center justify-between pointer-events-none">
          <div className="bg-slate-900/80 backdrop-blur-md px-4 py-2 rounded-lg border border-slate-800 text-xs text-slate-400 shadow-lg pointer-events-auto">
            <span className="text-slate-300 font-medium mr-2">Controls:</span>
            Drag to rotate • Scroll to zoom • Right-click / two-finger drag to pan • Click presets to reframe
          </div>

          <div className="bg-slate-900/80 backdrop-blur-md px-3 py-2 rounded-lg border border-slate-800 text-xs font-mono text-slate-400 shadow-lg pointer-events-auto">
            Active Pose: <span className="text-amber-300">{selectedPose}</span> | Mode: <span className="text-cyan-300">{materialMode}</span>
          </div>
        </div>
      </main>
    </div>
  );
}
export default CharacterAudit;
