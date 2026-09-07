import { useEffect, useRef } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsType } from 'three-stdlib';
import * as THREE from 'three';
import { usePlayerStore } from '../../store/usePlayerStore';
import { CameraPreset } from '../../types';

const PRESET_OFFSETS: Record<CameraPreset, [number, number, number]> = {
  'front': [-0.6, 0.45, 3.3],
  'side-left': [-3.3, 0.4, 0],
  'side-right': [3.3, 0.4, 0],
  'top': [0, 4.5, 0.01],
  'free': [-0.6, 0.45, 3.3]
};

export const CameraController = () => {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsType>(null);
  const cameraPreset = usePlayerStore((s) => s.cameraPreset);
  const setCameraPreset = usePlayerStore((s) => s.setCameraPreset);
  const currentForm = usePlayerStore((s) => s.currentForm);
  const currentStepIndex = usePlayerStore((s) => s.currentStepIndex);

  const currentStep = currentForm.steps[currentStepIndex];
  const [floorX, floorZ] = currentStep ? currentStep.floorPosition : [0, 0];
  const targetLookAt = useRef(new THREE.Vector3(0, 0.95, 0));
  const targetCamPos = useRef(new THREE.Vector3(...PRESET_OFFSETS.front));
  const isTransitioningRef = useRef(false);

  useEffect(() => {
    if (cameraPreset !== 'free') {
      isTransitioningRef.current = true;
    }
  }, [cameraPreset, currentStepIndex]);

  useFrame((_, delta) => {
    // Current avatar center in world coordinates
    const curTarget = new THREE.Vector3(floorX * 0.75, 0.95, floorZ * 0.75);

    if (cameraPreset !== 'free') {
      targetLookAt.current.lerp(curTarget, Math.min(1, delta * 4.0));
      const [offX, offY, offZ] = PRESET_OFFSETS[cameraPreset];
      const wantedCam = new THREE.Vector3(
        targetLookAt.current.x + offX,
        targetLookAt.current.y + offY,
        targetLookAt.current.z + offZ
      );
      targetCamPos.current.copy(wantedCam);

      camera.position.lerp(targetCamPos.current, Math.min(1, delta * 5.0));
      if (controlsRef.current) {
        controlsRef.current.target.lerp(targetLookAt.current, Math.min(1, delta * 5.0));
        controlsRef.current.update();
      }

      // Check convergence to release transition lock
      if (
        camera.position.distanceTo(targetCamPos.current) < 0.02 &&
        controlsRef.current?.target.distanceTo(targetLookAt.current)! < 0.02
      ) {
        isTransitioningRef.current = false;
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2 + 0.02}
      minDistance={1.2}
      maxDistance={7.5}
      onStart={() => {
        isTransitioningRef.current = false;
        if (cameraPreset !== 'free') {
          setCameraPreset('free');
        }
      }}
    />
  );
};

