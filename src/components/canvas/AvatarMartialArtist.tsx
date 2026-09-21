import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { usePlayerStore } from '../../store/usePlayerStore';
import { PoseSolver } from '../../animation/kinematics';
import { applyStudentPose, armTargetsAt, finishStanceState, type TransitionEntry } from '../../animation/studentPose';
import { footTravelForStep, studentPoseInputForStep } from '../../animation/stepPose';


// ══════════════════════════════════════════════════════════════════════════════
// OFFICIAL KUKKIWON FIST (바른 주먹 - Barun Jumeok)
// Anatomical rotation: All 4 fingers curled 240° into palm, thumb locked tight
// across 2nd phalanges of index and middle fingers, wrist aligned flat.
// ══════════════════════════════════════════════════════════════════════════════
function applyKukkiwonFists(bones: Map<string, THREE.Bone>) {
  ['Left', 'Right'].forEach((side) => {
    const isLeft = side === 'Left';

    // 1. Four fingers rolled tightly into the palm
    ['Index', 'Middle', 'Ring', 'Pinky'].forEach((finger) => {
      const b1 = bones.get(`mixamorig${side}Hand${finger}1`);
      const b2 = bones.get(`mixamorig${side}Hand${finger}2`);
      const b3 = bones.get(`mixamorig${side}Hand${finger}3`);
      // Local X axis is the knuckle hinge axis in Mixamo/glTF
      if (b1) b1.rotateX(1.35); // 77° proximal knuckle flex
      if (b2) b2.rotateX(1.52); // 87° PIP joint flex
      if (b3) b3.rotateX(1.26); // 72° DIP joint flex into palm
    });

    // 2. Thumb locked firmly across index and middle fingers
    const t1 = bones.get(`mixamorig${side}HandThumb1`);
    const t2 = bones.get(`mixamorig${side}HandThumb2`);
    const t3 = bones.get(`mixamorig${side}HandThumb3`);
    if (t1) {
      t1.rotateX(0.35);
      t1.rotateY(isLeft ? 0.52 : -0.52);
      t1.rotateZ(isLeft ? -1.05 : 1.05);
    }
    if (t2) t2.rotateX(0.52);
    if (t3) t3.rotateX(1.05);
  });
}

