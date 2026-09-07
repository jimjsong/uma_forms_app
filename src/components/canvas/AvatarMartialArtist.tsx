import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useEditorStore } from '../../store/useEditorStore';
import { EDITOR_JOINTS } from '../../data/editorJoints';
import { resolveStepPoses } from '../../lib/poseResolve';
import { poseToQuatMap, blendQuatMaps, snapCurve, lerpAngle } from '../../lib/pose';

// ══════════════════════════════════════════════════════════════════════════════
// OFFICIAL KUKKIWON FIST (바른 주먹 - Barun Jumeok)
// Finger/thumb bones are NOT pose-driven. They are reset to the bind pose and
// clenched fresh every frame: accumulating rotateX() on top of a still-clenched
// quaternion (what the old code did) spirals the fingers and reads as flapping.
// ══════════════════════════════════════════════════════════════════════════════
function applyKukkiwonFists(
  bones: Map<string, THREE.Bone>,
  restQuats: Map<string, THREE.Quaternion>
) {
  ['Left', 'Right'].forEach((side) => {
    const isLeft = side === 'Left';
    ['Index', 'Middle', 'Ring', 'Pinky'].forEach((finger) => {
      const b1 = bones.get(`mixamorig${side}Hand${finger}1`);
      const b2 = bones.get(`mixamorig${side}Hand${finger}2`);
      const b3 = bones.get(`mixamorig${side}Hand${finger}3`);
      if (b1) { b1.quaternion.copy(restQuats.get(b1.name) ?? b1.quaternion); b1.rotateX(1.35); }
      if (b2) { b2.quaternion.copy(restQuats.get(b2.name) ?? b2.quaternion); b2.rotateX(1.52); }
      if (b3) { b3.quaternion.copy(restQuats.get(b3.name) ?? b3.quaternion); b3.rotateX(1.26); }
    });
    const t1 = bones.get(`mixamorig${side}HandThumb1`);
    const t2 = bones.get(`mixamorig${side}HandThumb2`);
    const t3 = bones.get(`mixamorig${side}HandThumb3`);
    // Thumb tucks across the OUTSIDE of the curled index/middle fingers.
    // Angles found by geometric search against the bind rig (thumb tip lands
    // ~0.33 units from the index/middle knuckle row, vs 2.5 for the old values).
    // KNOWN LIMIT (verified 2026-09-06): sensei.glb hands are a Tripo scan
    // with ~361 hand verts and NO individually-modelled fingers/thumb, so no
    // thumb rotation can produce a wrapped-thumb look — at normal zoom the
    // hands read as closed blobs either way. Upgrade the mesh for real fists.
    if (t1) {
      t1.quaternion.copy(restQuats.get(t1.name) ?? t1.quaternion);
      t1.rotateY(isLeft ? 1.3 : -1.3);
    }
    if (t2) { t2.quaternion.copy(restQuats.get(t2.name) ?? t2.quaternion); t2.rotateX(0.8); }
    if (t3) { t3.quaternion.copy(restQuats.get(t3.name) ?? t3.quaternion); t3.rotateX(1.4); }
  });
}

const FINGER_RE = /Hand(Thumb|Index|Middle|Ring|Pinky)\d$/;

