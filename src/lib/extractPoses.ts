import * as THREE from 'three';
import { PoomsaeStep, PoseKeyframe } from '../types';
import { quatToTriple, rotateLocal } from './pose';

/**
 * Convert the legacy procedural kinematics (AvatarMartialArtist's hardcoded
 * rotateX/rotateY/rotateZ chains) into exact PoseKeyframe data.
 *
 * The chains here mirror the procedural code 1:1. These extracted poses are
 * the STARTING POINT for Editor Mode: the current procedural look flattened
 * to data. Once a step is hand-tuned in the editor it no longer needs the
 * procedural code path.
 */

type Chains = Record<string, THREE.Quaternion>;

const L = 'Left';
const R = 'Right';

function sideOf(step: PoomsaeStep): 'left' | 'right' {
  return (step.englishTitle || '').toLowerCase().includes('left') ? 'left' : 'right';
}

const lerp = THREE.MathUtils.lerp;

/** Register a chain for a bone (get-or-create). */
function C(chains: Chains, bone: string): THREE.Quaternion {
  if (!chains[bone]) chains[bone] = new THREE.Quaternion();
  return chains[bone];
}

/** Build both keyframes for one step. p = motion fraction; 0 = chamber, 1 = execution. */
function poseAt(step: PoomsaeStep, p: number): PoseKeyframe {
  const chains: Chains = {};
  const side = sideOf(step);
  const strike = side === 'left' ? L : R;
  const guard = side === 'left' ? R : L;
  const titleLower = (step.englishTitle || '').toLowerCase();

  // ── Stance legs (mirroring the procedural code) ──
  if (step.actionType !== 'kick') {
    if (step.stanceType === 'front') {
      rotateLocal(C(chains, `${strike}UpLeg`), 'x', -0.55);
      rotateLocal(C(chains, `${strike}Leg`), 'x', 0.7);
      rotateLocal(C(chains, `${guard}UpLeg`), 'x', 0.25);
      rotateLocal(C(chains, `${guard}Leg`), 'x', -0.05);
    } else if (step.stanceType === 'walking' || step.stanceType === 'ready') {
      if (step.actionType !== 'ready') {
        rotateLocal(C(chains, `${strike}UpLeg`), 'x', -0.35);
        rotateLocal(C(chains, `${strike}Leg`), 'x', 0.35);
        rotateLocal(C(chains, `${guard}UpLeg`), 'x', 0.18);
        rotateLocal(C(chains, `${guard}Leg`), 'x', 0.08);
      }
    }
  }

  const snap = p < 0.55
    ? 0.5 * Math.pow(p / 0.55, 1.8)
    : 0.5 + 0.5 * Math.pow((p - 0.55) / 0.45, 0.45);

  // Hip/torso twist helper (spine1 rotateY, signed by side)
  const spineTwist = (y: number) => {
    rotateLocal(C(chains, 'Spine1'), 'y', side === 'left' ? -y : y);
  };

  if (step.actionType === 'punch') {
    // STRIKING arm
    rotateLocal(C(chains, `${strike}Arm`), 'z', lerp(0.5, strike === L ? -1.83 : 1.83, snap));
    rotateLocal(C(chains, `${strike}Arm`), 'x', lerp(1.4, 0.44, snap));
    rotateLocal(C(chains, `${strike}ForeArm`), 'x', 0.06);
    rotateLocal(C(chains, `${strike}Hand`), 'y', strike === L ? 1.57 : -1.57);
    // REACTION arm at hip
    rotateLocal(C(chains, `${guard}Arm`), 'x', 1.4);
    rotateLocal(C(chains, `${guard}Arm`), 'z', guard === L ? -0.26 : 0.26);
    rotateLocal(C(chains, `${guard}ForeArm`), 'z', guard === L ? 0.7 : -0.7);
    rotateLocal(C(chains, `${guard}ForeArm`), 'x', 0.26);
    rotateLocal(C(chains, `${guard}Hand`), 'y', guard === L ? 1.57 : -1.57);
    spineTwist(lerp(-0.15, 0.22, snap));
  } else if (step.actionType === 'block') {
    const isHigh = titleLower.includes('high') || titleLower.includes('얼굴');
    const isInner = titleLower.includes('inner') || titleLower.includes('안막기');
    if (isHigh) {
      rotateLocal(C(chains, `${strike}Arm`), 'x', lerp(1.2, -1.0, snap));
      rotateLocal(C(chains, `${strike}Arm`), 'z', lerp(0.3, strike === L ? 2.3 : -2.3, snap));
      rotateLocal(C(chains, `${strike}ForeArm`), 'x', lerp(0.5, -0.85, snap));
      rotateLocal(C(chains, `${strike}Hand`), 'y', strike === L ? -1.57 : 1.57);
      rotateLocal(C(chains, `${guard}Arm`), 'x', 1.4);
      rotateLocal(C(chains, `${guard}Arm`), 'z', guard === L ? -0.26 : 0.26);
      rotateLocal(C(chains, `${guard}ForeArm`), 'z', guard === L ? 0.7 : -0.7);
      rotateLocal(C(chains, `${guard}ForeArm`), 'x', 0.26);
      rotateLocal(C(chains, `${guard}Hand`), 'y', guard === L ? 1.57 : -1.57);
    } else if (isInner) {
      rotateLocal(C(chains, `${strike}Arm`), 'x', lerp(0.2, 0.4, snap));
      rotateLocal(C(chains, `${strike}Arm`), 'z', lerp(1.5, strike === L ? 0.85 : -0.85, snap));
      rotateLocal(C(chains, `${strike}ForeArm`), 'z', strike === L ? 1.2 : -1.2);
      rotateLocal(C(chains, `${strike}ForeArm`), 'x', 0.7);
      rotateLocal(C(chains, `${strike}Hand`), 'y', strike === L ? 1.57 : -1.57);
      rotateLocal(C(chains, `${guard}Arm`), 'x', 1.4);
      rotateLocal(C(chains, `${guard}Arm`), 'z', guard === L ? -0.26 : 0.26);
      rotateLocal(C(chains, `${guard}ForeArm`), 'z', guard === L ? 0.7 : -0.7);
      rotateLocal(C(chains, `${guard}ForeArm`), 'x', 0.26);
      rotateLocal(C(chains, `${guard}Hand`), 'y', guard === L ? 1.57 : -1.57);
    } else {
      // Low block
      rotateLocal(C(chains, `${strike}Arm`), 'x', lerp(0.5, 1.15, snap));
      rotateLocal(C(chains, `${strike}Arm`), 'z', lerp(0.8, strike === L ? 0.25 : -0.25, snap));
      rotateLocal(C(chains, `${strike}ForeArm`), 'x', lerp(1.5, 0.35, snap));
      rotateLocal(C(chains, `${strike}Hand`), 'y', lerp(0.5, strike === L ? 1.2 : -1.2, snap));
      rotateLocal(C(chains, `${guard}Arm`), 'x', lerp(1.1, 1.4, snap));
      rotateLocal(C(chains, `${guard}Arm`), 'z', lerp(0.1, guard === L ? -0.26 : 0.26, snap));
      rotateLocal(C(chains, `${guard}ForeArm`), 'z', guard === L ? 0.7 : -0.7);
      rotateLocal(C(chains, `${guard}ForeArm`), 'x', 0.26);
      rotateLocal(C(chains, `${guard}Hand`), 'y', guard === L ? 1.57 : -1.57);
    }
  } else if (step.actionType === 'kick') {
    // Front kick: same time-phased values, evaluated at p (chamber at p=0, snap at p=1)
    let kickFlex = 0;
    let kneeSnap = 0;
    let footStrike = 0;
    if (p < 0.35) {
      const t = p / 0.35;
      kickFlex = t * 1.55;
      kneeSnap = t * 2.1;
    } else if (p < 0.7) {
      const t = (p - 0.35) / 0.35;
      kickFlex = 1.55;
      kneeSnap = lerp(2.1, 0.1, t);
      footStrike = t * 0.6;
    } else {
      const t = (p - 0.7) / 0.3;
      kickFlex = lerp(1.55, 0.35, t);
      kneeSnap = lerp(0.1, 0.35, t);
    }
    rotateLocal(C(chains, `${strike}UpLeg`), 'x', -kickFlex);
    rotateLocal(C(chains, `${strike}Leg`), 'x', kneeSnap);
    rotateLocal(C(chains, `${strike}Foot`), 'x', -footStrike);
    rotateLocal(C(chains, `${guard}UpLeg`), 'x', 0.15);
    rotateLocal(C(chains, `${guard}Leg`), 'x', 0.2);
    // Combat guard arms
    rotateLocal(C(chains, `${L}Arm`), 'x', 0.85);
    rotateLocal(C(chains, `${L}Arm`), 'z', 0.65);
    rotateLocal(C(chains, `${L}ForeArm`), 'z', 0.85);
    rotateLocal(C(chains, `${L}ForeArm`), 'x', 0.65);
    rotateLocal(C(chains, `${R}Arm`), 'x', 0.85);
    rotateLocal(C(chains, `${R}Arm`), 'z', -0.65);
    rotateLocal(C(chains, `${R}ForeArm`), 'z', -0.85);
    rotateLocal(C(chains, `${R}ForeArm`), 'x', 0.65);
  }

  const bones: Record<string, [number, number, number]> = {};
  for (const [chain, q] of Object.entries(chains)) {
    const bone = `mixamorig${chain}`;
    const t = quatToTriple(q);
    if (Math.abs(t[0]) > 1e-4 || Math.abs(t[1]) > 1e-4 || Math.abs(t[2]) > 1e-4) {
      bones[bone] = [Number(t[0].toFixed(4)), Number(t[1].toFixed(4)), Number(t[2].toFixed(4))];
    }
  }
  return { bones };
}

export function extractStepPoses(step: PoomsaeStep): { chamber: PoseKeyframe; execution: PoseKeyframe } {
  return { chamber: poseAt(step, 0), execution: poseAt(step, 1) };
}

/** Build a whole-form poses.json content for the current catalog. */
export function extractAllForms(forms: { id: string; steps: PoomsaeStep[] }[]): string {
  const poses: Record<string, { chamber: PoseKeyframe; execution: PoseKeyframe }> = {};
  for (const f of forms) {
    for (const s of f.steps) {
      poses[`${f.id}/step${s.stepNumber}`] = extractStepPoses(s);
    }
  }
  return JSON.stringify({ version: 1, comment: 'Auto-extracted from procedural kinematics. Tune per-step in Editor Mode.', poses }, null, 2);
}
