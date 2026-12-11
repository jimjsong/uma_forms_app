import { useMemo } from 'react';
import * as THREE from 'three';
import { usePlayerStore } from '../../store/usePlayerStore';
import { STANCE_GEOMETRY } from '../../animation/studentPose';
import { studentPoseInputForStep } from '../../animation/stepPose';

const FLOOR_SCALE = 0.75;

export const FloorMat = () => {
  const showFootwork = usePlayerStore((s) => s.showFootwork);
  const isMirrorMode = usePlayerStore((s) => s.isMirrorMode);
  const currentForm = usePlayerStore((s) => s.currentForm);
  const currentStepIndex = usePlayerStore((s) => s.currentStepIndex);
  const currentStep = currentForm.steps[currentStepIndex];

  // Mat grid texture procedural canvas
  const matTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Wood/Tatami texture base
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, 512, 512);

      // Subtle tatami grid
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      const step = 64;
      for (let x = 0; x <= 512; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 512);
        ctx.stroke();
      }
      for (let y = 0; y <= 512; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(512, y);
        ctx.stroke();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(4, 4);
    return texture;
  }, []);

  // Floor target coordinates (scaled identically to AvatarMartialArtist & CameraController)
  const [rawX, rawZ] = currentStep ? currentStep.floorPosition : [0, 0];
  const targetX = rawX * FLOOR_SCALE;
  const targetZ = rawZ * FLOOR_SCALE;
  const targetRotY = currentStep ? THREE.MathUtils.degToRad(currentStep.bodyRotationY) : 0;

  // Compute exact Left & Right foot target marks from the stance geometry so
  // students see exact stance length, width, and rear-foot toe-out angle.
  const footMarks = useMemo(() => {
    if (!currentStep) return null;
    const poseInput = studentPoseInputForStep(currentStep, 1);
    const base = STANCE_GEOMETRY[poseInput.stanceKind];
    const stance = poseInput.stanceOverride ? { ...base, ...poseInput.stanceOverride } : base;
    const lead = poseInput.stanceLead === 'neutral' ? 'left' : poseInput.stanceLead;
    const buildMark = (side: 'left' | 'right') => {
      const sign = side === 'left' ? 1 : -1;
      const isLead = side === lead;
      const x = (isLead ? stance.leadX : stance.rearX) * sign;
      const z = isLead ? stance.leadZ : stance.rearZ;
      const toeOutRad = THREE.MathUtils.degToRad(isLead ? stance.leadToeOutDeg : stance.rearToeOutDeg) * sign;
      // Offset slightly toward the ball/midfoot (+0.07 m along toe direction) from the ankle.
      const cx = x + Math.sin(toeOutRad) * 0.07;
      const cz = z + Math.cos(toeOutRad) * 0.07;
      return { cx, cz, toeOutRad, isLead };
    };
    return { left: buildMark('left'), right: buildMark('right') };
  }, [currentStep]);

  return (
    <group position={[0, -0.01, 0]}>
      {/* Main Floor / Dojo Mat */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, 0, 0]}>
        <planeGeometry args={[10, 10]} />
        <meshStandardMaterial
          map={matTexture}
          roughness={0.8}
          metalness={0.1}
        />
      </mesh>

      {/* Mat Boundary Border (Competition Red & Blue Tape) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
        <ringGeometry args={[3.8, 3.86, 64]} />
        <meshBasicMaterial color="#ef4444" opacity={0.7} transparent />
      </mesh>

      {/* Center Traditional Taegeuk Circle (Emblem) */}
      <group position={[0, 0.002, 0]}>
        {/* Red Half (Yang) */}
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.6, 32, 0, Math.PI]} />
          <meshBasicMaterial color="#dc2626" opacity={0.65} transparent />
        </mesh>
        {/* Blue Half (Um/Yin) */}
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.6, 32, Math.PI, Math.PI]} />
          <meshBasicMaterial color="#2563eb" opacity={0.65} transparent />
        </mesh>
        {/* Center Outline */}
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.59, 0.61, 32]} />
          <meshBasicMaterial color="#ffffff" opacity={0.8} transparent />
        </mesh>
      </group>

      {/* Starting Mark '+' on Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.003, 0]}>
        <planeGeometry args={[0.06, 0.4]} />
        <meshBasicMaterial color="#fbbf24" opacity={0.9} transparent />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.003, 0]}>
        <planeGeometry args={[0.4, 0.06]} />
        <meshBasicMaterial color="#fbbf24" opacity={0.9} transparent />
      </mesh>

      {/* Taegeuk Floor Line Blueprint ('王' King Pattern lines aligned to 0.75 m grid) */}
      {showFootwork && (
        <group position={[0, 0.003, 0]}>
          {/* Row 0 (start/return line, z = 0) */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
            <planeGeometry args={[3.4, 0.03]} />
            <meshBasicMaterial color="#38bdf8" opacity={0.35} transparent />
          </mesh>
          {/* Row 1 (mid line, z = 0.75) */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0.75]}>
            <planeGeometry args={[3.4, 0.03]} />
            <meshBasicMaterial color="#38bdf8" opacity={0.35} transparent />
          </mesh>
          {/* Row 2 (far line, z = 1.50) */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 1.5]}>
            <planeGeometry args={[3.4, 0.03]} />
            <meshBasicMaterial color="#38bdf8" opacity={0.35} transparent />
          </mesh>
          {/* Center vertical trunk line (z = 0 to 1.50) */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0.75]}>
            <planeGeometry args={[0.03, 1.7]} />
            <meshBasicMaterial color="#38bdf8" opacity={0.35} transparent />
          </mesh>

          {/* Current Step Stance Center Ring & Exact Left/Right Foot Target Guides */}
          <group
            position={[targetX, 0.004, targetZ]}
            rotation={[0, targetRotY, 0]}
            scale={isMirrorMode ? [-1, 1, 1] : [1, 1, 1]}
          >
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.26, 0.3, 32]} />
              <meshBasicMaterial color="#f59e0b" opacity={0.55} transparent />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.05, 16]} />
              <meshBasicMaterial color="#f59e0b" opacity={0.85} transparent />
            </mesh>

            {footMarks &&
              ([footMarks.left, footMarks.right] as const).map((mark, idx) => (
                <group
                  key={idx}
                  position={[mark.cx, 0.001, mark.cz]}
                  rotation={[0, mark.toeOutRad, 0]}
                >
                  {/* Foot outline oval scaled to realistic foot proportions (~0.10 m x 0.24 m) */}
                  <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[0.055, 0.125, 1]}>
                    <ringGeometry args={[0.78, 1.0, 24]} />
                    <meshBasicMaterial
                      color={mark.isLead ? '#38bdf8' : '#fbbf24'}
                      opacity={0.85}
                      transparent
                    />
                  </mesh>
                  {/* Toe direction chevron tick */}
                  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0005, 0.105]}>
                    <circleGeometry args={[0.022, 12]} />
                    <meshBasicMaterial
                      color={mark.isLead ? '#38bdf8' : '#fbbf24'}
                      opacity={0.95}
                      transparent
                    />
                  </mesh>
                </group>
              ))}
          </group>
        </group>
      )}
    </group>
  );
};