export const AvatarMartialArtist = () => {
  const isMirrorMode = usePlayerStore((s) => s.isMirrorMode);

  // Load authentic martial artist sensei model
  const gltf = useGLTF('/models/sensei.glb');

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

  // Bone lookup cache & bind-pose quaternions
  const bonesRef = useRef<Map<string, THREE.Bone>>(new Map());
  const restQuatsRef = useRef<Map<string, THREE.Quaternion>>(new Map());

  useEffect(() => {
    bonesRef.current.clear();
    restQuatsRef.current.clear();
    clonedScene.traverse((child) => {
      if ((child as THREE.Bone).isBone) {
        const bone = child as THREE.Bone;
        bonesRef.current.set(bone.name, bone);
        restQuatsRef.current.set(bone.name, bone.quaternion.clone());
      }
    });
    // Bone set changed: reset the live pose state
    liveQuats.current.clear();
  }, [clonedScene]);

  const rootGroupRef = useRef<THREE.Group>(null);

  // Persistent live pose state (bone -> quaternion). Poses are smoothed INTO
  // rather than set, so step changes and editor edits morph smoothly.
  const liveQuats = useRef<Map<string, THREE.Quaternion>>(new Map());
  const mapA = useMemo(() => new Map<string, THREE.Quaternion>(), []);
  const mapB = useMemo(() => new Map<string, THREE.Quaternion>(), []);
  const mapOut = useMemo(() => new Map<string, THREE.Quaternion>(), []);

  useFrame((_, delta) => {
    const ps = usePlayerStore.getState();
    const ed = useEditorStore.getState();
    const step = ps.currentForm.steps[ps.currentStepIndex];
    if (!step || !rootGroupRef.current) return;

    // 1. Playback ticker
    let progressUsed = ps.progress;
    if (ps.isPlaying) {
      const stepDuration = Math.max(1.0, step.endTime - step.startTime);
      const newProgress = ps.progress + (delta * ps.playbackSpeed) / stepDuration;
      if (newProgress >= 1.0) {
        if (ps.isLoopingStep) {
          progressUsed = 0;
          ps.setProgress(0);
        } else if (ps.currentStepIndex < ps.currentForm.steps.length - 1) {
          progressUsed = 0;
          ps.nextStep();
        } else {
          progressUsed = 1.0;
          ps.setProgress(1.0);
          ps.pause();
        }
      } else {
        progressUsed = newProgress;
        ps.setProgress(newProgress);
      }
    }

    const root = rootGroupRef.current;
    const bones = bonesRef.current;
    const restQuats = restQuatsRef.current;
    if (bones.size === 0 || restQuats.size === 0) return;

    const editMode = ed.mode === 'edit';
    const poses = resolveStepPoses(ps.currentForm.id, step);

    // 2. Root target (floor position + optional per-keyframe deltas)
    const kfRoot = editMode
      ? ed.target === 'chamber'
        ? poses.chamber
        : poses.execution
      : undefined;
    const alpha = ed.smoothTransitions ? 1 - Math.exp(-delta * 7) : 1;
    const tx = step.floorPosition[0] * 0.75 + (kfRoot?.rootPosition?.[0] ?? 0);
    const tz = step.floorPosition[1] * 0.75 + (kfRoot?.rootPosition?.[2] ?? 0);
    root.position.x += (tx - root.position.x) * alpha;
    root.position.z += (tz - root.position.z) * alpha;

    // 3. Heading (shortest-path yaw smoothing)
    const targetYaw =
      (step.bodyRotationY * Math.PI) / 180 + (kfRoot?.rootRotationY ?? 0);
    root.rotation.y = lerpAngle(root.rotation.y, targetYaw, alpha);

    // 4. Pose target for this frame
    let targetMap: Map<string, THREE.Quaternion> | null = null;
    if (editMode) {
      // Static view of the keyframe being edited (or its blend via scrub)
      const kf = ed.target === 'chamber' ? poses.chamber : poses.execution;
      if (kf) {
        poseToQuatMap(kf, restQuats, mapOut);
        targetMap = mapOut;
      }
    } else if (poses.chamber && poses.execution) {
      // Chamber -> execution along the Taekwondo power curve
      poseToQuatMap(poses.chamber, restQuats, mapA);
      poseToQuatMap(poses.execution, restQuats, mapB);
      blendQuatMaps(mapA, mapB, snapCurve(progressUsed), mapOut);
      targetMap = mapOut;
    } else {
      const kf = poses.execution ?? poses.chamber;
      if (kf) {
        poseToQuatMap(kf, restQuats, mapOut);
        targetMap = mapOut;
      }
    }

    // 5. Pose update. TWO categories of bones:
    //    (a) Pose-driven: the ones in the target map plus all editor joints.
    //        Smoothed in liveQuats state — persistent across frames, reset to
    //        bind whenever a pose no longer mentions them (so removing a pose
    //        or switching to a bind-pose step morphs back cleanly).
    //    (b) Everything else (fingers, Toe_Ends, HeadTop_End): NOT smoothed.
    //        They are reset to bind fresh each frame below. Writing smoothed
    //        quats to them caused flapping: their fist clamp accumulated on
    //        top of the still-clamped previous frame, spiraling, while the
    //        slerp target stayed at bind.
    const driven = (name: string) => targetMap!.has(name) || EDITOR_JOINTS.some((j) => name === `mixamorig${j}`);

    if (targetMap) {
      for (const [name, bone] of bones) {
        if (FINGER_RE.test(name)) continue; // handled by applyKukkiwonFists below
        const restQ = restQuats.get(name);
        if (!restQ) continue;
        if (!driven(name)) {
          // (b) non-driving bone: hold bind pose exactly, and drop its (stale)
          // live state so it can morph from bind if it ever becomes driven.
          bone.quaternion.copy(restQ);
          liveQuats.current.delete(name);
          continue;
        }
        // (a) driven bone: live state starts from bind, slerps toward target
        const targetQ = targetMap.get(name) ?? restQ;
        let live = liveQuats.current.get(name);
        if (!live) {
          live = restQ.clone();
          liveQuats.current.set(name, live);
        }
        live.slerp(targetQ, alpha);
        bone.quaternion.copy(live);
      }
    }
    applyKukkiwonFists(bones, restQuats);
  });

  return (
    <group
      ref={rootGroupRef}
      scale={isMirrorMode ? [-1, 1, 1] : [1, 1, 1]}
      position={[0, 0, 0]}
    >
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
