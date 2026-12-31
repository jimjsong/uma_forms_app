import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { usePlayerStore } from '../../store/usePlayerStore';
import { PoseSolver } from '../../animation/kinematics';
import { applyStudentPose, armTargetsAt, finishStanceState, orbitXZ, type TransitionEntry } from '../../animation/studentPose';
import { footTravelForStep, studentPoseInputForStep } from '../../animation/stepPose';
import { isVoiceCoachSpeaking, playKihapSfx } from '../../utils/voiceCoach';


import type { HandShape } from '../../types';

// ══════════════════════════════════════════════════════════════════════════════
// OFFICIAL KUKKIWON HAND SHAPES (바른 주먹 / 손날 / 바탕손 / 편손끝)
// ══════════════════════════════════════════════════════════════════════════════
function applyKukkiwonHandShape(bones: Map<string, THREE.Bone>, shape: HandShape = 'fist') {
  ['Left', 'Right'].forEach((side) => {
    const isLeft = side === 'Left';

    if (shape === 'knifehand' || shape === 'spearhand' || shape === 'palm') {
      // Open martial arts hand: fingers extended straight together (gentle curve on palm),
      // thumb tucked neatly across the side of the palm.
      const flex = shape === 'palm' ? 0.18 : 0.08;
      ['Index', 'Middle', 'Ring', 'Pinky'].forEach((finger) => {
        const b1 = bones.get(`mixamorig${side}Hand${finger}1`);
        const b2 = bones.get(`mixamorig${side}Hand${finger}2`);
        const b3 = bones.get(`mixamorig${side}Hand${finger}3`);
        if (b1) b1.rotateX(flex);
        if (b2) b2.rotateX(flex * 0.6);
        if (b3) b3.rotateX(flex * 0.4);
      });
      const t1 = bones.get(`mixamorig${side}HandThumb1`);
      const t2 = bones.get(`mixamorig${side}HandThumb2`);
      const t3 = bones.get(`mixamorig${side}HandThumb3`);
      if (t1) {
        t1.rotateX(0.35);
        t1.rotateY(isLeft ? 0.55 : -0.55);
        t1.rotateZ(isLeft ? -0.7 : 0.7);
      }
      if (t2) t2.rotateX(0.45);
      if (t3) t3.rotateX(0.45);
      return;
    }

    // Clenched Kukkiwon Fist (Barun Jumeok): 4 fingers rolled into palm, thumb locked across.
    ['Index', 'Middle', 'Ring', 'Pinky'].forEach((finger) => {
      const b1 = bones.get(`mixamorig${side}Hand${finger}1`);
      const b2 = bones.get(`mixamorig${side}Hand${finger}2`);
      const b3 = bones.get(`mixamorig${side}Hand${finger}3`);
      if (b1) b1.rotateX(1.35); // 77° proximal knuckle flex
      if (b2) b2.rotateX(1.52); // 87° PIP joint flex
      if (b3) b3.rotateX(1.26); // 72° DIP joint flex into palm
    });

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

const SENSEI_MODEL_URL = `${import.meta.env.BASE_URL}models/sensei.glb?v=15`;

export const AvatarMartialArtist = () => {
  const isMirrorMode = usePlayerStore((s) => s.isMirrorMode);

  // Load authentic martial artist sensei model (cache-busted after texture repair)
  const gltf = useGLTF(SENSEI_MODEL_URL);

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
  const prevFormIdRef = useRef<string | null>(null);
  const prevStepIndexRef = useRef<number>(-1);
  const lastKihapKeyRef = useRef<string | null>(null);
  const entryRef = useRef<TransitionEntry | null>(null);
  const lastPoseInputRef = useRef<ReturnType<typeof studentPoseInputForStep> | null>(null);
  /**
   * Presents the step-boundary transition to a user who is *not* playing.
   * `goToStep`/`nextStep` reset progress to 0 and leave `isPlaying` false, so
   * without this the avatar freezes at the previous stance (blend weight 0).
   * Arming a smooth delta-driven 0→1 run makes the glide visible on navigation.
   */
  const stepInRef = useRef<{ elapsedSec: number; durSec: number } | null>(null);
  const STEP_IN_BASE_SEC = 1.25;

  /** Signed shortest-path yaw difference in degrees, matching lerpAngle. */
  const shortestYawDeltaDeg = (a: number, b: number): number => ((b - a + 540) % 360) - 180;

  /** Shortest-path angle interpolation. */
  const lerpAngle = (a: number, b: number, t: number): number => {
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return a + d * t;
  };

  // Frame ticker: drive playback, stances, and smooth martial arts gliding
  useFrame((_, rawDelta) => {
    // Cap delta so tab switches or frame hiccups never cause sudden jumps.
    const delta = Math.min(rawDelta, 0.05);

    // Read LIVE Zustand state (not stale React render closures) so step changes
    // and progress updates stay frame-exact with zero 1-frame teleport flashes.
    const state = usePlayerStore.getState();
    const form = state.currentForm;
    let stepIndex = state.currentStepIndex;
    let step = form.steps[stepIndex];
    let pLive = state.progress;
    const playing = state.isPlaying;
    const speed = state.playbackSpeed;
    const looping = state.isLoopingStep;

    if (!rootGroupRef.current || !step) return;
    const bones = bonesRef.current;
    const solver = solverRef.current;
    if (!solver || bones.size === 0) return;
    const root = rootGroupRef.current;

    // Reset transition state cleanly when switching between forms.
    if (prevFormIdRef.current !== null && prevFormIdRef.current !== form.id) {
      prevStepIndexRef.current = -1;
      entryRef.current = null;
      stepInRef.current = null;
      lastPoseInputRef.current = null;
      lastKihapKeyRef.current = null;
    }
    prevFormIdRef.current = form.id;

    // 1. Advance playback / paused step-in smoothly before posing this frame.
    if (playing) {
      stepInRef.current = null;
      const stepDuration = Math.max(1.2, step.endTime - step.startTime);
      const nextP = pLive + (delta * speed) / stepDuration;
      if (nextP >= 1.0) {
        if (state.voiceCoachEnabled && isVoiceCoachSpeaking()) {
          // Hold the completed stance until this position's audio explanation finishes.
          pLive = 1.0;
          state.setProgress(1.0);
        } else if (looping) {
          pLive = 0;
          state.setProgress(0);
        } else if (stepIndex < form.steps.length - 1) {
          // Advance step cleanly right now so the transition snapshot happens
          // on this exact frame with p=0 (zero 1-frame stall or snap).
          state.nextStep();
          stepIndex = stepIndex + 1;
          step = form.steps[stepIndex];
          pLive = 0;
        } else {
          // End of form: smoothly perform Baro (return to Step 0 Ready Stance) and pause cleanly.
          state.nextStep();
          state.pause();
          stepIndex = 0;
          step = form.steps[0];
          stepInRef.current = {
            elapsedSec: 0,
            durSec: STEP_IN_BASE_SEC / Math.max(0.25, speed),
          };
          pLive = 0;
        }
      } else {
        pLive = nextP;
        state.setProgress(nextP);
      }
    } else if (prevStepIndexRef.current >= 0 && prevStepIndexRef.current !== stepIndex) {
      // User clicked Next / Prev / Step scrubber while paused: glide smoothly.
      stepInRef.current = {
        elapsedSec: 0,
        durSec: STEP_IN_BASE_SEC / Math.max(0.25, speed),
      };
      pLive = 0;
    } else if (stepInRef.current) {
      stepInRef.current.elapsedSec += delta;
      const t = Math.min(1, stepInRef.current.elapsedSec / stepInRef.current.durSec);
      pLive = t;
      state.setProgress(t);
      if (t >= 1) {
        stepInRef.current = null;
      }
    }

    const stepChangedThisFrame = prevStepIndexRef.current !== stepIndex;

    // ── Detect step change and snapshot the LIVE current pose for gliding ──
    if (stepChangedThisFrame) {
      if (prevStepIndexRef.current >= 0) {
        const prevStep = form.steps[prevStepIndexRef.current];
        if (prevStep) {
          // Use the avatar's ACTUAL current world transform and skeleton state
          // so forward, backward, and arbitrary step jumps glide from where the
          // character really stands (never teleporting to currentStepIndex - 1).
          root.updateMatrixWorld(true);
          const leftAnkle = solver.worldPosition('LeftFoot', new THREE.Vector3());
          const rightAnkle = solver.worldPosition('RightFoot', new THREE.Vector3());
          const leftToe = solver.worldPosition('LeftToeBase', new THREE.Vector3()).sub(leftAnkle).normalize();
          const rightToe = solver.worldPosition('RightToeBase', new THREE.Vector3()).sub(rightAnkle).normalize();

          const prevInput = lastPoseInputRef.current ?? studentPoseInputForStep(prevStep, 1);
          const prevArms = armTargetsAt(prevInput, prevInput.progress);
          const finish = finishStanceState(prevInput, prevInput.progress);
          const prevRootPos = root.position.clone();
          const prevRootRotY = root.rotation.y;
          const prevYawDeg = THREE.MathUtils.radToDeg(prevRootRotY);
          const isSequentialForward = prevStepIndexRef.current === stepIndex - 1;
          const rawTurnDeg =
            isSequentialForward && step.turnDeltaDeg !== undefined
              ? step.turnDeltaDeg
              : shortestYawDeltaDeg(prevYawDeg, step.bodyRotationY);
          const footTravel = footTravelForStep(prevStep, step);
          // For >180° turns (e.g. Kicho Il Bu 270° turns), orbit the sweeping
          // back foot and pelvis smoothly around the anchored front pivot foot.
          const orbitPivot =
            Math.abs(rawTurnDeg) > 180
              ? {
                  pivotWorld: (footTravel.right === 'pivot' ? rightAnkle : leftAnkle).clone(),
                  turnSign: (rawTurnDeg >= 0 ? 1 : -1) as 1 | -1,
                }
              : undefined;

          entryRef.current = {
            prevAnkleWorld: { left: leftAnkle, right: rightAnkle },
            prevToeDirWorld: { left: leftToe, right: rightToe },
            prevPelvisDrop: finish.pelvisDrop,
            prevTorsoYawDeg: finish.torsoYawDeg,
            prevHipShare: finish.hipShare,
            prevArms,
            window: 0.55,
            footTravel,
            facingDeltaDeg: Math.sign(rawTurnDeg) * Math.min(90, Math.abs(rawTurnDeg)),
            targetRoot: new THREE.Matrix4()
              .makeRotationY((step.bodyRotationY * Math.PI) / 180)
              .setPosition(step.floorPosition[0] * 0.75, 0, step.floorPosition[1] * 0.75),
            prevRootPos,
            prevRootRotY,
            turnDeltaRad: THREE.MathUtils.degToRad(rawTurnDeg),
            orbitPivot,
          };
        }
      } else {
        // Initial mount: place directly on step 0's mark with no phantom glide.
        root.position.set(step.floorPosition[0] * 0.75, 0, step.floorPosition[1] * 0.75);
        root.rotation.y = (step.bodyRotationY * Math.PI) / 180;
        entryRef.current = null;
      }
      prevStepIndexRef.current = stepIndex;
    }

    const p = THREE.MathUtils.clamp(stepChangedThisFrame ? 0 : pLive, 0, 1);

    // Trigger standalone Kihap! shout SFX at punch impact (independent of Voice Coach).
    const kihapKey = `${form.id}:${step.stepNumber}`;
    if (!step.kiahp || p < 0.2) {
      if (lastKihapKeyRef.current === kihapKey && p < 0.2) {
        lastKihapKeyRef.current = null;
      }
    } else if (p >= 0.65 && lastKihapKeyRef.current !== kihapKey) {
      lastKihapKeyRef.current = kihapKey;
      playKihapSfx();
    }

    // Clear entry once the glide window finishes (or when looping a single step).
    if (entryRef.current && p >= entryRef.current.window) {
      entryRef.current = null;
    }
    if (looping && !stepChangedThisFrame && p === 0) {
      entryRef.current = null;
    }

    // 2. Root positioning: smooth progress-driven glide during entry window.
    const [floorX, floorZ] = step.floorPosition;
    const targetPos = new THREE.Vector3(floorX * 0.75, 0, floorZ * 0.75);
    const targetRotY = (step.bodyRotationY * Math.PI) / 180;
    const entry = entryRef.current;

    if (entry && p < entry.window) {
      const u = Math.min(1, p / entry.window);
      const su = u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
      const prevPos = entry.prevRootPos ?? targetPos;
      const prevRotY = entry.prevRootRotY ?? targetRotY;
      if (entry.orbitPivot) {
        root.position.copy(orbitXZ(prevPos, targetPos, entry.orbitPivot.pivotWorld, entry.orbitPivot.turnSign, su));
      } else {
        root.position.lerpVectors(prevPos, targetPos, su);
      }
      root.rotation.y =
        entry.turnDeltaRad !== undefined
          ? prevRotY + entry.turnDeltaRad * su
          : lerpAngle(prevRotY, targetRotY, su);
    } else {
      root.position.copy(targetPos);
      root.rotation.y = targetRotY;
    }

    // CRITICAL: sync world matrix BEFORE solving IK so ankles/wrists never solve
    // against a 1-frame-stale root transform.
    root.updateMatrixWorld(true);

    // 3. Pose the character for this frame.
    const poseInput = studentPoseInputForStep(step, p);
    if (entry) {
      poseInput.entry = entry;
    }
    applyStudentPose(solver, poseInput);
    lastPoseInputRef.current = poseInput;

    // The solver resets every bone to its bind pose, so the technique's hand shape
    // (fist, knifehand, palm, or spearhand) is applied on top of the finished pose.
    applyKukkiwonHandShape(bones, step.handShape ?? 'fist');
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
useGLTF.preload(SENSEI_MODEL_URL);