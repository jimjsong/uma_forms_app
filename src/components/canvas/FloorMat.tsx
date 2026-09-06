import { useMemo } from 'react';
import * as THREE from 'three';
import { usePlayerStore } from '../../store/usePlayerStore';

export const FloorMat = () => {
  const showFootwork = usePlayerStore((s) => s.showFootwork);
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

  // Floor target coordinates
  const [targetX, targetZ] = currentStep ? currentStep.floorPosition : [0, 0];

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

      {/* Taegeuk Floor Line Blueprint ('王' King Pattern lines) */}
      {showFootwork && (
        <group position={[0, 0.003, 0]}>
          {/* Top horizontal line */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -1.0]}>
            <planeGeometry args={[2.2, 0.03]} />
            <meshBasicMaterial color="#38bdf8" opacity={0.35} transparent />
          </mesh>
          {/* Middle horizontal line */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
            <planeGeometry args={[2.2, 0.03]} />
            <meshBasicMaterial color="#38bdf8" opacity={0.35} transparent />
          </mesh>
          {/* Bottom horizontal line */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 1.0]}>
            <planeGeometry args={[2.2, 0.03]} />
            <meshBasicMaterial color="#38bdf8" opacity={0.35} transparent />
          </mesh>
          {/* Center vertical trunk line */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
            <planeGeometry args={[0.03, 2.2]} />
            <meshBasicMaterial color="#38bdf8" opacity={0.35} transparent />
          </mesh>

          {/* Current Step Target Position Marker Ring */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[targetX, 0.004, targetZ]}>
            <ringGeometry args={[0.26, 0.3, 32]} />
            <meshBasicMaterial color="#f59e0b" opacity={0.8} transparent />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[targetX, 0.004, targetZ]}>
            <circleGeometry args={[0.08, 16]} />
            <meshBasicMaterial color="#f59e0b" opacity={0.9} transparent />
          </mesh>
        </group>
      )}
    </group>
  );
};