export const AvatarMartialArtist = () => {
  const currentForm = usePlayerStore((s) => s.currentForm);
  const currentStepIndex = usePlayerStore((s) => s.currentStepIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const progress = usePlayerStore((s) => s.progress);
  const setProgress = usePlayerStore((s) => s.setProgress);
  const nextStep = usePlayerStore((s) => s.nextStep);
  const isLoopingStep = usePlayerStore((s) => s.isLoopingStep);
  const playbackSpeed = usePlayerStore((s) => s.playbackSpeed);
  const isMirrorMode = usePlayerStore((s) => s.isMirrorMode);


  const currentStep = currentForm.steps[currentStepIndex];

  // Load authentic martial artist sensei model
  const gltf = useGLTF('/models/sensei.glb');

  // Clone scene and cache rest poses
  const clonedScene = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.material) {
          const m = mesh.material as THREE.MeshStandardMaterial;
          m.transparent = false;
          m.opacity = 1.0;
          m.depthWrite = true;
          m.depthTest = true;
          m.side = THREE.FrontSide;
          m.roughness = 0.85;
          m.metalness = 0.02;
          m.needsUpdate = true;
        }
      }
    });
    return clone;
  }, [gltf.scene]);

  // Bone lookup cache
  const bonesRef = useRef<Map<string, THREE.Bone>>(new Map());
  /**
   * World-space pose solver. This rig's bone local axes do not follow the usual
   * Mixamo conventions, so poses are solved in body space (see studentPose.ts)
   * instead of by guessing Euler signs per bone.
   */
  const solverRef = useRef<PoseSolver | null>(null);

  useEffect(() => {
    bonesRef.current.clear();
    clonedScene.traverse((child) => {
      if ((child as THREE.Bone).isBone) {
        const bone = child as THREE.Bone;
        bonesRef.current.set(bone.name, bone);
      }
    });
    solverRef.current = null;
  }, [clonedScene]);

  // Root reference
  const rootGroupRef = useRef<THREE.Group>(null);

  // The solver has to be built against the mounted rig, and only once, so its
  // bind-pose reference comes from an unposed skeleton.
  useEffect(() => {
    const root = rootGroupRef.current;
    if (!root || bonesRef.current.size === 0) return;
    solverRef.current = new PoseSolver(root);
  }, [clonedScene]);

  // ── Step-boundary transition state ──────────────────────────────────────
  const prevStepIndexRef = useRef<number>(-1);
  const entryRef = useRef<TransitionEntry | null>(null);
  const entryStartRef = useRef<number>(0);
  /**
   * Presents the step-boundary transition to a user who is *not* playing.
   * `goToStep`/`nextStep` reset progress to 0 and leave `isPlaying` false, so
   * without this the avatar freezes at the previous stance (blend weight 0) and
   * the movement only appears once playback starts — which reads as a teleport.
   * Arming a short scripted 0→1 run makes the stride/turn visible on navigation.
   */
  const stepInRef = useRef<{ startT: number; durMs: number } | null>(null);
  const STEP_IN_MS = 800;

  /** Signed shortest-path yaw difference in degrees, matching lerpAngle. */
  const shortestYawDeltaDeg = (a: number, b: number): number => ((b - a + 540) % 360) - 180;

  /** Shortest-path angle interpolation. */
  const lerpAngle = (a: number, b: number, t: number): number => {
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return a + d * t;
  };

  // Frame ticker: drive playback, stances, and authentic martial arts mechanics
  useFrame((_, delta) => {
    /**
     * `goToStep`/`nextStep` reset progress to 0, but the zustand update lands
     * after this frame's closure — so one frame would still pose the NEW step at
     * the OLD progress (1.0 = its finished pose) before the entry blend took
     * over. Measured as a 1.29 m foot flash on the kick steps. Pin it to 0.
     */
    const stepChangedThisFrame = prevStepIndexRef.current !== currentStepIndex;
    const pEffective = stepChangedThisFrame ? 0 : progress;

    // 0. Navigating steps while paused arms a scripted stride into the new
    //    stance so the movement is always visible (see stepInRef).
    if (
      prevStepIndexRef.current >= 0 &&
      prevStepIndexRef.current !== currentStepIndex &&
      !isPlaying
    ) {
      stepInRef.current = { startT: performance.now(), durMs: STEP_IN_MS };
    }

    // 1. Playback progress ticker
    if (isPlaying && currentStep) {
      stepInRef.current = null; // manual playback owns progress
      const stepDuration = Math.max(1.0, currentStep.endTime - currentStep.startTime);
      const newProgress = progress + (delta * playbackSpeed) / stepDuration;

      if (newProgress >= 1.0) {
        if (isLoopingStep) {
          setProgress(0);
        } else if (currentStepIndex < currentForm.steps.length - 1) {
          nextStep();
        } else {
          setProgress(1.0);
          usePlayerStore.getState().pause();
        }
      } else {
        setProgress(newProgress);
      }
    } else if (stepInRef.current && currentStep) {
      // Paused step-in: one-shot 0 → 1 run, then hold the finished stance.
      const { startT, durMs } = stepInRef.current;
      const t = (performance.now() - startT) / durMs;
      if (t >= 1) {
        setProgress(1);
        stepInRef.current = null;
      } else {
        setProgress(t);
      }
    }

    if (!rootGroupRef.current || !currentStep) return;
    const bones = bonesRef.current;
    const solver = solverRef.current;
    if (!solver || bones.size === 0) return;

    // ── Detect step change and snapshot previous finish for transition ────
    if (prevStepIndexRef.current !== currentStepIndex && currentStepIndex > 0) {
      const prevStep = currentForm.steps[currentStepIndex - 1];
      if (prevStep) {
        // Snapshot the previous step's finish pose: place root at prev marks,
        // solve at p=1, read world ankle positions.
        const root = rootGroupRef.current;
        const savedPos = root.position.clone();
        const savedRot = root.rotation.y;
        const [pfx, pfz] = prevStep.floorPosition;
        root.position.set(pfx * 0.75, 0, pfz * 0.75);
        root.rotation.y = (prevStep.bodyRotationY * Math.PI) / 180;
        root.updateMatrixWorld(true);
        const prevInput = studentPoseInputForStep(prevStep, 1);
        applyStudentPose(solver, prevInput);
        const leftAnkle = solver.worldPosition('LeftFoot', new THREE.Vector3());
        const rightAnkle = solver.worldPosition('RightFoot', new THREE.Vector3());
        const prevArms = armTargetsAt(prevInput, 1);
        // Restore root to saved state (will be re-set below).
        root.position.copy(savedPos);
        root.rotation.y = savedRot;
        // Measured finish state: the same formulas applyStudentPose uses, read
        // back out — not a guess. (A hard-coded yaw/drop snapped the torso at
        // every boundary; measured 0.22 m hand jumps.)
        const finish = finishStanceState(prevInput, 1);
        entryRef.current = {
          prevAnkleWorld: { left: leftAnkle, right: rightAnkle },
          prevPelvisDrop: finish.pelvisDrop,
          prevTorsoYawDeg: finish.torsoYawDeg,
          prevArms,
          window: 0.55, // transition dominates the step; technique executes in the remainder
          // Footwork and head lead for this boundary: a turn-out from jumbi keeps
          // both feet on the mat (lead sweeps, support pivots) and looks first.
          footTravel: footTravelForStep(prevStep, currentStep),
          facingDeltaDeg: shortestYawDeltaDeg(prevStep.bodyRotationY, currentStep.bodyRotationY),
          // Where this step's root ends up: the fixed frame a transitioning
          // foot's destination is measured in.
          targetRoot: new THREE.Matrix4()
            .makeRotationY((currentStep.bodyRotationY * Math.PI) / 180)
            .setPosition(currentStep.floorPosition[0] * 0.75, 0, currentStep.floorPosition[1] * 0.75),
        };
        entryStartRef.current = 0;
      }
    }
    // Clear entry after the window has elapsed
    if (entryRef.current && pEffective >= entryRef.current.window) {
      entryRef.current = null;
    }
    // Also clear if we're looping the same step (no transition needed)
    if (isLoopingStep && prevStepIndexRef.current === currentStepIndex) {
      entryRef.current = null;
    }
    prevStepIndexRef.current = currentStepIndex;

    // 2. Root positioning: progress-driven during transition, lerp after.
    const [floorX, floorZ] = currentStep.floorPosition;
    const targetPos = new THREE.Vector3(floorX * 0.75, 0, floorZ * 0.75);
    const targetRotY = (currentStep.bodyRotationY * Math.PI) / 180;
    const entry = entryRef.current;
    const ENTRY_WINDOW = entry?.window ?? 0.25;

    if (entry && pEffective < ENTRY_WINDOW) {
      // Progress-driven root: smoothstep from previous marks to current marks.
      const u = Math.min(1, pEffective / ENTRY_WINDOW);
      const su = u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u); // smoothstep
      // Previous root position from the entry snapshot's ankle midpoint
      // (the root was at prev marks during the snapshot above).
      const [pfx, pfz] = currentForm.steps[currentStepIndex - 1]?.floorPosition ?? currentStep.floorPosition;
      const prevPos = new THREE.Vector3(pfx * 0.75, 0, pfz * 0.75);
      const prevRotY = ((currentForm.steps[currentStepIndex - 1]?.bodyRotationY ?? currentStep.bodyRotationY) * Math.PI) / 180;
      rootGroupRef.current.position.lerpVectors(prevPos, targetPos, su);
      rootGroupRef.current.rotation.y = lerpAngle(prevRotY, targetRotY, su);
    } else {
      // After transition: smooth follow toward target (frame-rate independent).
      const k = 1 - Math.exp(-3 * delta);
      rootGroupRef.current.position.lerp(targetPos, k);
      rootGroupRef.current.rotation.y = lerpAngle(
        rootGroupRef.current.rotation.y,
        targetRotY,
        k
      );
    }

    // 3. Technique progress within this step (0 = chamber, 1 = technique held).
    const p = THREE.MathUtils.clamp(pEffective, 0, 1);

    const poseInput = studentPoseInputForStep(currentStep, p);
    if (entry) {
      poseInput.entry = entry;
    }
    applyStudentPose(solver, poseInput);

    // The solver resets every bone to its bind pose, so the clenched fists are
    // applied afterwards, on top of the finished pose.
    applyKukkiwonFists(bones);
  });

  return (
    <group
      ref={rootGroupRef}
      scale={isMirrorMode ? [-1, 1, 1] : [1, 1, 1]}
      position={[0, 0, 0]}
    >
      {/* Authentic Martial Artist Model (Dobok, Dark Hair, Bare Feet, Native Black Belt) */}
      <primitive
        object={clonedScene}
        position={[0, 0, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[1.78, 1.78, 1.78]}
      />
    </group>
  );
};

// Preload sensei model
useGLTF.preload('/models/sensei.glb');