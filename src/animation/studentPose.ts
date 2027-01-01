import * as THREE from 'three';
import type { PoseSolver } from './kinematics';
import type { StanceOverride, TechniqueId } from '../types';
import { bodyVolume, bodyPenetration, projectOutOfBody, type Capsule } from './bodyVolume';

/**
 * Authoritative body poses for the student view.
 *
 * A pose is described the way a coach describes it — "the blocking fist ends
 * here", "the pelvis drops this far", "the kicking foot snaps to chest height" —
 * and the `PoseSolver` turns those world-space targets into bone rotations via
 * analytic two-bone IK. Nothing in this file depends on the model's bone axis
 * conventions, so a pose cannot silently mirror, invert, or fold the wrong way.
 *
 * Coordinate convention (the rig's own metre/body frame, before the root yaw):
 *   +X = the practitioner's LEFT, +Y = up, +Z = forward (the way they face)
 * All numbers are metres, measured from `public/models/sensei.glb`:
 *   ankle joint y = 0.097, hip joint y = 0.789, thigh 0.377, shin 0.326,
 *   shoulder at (±0.23, 1.347, -0.075), shoulder→wrist reach 0.44,
 *   foot (ankle→toe joint) offset ≈ (0, -0.086, 0.151), length 0.174.
 */

export type TechniqueSide = 'left' | 'right';
export type StanceKind = 'walking' | 'front' | 'back' | 'horse' | 'tiger' | 'closed' | 'cross' | 'parallel';
export type BlockHeight = 'low' | 'middle' | 'high';

export interface StudentPoseInput {
  actionType: 'block' | 'punch' | 'kick' | 'ready' | 'strike';
  blockHeight?: BlockHeight;
  /** Canonical technique ID from `TECHNIQUE_LIBRARY` for unambiguous pose dispatch. */
  techniqueId?: TechniqueId;
  techniqueSide: TechniqueSide;
  stanceKind: StanceKind;
  stanceLead: TechniqueSide | 'neutral';
  /** 0 → chamber, 1 → technique complete. */
  progress: number;
  /** Per-step stance geometry (a forward stance for the low block, say). */
  stanceOverride?: StanceOverride;
  /** Present while a step boundary is being crossed. */
  entry?: TransitionEntry;
}

/** How one foot travels into the next stance. */
export type FootTravel = 'step' | 'sweep' | 'pivot';

/** The arm targets a step holds at a given progress, for blending across a boundary. */
export interface ArmTargets {
  technique: ArmTarget;
  off: ArmTarget;
  /** Physical side targets so blending across a step boundary never swaps left and right arms. */
  left: ArmTarget;
  right: ArmTarget;
}

/**
 * What the pose needs to know about the step it is coming from.
 *
 * The boundary between two steps is the one place a step-based player cannot
 * derive everything from the current step: the avatar has to travel from where
 * the last technique *actually left it* — its feet, its pelvis, its arms — into
 * the new stance.
 */
export interface TransitionEntry {
  /** Ankle positions the previous step finished with, in world space. */
  prevAnkleWorld: { left: THREE.Vector3; right: THREE.Vector3 };
  /** Optional previous world-space toe directions (ankle → toe) so feet rotate smoothly without snapping. */
  prevToeDirWorld?: { left: THREE.Vector3; right: THREE.Vector3 };
  prevPelvisDrop: number;
  prevTorsoYawDeg: number;
  prevHipShare?: number;
  prevArms: ArmTargets;
  /** Progress at which the entry blend is complete. */
  window: number;
  /** How each foot gets there: a lifted step, a sweep, or a pivot in place. */
  footTravel?: { left: FootTravel; right: FootTravel };
  /** Signed heading change for this boundary, in degrees (head leads it). */
  facingDeltaDeg?: number;
  /**
   * The transform the step *ends* at. Foot destinations are resolved against it
   * so a pivoting foot holds its spot while the body turns.
   */
  targetRoot?: THREE.Matrix4;
  /** Root position and yaw where this transition began (used by AvatarMartialArtist). */
  prevRootPos?: THREE.Vector3;
  prevRootRotY?: number;
  /** Optional explicit signed yaw delta in radians (e.g. +3π/2 for a 270° spin). */
  turnDeltaRad?: number;
  /**
   * Optional pivot-foot orbit for >180° turns (such as Kicho Il Bu's 270° turns):
   * keeps the planted pivot foot anchored while the sweeping foot and pelvis
   * orbit around it in `turnSign` (+1 counter-clockwise, -1 clockwise).
   */
  orbitPivot?: { pivotWorld: THREE.Vector3; turnSign: 1 | -1 };
}

/**
 * Orbits a world XZ point around `pivot` in `turnSign` (+1 CCW / left, -1 CW / right)
 * while blending radius and height linearly. Prevents a 270° sweeping back foot
 * from cutting straight across the planted front pivot foot.
 */
export function orbitXZ(
  from: THREE.Vector3,
  to: THREE.Vector3,
  pivot: THREE.Vector3,
  turnSign: 1 | -1,
  t: number
): THREE.Vector3 {
  const fx = from.x - pivot.x;
  const fz = from.z - pivot.z;
  const tx = to.x - pivot.x;
  const tz = to.z - pivot.z;
  const rFrom = Math.hypot(fx, fz);
  const rTo = Math.hypot(tx, tz);
  if (rFrom < 1e-4 || rTo < 1e-4) {
    return from.clone().lerp(to, t);
  }
  const aFrom = Math.atan2(fx, fz);
  const aTo = Math.atan2(tx, tz);
  let da = aTo - aFrom;
  if (turnSign > 0) {
    while (da <= 0) da += 2 * Math.PI;
    while (da > 2 * Math.PI) da -= 2 * Math.PI;
  } else {
    while (da >= 0) da -= 2 * Math.PI;
    while (da < -2 * Math.PI) da += 2 * Math.PI;
  }
  const a = aFrom + da * t;
  const r = rFrom + (rTo - rFrom) * t;
  return new THREE.Vector3(
    pivot.x + Math.sin(a) * r,
    from.y + (to.y - from.y) * t,
    pivot.z + Math.cos(a) * r
  );
}

const UP = new THREE.Vector3(0, 1, 0);

const ANKLE_HEIGHT = 0.097;
/** Ankle → toe joint offset in the bind pose (a flat foot). */
const FLAT_FOOT_OFFSET = new THREE.Vector3(0, -0.086, 0.151);
/** Distance from the ankle joint to the toe joint. */
const FOOT_LENGTH = FLAT_FOOT_OFFSET.length();

/** Where the front snap kick's phases fall, in step progress. */
export const KICK_PHASE = { chamberEnd: 0.36, impactEnd: 0.58 };

/**
 * Knee pole for an airborne kicking leg: up and forward so the knee leads the
 * front snap kick cleanly through chamber, full chest-height extension, and
 * re-chamber without ever approaching collinearity with the hip→ankle axis.
 */
const AIRBORNE_LEG_POLE = new THREE.Vector3(0, 0.82, 0.57).normalize();

/**
 * Shoulder → wrist reach, measured on this rig: humerus 0.181 + forearm 0.259.
 * A human of the same height has ~0.56 m, so this rig's arms are ~40% short in
 * the upper arm — which makes far-hip chambers and cross-body low blocks
 * geometrically impossible and must be respected when authoring targets.
 */
const ARM_LENGTH_M = 0.44;

/**
 * Anatomical knee pole for a planted leg: a human knee hinges strictly forward
 * along the direction the foot points (never backward behind the hip→ankle line).
 *
 * Projecting the foot's horizontal forward direction perpendicular to the
 * hip→ankle axis automatically places a front-stance lead knee over the lead
 * ankle and keeps a rear leg bending naturally forward along its turned-out
 * toe line (preventing backward/inverted "flamingo" knees), while staying C∞
 * smooth as a leg glides from rear to front across step transitions.
 */
function plantedKneePole(
  hip: THREE.Vector3,
  ankle: THREE.Vector3,
  footForward: THREE.Vector3,
  worldForward: THREE.Vector3
): THREE.Vector3 {
  const axis = new THREE.Vector3().subVectors(ankle, hip);
  if (axis.lengthSq() < 1e-9) return worldForward.clone();
  const axisDir = axis.normalize();

  // Horizontal foot facing direction (falls back to body forward if degenerate).
  const horiz = new THREE.Vector3(footForward.x, 0, footForward.z);
  if (horiz.lengthSq() < 1e-6) {
    horiz.set(worldForward.x, 0, worldForward.z);
  }
  if (horiz.lengthSq() < 1e-6) return worldForward.clone();
  horiz.normalize();

  // Guarantee the pole always lies in the body's forward hemisphere so even a
  // sharply turned-out rear foot (up to ~82° in Back Stance) bends cleanly over
  // its own toe line without ever inverting backward.
  const bodyFwd = new THREE.Vector3(worldForward.x, 0, worldForward.z).normalize();
  if (horiz.dot(bodyFwd) < 0.08) {
    horiz.lerp(bodyFwd, 0.75).normalize();
  }

  const pole = horiz.clone().projectOnPlane(axisDir);
  if (pole.lengthSq() > 1e-6) return pole.normalize();
  return bodyFwd.clone().projectOnPlane(axisDir).normalize();
}

interface StanceGeometry {
  /** Ankle positions in body coordinates for the lead and rear foot. */
  leadZ: number;
  rearZ: number;
  leadX: number;
  rearX: number;
  /** How far the pelvis sinks, in metres. */
  pelvisDrop: number;
  leadToeOutDeg: number;
  rearToeOutDeg: number;
  /** Shoulder line rotation into the technique (half-facing stance). */
  torsoYawDeg: number;
}

/**
 * Stance measurements: a walking stance is ~1.5 foot lengths deep and a front
 * stance ~2.5, with the rear foot turned out. The pelvis sinks by an amount the
 * leg geometry can actually reach, which is what keeps both feet on the mat
 * instead of the model hovering or sinking through it.
 */
const STANCES: Record<StanceKind, StanceGeometry> = {
  parallel: {
    leadZ: 0,
    rearZ: 0,
    // Shoulder width follows *this* rig: its shoulder joints measure 0.459 m
    // apart, so half of that is where the ankles go — not an assumed 0.35 m.
    leadX: 0.23,
    rearX: 0.23,
    pelvisDrop: 0,
    leadToeOutDeg: 0,
    rearToeOutDeg: 0,
    torsoYawDeg: 0,
  },
  walking: {
    leadZ: 0.26,
    rearZ: -0.24,
    leadX: 0.1,
    rearX: 0.13,
    pelvisDrop: 0.05,
    leadToeOutDeg: 0,
    rearToeOutDeg: 0,
    torsoYawDeg: 8,
  },
  front: {
    leadZ: 0.31,
    rearZ: -0.49,
    // Shoulder-width apart (0.46 m total, matching rig's 0.459 m shoulders),
    // deep pelvis drop for a strong front-knee bend (~111° interior) and long straight rear leg (~162°),
    // with both feet parallel and facing straight forward.
    leadX: 0.23,
    rearX: 0.23,
    pelvisDrop: 0.22,
    leadToeOutDeg: 0,
    rearToeOutDeg: 0,
    torsoYawDeg: 0,
  },
  back: {
    // Dwi-kubi (뒷굽이 서기): 70% weight over the deeply bent rear leg with
    // hip, knee, and 80° turned-out toes stacked vertically, front foot aligned
    // heel-to-heel with the back heel (L-stance), hips and shoulders aligned
    // facing ~65° sideways along the front leg while head looks forward.
    leadZ: 0.47,
    rearZ: -0.11,
    leadX: -0.06,
    rearX: 0.07,
    pelvisDrop: 0.16,
    leadToeOutDeg: 0,
    rearToeOutDeg: 80,
    torsoYawDeg: -65,
  },
  horse: {
    // Kima-jase / Juchum Seogi (기마자세 / 주춤서기): wide 50/50 horseback
    // riding straddle along the line of travel, feet parallel pointing 90°
    // sideways, hips & chest square sideways, knees deeply bent (~106°) over
    // the toes, head turned 90° to look straight down the attack line.
    leadZ: 0.36,
    rearZ: -0.36,
    leadX: 0,
    rearX: 0,
    pelvisDrop: 0.2,
    leadToeOutDeg: -90,
    rearToeOutDeg: 90,
    torsoYawDeg: -90,
  },
  tiger: {
    // Beom-seogi (범서기): compact, coiled 10/90 Tiger/Cat Stance with weight
    // settled deep over the bent rear leg and the front foot light and close.
    leadZ: 0.24,
    rearZ: -0.1,
    leadX: 0.05,
    rearX: 0.09,
    pelvisDrop: 0.14,
    leadToeOutDeg: 0,
    rearToeOutDeg: 35,
    torsoYawDeg: -22,
  },
  closed: {
    // Moa-seogi (모아서기): feet brought closely together, knees straight.
    leadZ: 0,
    rearZ: 0,
    leadX: 0.1,
    rearX: 0.1,
    pelvisDrop: 0,
    leadToeOutDeg: 2,
    rearToeOutDeg: 2,
    torsoYawDeg: 0,
  },
  cross: {
    // Kkoa-seogi (꼬아서기): front foot anchored forward, rear foot tucked closely
    // behind for compact rotational stability (e.g. Taegeuk 5 & Koryo).
    leadZ: 0.18,
    rearZ: -0.14,
    leadX: 0.09,
    rearX: 0.03,
    pelvisDrop: 0.12,
    leadToeOutDeg: 10,
    rearToeOutDeg: 32,
    torsoYawDeg: -20,
  },
};

type Vec3 = [number, number, number];

/** Where one arm ends up, where its elbow bulges, and how the hand is rolled. */
interface ArmTarget {
  /** Wrist position in body coordinates. */
  wrist: Vec3;
  /**
   * Alternative to `wrist` for strikes: extend from the *live* shoulder along a
   * direction for a length. The torso's own rotation then carries the strike,
   * and lock-out is guaranteed.
   */
  reach?: { direction: Vec3; length: number };
  /**
   * Deferred world-space blend between two targets (used when either end uses
   * shoulder-relative `reach`, so `t=0` starts at `a` instead of snapping to `b.reach`).
   */
  blend?: { a: ArmTarget; b: ArmTarget; t: number; bow?: number };
  /** Direction the elbow bulges. */
  pole: Vec3;
  /** The direction the back of the hand faces. */
  rollUp: Vec3;
}

/** Side token → the prefix the rig's bone names use ('left' → 'Left'). */
const boneSide = (side: TechniqueSide) => (side === 'left' ? 'Left' : 'Right');

const sideSign = (side: TechniqueSide) => (side === 'left' ? 1 : -1);
const otherSide = (side: TechniqueSide): TechniqueSide => (side === 'left' ? 'right' : 'left');

// ── easing ───────────────────────────────────────────────────────────────────

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smoothstep = (t: number) => t * t * (3 - 2 * t);

/**
 * Taekwondo power curve: a controlled wind-up into the chamber, then an
 * explosive snap that locks at the end of the movement.
 */
function powerCurve(p: number, chamberEnd = 0.5, windUpShare = 0.35): number {
  if (p <= chamberEnd) return windUpShare * smoothstep(clamp01(p / chamberEnd));
  const u = clamp01((p - chamberEnd) / (1 - chamberEnd));
  return windUpShare + (1 - windUpShare) * (1 - Math.pow(1 - u, 2.4));
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/**
 * Blend two directions along the short arc.
 *
 * "Palm up" and "palm down" are antipodal, so a linear blend passes through the
 * zero vector and the hand snaps through a garbage orientation — measured as
 * 177° and 180° single-frame rotations on the low block and the punch. Rotating
 * one onto the other keeps the intermediate direction real; exactly antipodal
 * inputs have no plane to rotate in, so they swing through a perpendicular axis.
 */
const slerpDir = (a: Vec3, b: Vec3, t: number, preferredMid?: Vec3): Vec3 => {
  const va = new THREE.Vector3(a[0], a[1], a[2]).normalize();
  const vb = new THREE.Vector3(b[0], b[1], b[2]).normalize();
  const dot = THREE.MathUtils.clamp(va.dot(vb), -1, 1);
  if (dot > 0.9995) return [va.x, va.y, va.z];
  if (dot < -0.9995) {
    // Antipodal roll (e.g. palm-up chamber <-> palm-down punch): pass through
    // the anatomical lateral-outside midpoint so the thumb sweeps over the top
    // (natural pronation/supination) for both left (+X) and right (-X) arms.
    if (preferredMid) {
      const mid = new THREE.Vector3(preferredMid[0], preferredMid[1], preferredMid[2]);
      const tangent = mid.addScaledVector(va, -mid.dot(va));
      if (tangent.lengthSq() > 1e-6) {
        tangent.normalize();
        const swung = va
          .clone()
          .multiplyScalar(Math.cos(Math.PI * t))
          .addScaledVector(tangent, Math.sin(Math.PI * t));
        return [swung.x, swung.y, swung.z];
      }
    }
    const axis = new THREE.Vector3(1, 0, 0).cross(va);
    if (axis.lengthSq() < 1e-6) axis.set(0, 1, 0).cross(va);
    const swung = va.clone().applyAxisAngle(axis.normalize(), Math.PI * t);
    return [swung.x, swung.y, swung.z];
  }
  const angle = Math.acos(dot);
  const out = va
    .clone()
    .multiplyScalar(Math.sin((1 - t) * angle) / Math.sin(angle))
    .addScaledVector(vb, Math.sin(t * angle) / Math.sin(angle));
  return [out.x, out.y, out.z];
};

/**
 * Blend two arm targets along an arc that stays clear of the torso.
 *
 * A straight line from an ear-height chamber to a low finish passes through the
 * chest, and the body-volume projection then shoved the fist aside mid-blend —
 * measured as a 0.21 m hand jump at 78% of a low block. Bowing the path forward
 * keeps the fist in front of the body the whole way, which is the path the
 * technique actually travels.
 */
const sweepArm = (
  a: ArmTarget,
  b: ArmTarget,
  t: number,
  side: TechniqueSide,
  bowAmp = 0.16
): ArmTarget => {
  const ct = clamp01(t);
  const bow = bowAmp * Math.sin(Math.PI * ct);
  const straight = lerpArm(a, b, ct, side);
  if (straight.blend) {
    return {
      ...straight,
      blend: { ...straight.blend, bow },
    };
  }
  return {
    ...straight,
    wrist: [straight.wrist[0], straight.wrist[1], straight.wrist[2] + bow],
  };
};

const lerpArm = (
  a: ArmTarget,
  b: ArmTarget,
  t: number,
  side: TechniqueSide,
  rollMid?: Vec3
): ArmTarget => {
  const ct = clamp01(t);
  const needsDeferredBlend = Boolean(a.reach || b.reach || a.blend || b.blend);
  const lateralMid: Vec3 = rollMid ?? [sideSign(side), 0, 0];
  return {
    wrist: lerp3(a.wrist, b.wrist, ct),
    pole: slerpDir(a.pole, b.pole, ct),
    rollUp: slerpDir(a.rollUp, b.rollUp, ct, lateralMid),
    ...(needsDeferredBlend ? { blend: { a, b, t: ct } } : {}),
  };
};

// ── arm target tables ────────────────────────────────────────────────────────
// Every wrist target sits inside the 0.44 m shoulder→wrist sphere; anything
// beyond it is clamped by the IK (which would look like a locked-out arm), so
// these numbers are the contract that keeps punches and blocks reachable.

/**
 * Fist chambered tightly beside the rib cage, palm up (back of hand down) —
 * drops with the stance's `pelvisDrop` so Left and Right Forward Stances mirror
 * `ribGuard` at the exact same rib-cage height (0.19 m below the shoulder)
 * without drifting into the torso during -31° punch hip rotation.
 */
function hipChamber(side: TechniqueSide, pelvisDrop = 0.05, torsoYawDeg = 0): ArmTarget {
  const s = sideSign(side);
  if (torsoYawDeg !== 0) {
    // Side-facing Back Stance reaction arm: identical shoulder-relative rib-cage
    // chamber to front middle punch / ribGuard, rotated into the side-facing
    // torso plane so the elbow pulls tightly back behind the ribs (no straight arm or flare).
    const yawRad = THREE.MathUtils.degToRad(torsoYawDeg);
    const delta = new THREE.Vector3(0.03 * s, -0.19, 0.055).applyAxisAngle(UP, yawRad);
    const length = delta.length();
    const dir = delta.clone().normalize();
    const baseWrist = new THREE.Vector3(0.255 * s, 1.157 - pelvisDrop, -0.02).applyAxisAngle(UP, yawRad);
    const basePole = new THREE.Vector3(0.25 * s, -0.3, -0.92).applyAxisAngle(UP, yawRad);
    return {
      wrist: [baseWrist.x, baseWrist.y, baseWrist.z],
      reach: { direction: [dir.x, dir.y, dir.z], length },
      pole: [basePole.x, basePole.y, basePole.z],
      rollUp: [0, -1, 0], // palm up, back of hand facing downward
    };
  }
  return {
    wrist: [0.255 * s, 1.157 - pelvisDrop, -0.02],
    pole: [0.6 * s, -0.25, -0.76],
    rollUp: [0, -1, 0], // palm up, back of hand facing downward
  };
}

/** Fist drawn forward past the hip, used as the pull-in point for a strike. */
function pullIn(side: TechniqueSide, pelvisDrop = 0.05, torsoYawDeg = 0): ArmTarget {
  const s = sideSign(side);
  if (torsoYawDeg !== 0) {
    // Side-facing stance (e.g. Horseback Riding Stance): hold the reaction fist
    // out in front of the sideways-facing chest on its own side so pulling back
    // to the ribs stays clear of the trunk.
    const yawRad = THREE.MathUtils.degToRad(torsoYawDeg);
    const delta = new THREE.Vector3(0.04 * s, -0.14, 0.24).applyAxisAngle(UP, yawRad);
    const length = delta.length();
    const dir = delta.clone().normalize();
    const baseWrist = new THREE.Vector3(0.24 * s, 1.2 - pelvisDrop, 0.2).applyAxisAngle(UP, yawRad);
    const basePole = new THREE.Vector3(0.45 * s, -0.45, -0.35).applyAxisAngle(UP, yawRad);
    return {
      wrist: [baseWrist.x, baseWrist.y, baseWrist.z],
      reach: { direction: [dir.x, dir.y, dir.z], length },
      pole: [basePole.x, basePole.y, basePole.z],
      rollUp: [0, 1, 0],
    };
  }
  return {
    wrist: [0.16 * s, 1.08, 0.18],
    pole: [0.6 * s, -0.5, -0.1],
    rollUp: [0, 1, 0],
  };
}

/**
 * Momtong / Eolgol jireugi (몸통/얼굴 지르기): straight centre-line extension
 * at solar-plexus (middle) or philtrum/nose (high) height. Aimed from the live
 * shoulder so the torso's rotation carries the punch and full extension is
 * guaranteed across both walking and deep forward stances.
 */
function punchFinish(
  side: TechniqueSide,
  height: BlockHeight = 'middle',
  stanceKind: StanceKind = 'walking'
): ArmTarget {
  const s = sideSign(side);
  if (stanceKind === 'horse') {
    // Yeop-jireugi (몸통 옆지르기): straight middle-section side punch out
    // over the lead shoulder along the travel/gaze line (+Z), palm down.
    const direction = new THREE.Vector3(-0.05 * s, -0.1, 0.99).normalize();
    return {
      wrist: [-0.02 * s, 1.1, 0.66],
      pole: [-0.15 * s, -0.85, -0.5],
      rollUp: [0, 1, 0], // palm down, horizontal knuckles
      reach: { direction: [direction.x, direction.y, direction.z], length: 0.432 },
    };
  }
  if (height === 'high') {
    const direction = new THREE.Vector3(-0.22 * s, 0.36, 0.91).normalize();
    return {
      wrist: [0.1 * s, 1.44, 0.32],
      pole: [0.55 * s, -0.8, -0.15],
      rollUp: [0, 1, 0], // palm down
      reach: { direction: [direction.x, direction.y, direction.z], length: 0.4356 },
    };
  }
  const direction = new THREE.Vector3(-0.2 * s, -0.1, 1).normalize();
  return {
    // Kept for reference/`armTargetsAt` consumers; resolved from the live
    // shoulder at solve time so the torso's rotation carries the punch.
    wrist: [0.11 * s, 1.283, 0.345],
    pole: [0.6 * s, -0.75, -0.2],
    rollUp: [0, 1, 0], // palm down
    reach: { direction: [direction.x, direction.y, direction.z], length: 0.4356 },
  };
}

/** Arae makgi (아래막기): fist crosses to the opposite ear, then sweeps down. */
function lowBlockChamber(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    // Up beside the opposite ear, elbow folded ~110°, the fist crossing the
    // centre line — the chamber a coach describes as "past your ear", with the
    // back of the hand facing outward (palm inward toward the shoulder/ear).
    wrist: [-0.15 * s, 1.42, 0.17],
    pole: [0.58 * s, -0.15, 0.8],
    rollUp: [0, 0, 1],
  };
}

/**
 * Arae makgi finish: blocking arm extends almost straight (~96% reach, slight
 * natural bend) at a clear downward-forward angle in front of the lead thigh,
 * solved relative to the live shoulder so deep front stances keep the exact
 * same downward angle below the belt.
 */
function lowBlockFinish(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  const direction = new THREE.Vector3(-0.12 * s, -0.82, 0.56).normalize();
  return {
    wrist: [0.178 * s, 0.94, 0.166],
    reach: { direction: [direction.x, direction.y, direction.z], length: 0.435 },
    pole: [0.35 * s, -0.75, -0.55],
    rollUp: [0, 1, 0], // outer forearm / knuckles angled downward-forward
  };
}

/**
 * The low block's reaction hand: chambered *in front of* the hips, swung toward
 * the centre line. A far-hip chamber (0.55 m from the shoulder) is beyond this
 * rig's 0.44 m arm, and clamping it made the forearm fold through the abdomen —
 * which is exactly what a person cannot do.
 */
function crossHip(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    wrist: [0.16 * s, 1.03, 0.24],
    pole: [0.65 * s, -0.45, -0.25],
    rollUp: [0, -1, 0],
  };
}

/**
 * Where the low block's reaction fist settles: chambered tightly beside the
 * lower rib cage (tracked relative to the live shoulder so deep front stances
 * keep it at rib height instead of armpit height), with the back of the hand
 * facing downward (palm up) and elbow drawn back.
 */
function ribGuard(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  const delta = new THREE.Vector3(0.03 * s, -0.19, 0.055);
  const length = delta.length();
  const direction = delta.clone().normalize();
  return {
    wrist: [0.26 * s, 1.11, -0.02],
    reach: { direction: [direction.x, direction.y, direction.z], length },
    pole: [0.55 * s, -0.25, -0.8],
    rollUp: [0, -1, 0], // back of hand facing downward (palm up)
  };
}

/**
 * Jumbi (준비): fists a hand's width in front of the abdomen, straight down the
 * front of the body like a punch with the elbows slightly bent.
 *
 * The elbow angle falls out of the reach: this wrist is 0.98 of the arm away from
 * the shoulder, which puts the elbow at ~158° — "slightly bent" on a rig whose
 * arms are 0.44 m long. Picking a tucked wrist point instead would fold the
 * forearm through the belly.
 */
function readyArm(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    wrist: [0.118 * s, 1.035, 0.196],
    pole: [0.55 * s, -0.6, 0.25],
    rollUp: [0, 1, 0], // back of hands facing forward, palms toward the abdomen
  };
}

/** Eolgol makgi (얼굴막기): forearm rises diagonally in front of the forehead. */
function highBlockChamber(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    // Chambered at solar-plexus / lower-chest height in front of the torso with
    // full trunk-capsule clearance along the entry chord from hipChamber/ribGuard
    // so the arm rises smoothly upward into the forehead block without dipping
    // downward like a low block, flickering against the ribs, or punching forward.
    wrist: [0.16 * s, 1.24 - dropOffset, 0.22],
    pole: [0.75 * s, -0.65, -0.15],
    rollUp: [0, -1, 0],
  };
}

function highBlockFinish(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    // Raised above the forehead/hairline with elbow lifted out to the side so
    // the forearm clears both eyes cleanly and the fist finishes past center.
    wrist: [0.06 * s, 1.58 - dropOffset, 0.15],
    pole: [0.9 * s, 0.45, 0.1],
    rollUp: [0, 1, 0],
  };
}

/** Momtong an-makgi (몸통안막기): outside-to-inside middle block. */
function middleOutsideInBlockChamber(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.42 * s, 1.33 - dropOffset, -0.02],
    pole: [0.55 * s, -0.8, -0.22],
    rollUp: [0.55 * s, 0.15, 0.82],
  };
}

function middleOutsideInBlockFinish(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  // Lowered elbow tucked in front of the ribs (~95° bend, no chicken-wing flare),
  // upright forearm stopping on the centerline at nose level (below eyesight)
  // with palm inward and knuckles horizontal facing straight forward (+Z).
  return {
    wrist: [0.04 * s, 1.37 - dropOffset, 0.22],
    pole: [0.04 * s, -0.99, 0.14],
    rollUp: [0, 0, 1],
  };
}

/** Momtong bakkat-makgi (몸통 바깥막기): inside-to-outside middle block (e.g. Back Stance). */
function middleInsideOutBlockChamber(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [-0.02 * s, 1.16 - dropOffset, 0.27],
    pole: [0.5 * s, -0.75, 0.4],
    rollUp: [0.2 * s, -0.8, 0.55],
  };
}

function middleInsideOutBlockFinish(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  // Lowered elbow forward in front of the lead shoulder (~85° bend) with vertical
  // forearm so knuckles face straight out (+Z), parallel to the floor, at nose level.
  return {
    wrist: [0.18 * s, 1.37 - dropOffset, 0.42],
    pole: [0.08 * s, -0.92, 0.38],
    rollUp: [0, 0, 1],
  };
}

/**
 * Hansonnal / Sonnal Bakkat-makgi (한손날/손날 바깥막기): outer knifehand middle
 * block with the palm facing AWAY (+Z) from the practitioner and zero forced
 * wrist twist (~1° local wrist roll), rotating smoothly ~45° from chamber.
 */
function knifehandMiddleBlockChamber(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [-0.02 * s, 1.16 - dropOffset, 0.27],
    pole: [0.5 * s, -0.75, 0.4],
    rollUp: [0.35 * s, 0.45, 0.82],
  };
}

function knifehandMiddleBlockFinish(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.18 * s, 1.37 - dropOffset, 0.42],
    pole: [0.08 * s, -0.92, 0.38],
    rollUp: [0, 0, -1],
  };
}

/** Sparring-style guard used while the kicking leg is off the floor. */
function guardArm(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    wrist: [0.16 * s, 1.26, 0.24],
    pole: [0.8 * s, -0.6, 0.1],
    rollUp: [0.7 * s, 0.5, 0.5],
  };
}

/** Guarding knifehand/fist held cleanly in front of the solar plexus (rotates with side-facing Back/Horseback torso). */
function solarPlexusGuard(side: TechniqueSide, pelvisDrop = 0.05, torsoYawDeg = 0): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  if (torsoYawDeg !== 0) {
    const yawRad = THREE.MathUtils.degToRad(torsoYawDeg);
    const w = new THREE.Vector3(0.08 * s, 1.18 - dropOffset, 0.28).applyAxisAngle(UP, yawRad);
    const pole = new THREE.Vector3(0.65 * s, -0.65, -0.35).applyAxisAngle(UP, yawRad);
    return {
      wrist: [w.x, w.y, w.z],
      pole: [pole.x, pole.y, pole.z],
      rollUp: [0, -1, 0],
    };
  }
  return {
    wrist: [0.09 * s, 1.18 - dropOffset, 0.24],
    pole: [0.65 * s, -0.65, -0.35],
    rollUp: [0, -1, 0],
  };
}

/** Bo-jumeok / Tongmilgi: both hands centered in front of the chest with safe inter-forearm clearance. */
function boJumeokArm(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.1 * s, 1.29 - dropOffset, 0.25],
    pole: [0.8 * s, -0.5, -0.15],
    rollUp: [0, 0.25, 0.96],
  };
}

/** High outer forearm block (Eolgul Bakkat-makgi). */
function highOuterBlockChamber(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.04 * s, 1.14 - dropOffset, 0.26],
    pole: [0.55 * s, -0.75, 0.3],
    rollUp: [0.2 * s, -0.7, 0.68],
  };
}

function highOuterBlockFinish(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.2 * s, 1.47 - dropOffset, 0.28],
    pole: [0.25 * s, -0.88, 0.35],
    rollUp: [0, 0, 1],
  };
}

/** Knifehand inward neck strike (Sonnal An-chigi): chambers naturally out to the side (~93° elbow bend, zero forearm flip) and hooks around horizontally to neck height, palm up. */
function knifehandStrikeChamber(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.46 * s, 1.39 - dropOffset, 0.08],
    pole: [0.45 * s, -0.82, -0.35],
    rollUp: [0.65 * s, -0.72, -0.24],
  };
}

function knifehandStrikeFinish(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  // Slightly off-center neck-height knifehand finish with a downward-pointing
  // elbow pole so the arm forms a clean, gentle V-shape (~108°–115°) from the
  // side without twisting/crinkling the forearm sleeve.
  return {
    wrist: [0.085 * s, 1.36 - dropOffset, 0.28],
    pole: [0.28 * s, -0.94, 0.18],
    rollUp: [0, -1, 0],
  };
}

/** Backfist front strike (Deungjumeok Ap-chigi): snaps forward to nose height. */
function backfistChamber(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.02 * s, 1.26 - dropOffset, 0.25],
    pole: [0.65 * s, -0.65, 0.2],
    rollUp: [0, 0.4, 0.9],
  };
}

function backfistFinish(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.08 * s, 1.44 - dropOffset, 0.33],
    pole: [0.4 * s, -0.85, 0.25],
    rollUp: [0, 1, 0],
  };
}

/** Downward hammerfist strike (Mejumeok Naeryeo-chigi). */
function hammerfistChamber(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.22 * s, 1.5 - dropOffset, 0.16],
    pole: [0.75 * s, -0.2, 0.55],
    rollUp: [s, 0, 0.2],
  };
}

function hammerfistFinish(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.08 * s, 1.15 - dropOffset, 0.3],
    pole: [0.55 * s, -0.7, 0.35],
    rollUp: [s, 0, 0.1],
  };
}

/** Turning elbow strike (Palkup Dollyeo-chigi): drives bent elbow forward/across centerline. */
function elbowStrikeChamber(side: TechniqueSide, pelvisDrop = 0.05, torsoYawDeg = 0): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  const yawRad = THREE.MathUtils.degToRad(torsoYawDeg);
  const w = new THREE.Vector3(0.32 * s, 1.24 - dropOffset, 0.14).applyAxisAngle(UP, yawRad);
  const pole = new THREE.Vector3(0.75 * s, -0.35, 0.15).applyAxisAngle(UP, yawRad);
  return {
    wrist: [w.x, w.y, w.z],
    pole: [pole.x, pole.y, pole.z],
    rollUp: [0, 1, 0],
  };
}

function elbowStrikeFinish(side: TechniqueSide, pelvisDrop = 0.05, torsoYawDeg = 0): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  const yawRad = THREE.MathUtils.degToRad(torsoYawDeg);
  const w = new THREE.Vector3(0.08 * s, 1.24 - dropOffset, 0.27).applyAxisAngle(UP, yawRad);
  const pole = new THREE.Vector3(0.4 * s, -0.35, 0.84).applyAxisAngle(UP, yawRad);
  return {
    wrist: [w.x, w.y, w.z],
    pole: [pole.x, pole.y, pole.z],
    rollUp: [0, 1, 0],
  };
}

/** Palm heel inward block (Batangson Momtong An-makgi). */
function palmBlockChamber(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.38 * s, 1.3 - dropOffset, 0.04],
    pole: [0.65 * s, -0.7, -0.15],
    rollUp: [0.4 * s, 0.3, 0.86],
  };
}

function palmBlockFinish(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.05 * s, 1.25 - dropOffset, 0.25],
    pole: [0.2 * s, -0.94, 0.25],
    rollUp: [0, 0.25, 0.96],
  };
}

/** Wedge / opening block (Hechyo-makgi): symmetric two-arm chamber and outward sweep. */
function wedgeChamber(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.08 * s, 1.26 - dropOffset, 0.26],
    pole: [0.65 * s, -0.7, 0.1],
    rollUp: [0, 0.2, 0.98],
  };
}

function wedgeFinish(side: TechniqueSide, height: 'low' | 'middle', pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.29 * s, (height === 'low' ? 1.02 : 1.32) - dropOffset, 0.24],
    pole: [0.55 * s, -0.78, -0.15],
    rollUp: [0.3 * s, 0.3, 0.9],
  };
}

/** Low X-block (Eotgeoreo Arae-makgi): both fists drive down together with safe inter-forearm gap. */
function lowXBlockFinish(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.08 * s, 0.96 - dropOffset, 0.27],
    pole: [0.5 * s, -0.75, -0.35],
    rollUp: [0, 1, 0],
  };
}

/** Double upset punch (Jechin Du-jumeok Jireugi): both fists thrust forward with palms up. */
function upsetPunchFinish(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  const direction = new THREE.Vector3(-0.08 * s, -0.16, 0.98).normalize();
  return {
    wrist: [0.16 * s, 1.18, 0.34],
    pole: [0.55 * s, -0.8, -0.15],
    rollUp: [0, -1, 0], // palms up
    reach: { direction: [direction.x, direction.y, direction.z], length: 0.42 },
  };
}

/** Uppercut punch (Danggyeo Teok-jireugi): upward-forward drive to chin height. */
function uppercutFinish(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  const direction = new THREE.Vector3(-0.18 * s, 0.2, 0.96).normalize();
  return {
    wrist: [0.09 * s, 1.4, 0.32],
    pole: [0.35 * s, -0.92, 0.12],
    rollUp: [0, -0.55, 0.84],
    reach: { direction: [direction.x, direction.y, direction.z], length: 0.42 },
  };
}

/** Spearhand thrust (Pyonsonkkeut Sewo-tzireugi): vertical spearhand straight to solar plexus. */
function spearhandFinish(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  const direction = new THREE.Vector3(-0.16 * s, -0.08, 0.98).normalize();
  return {
    wrist: [0.1 * s, 1.24, 0.35],
    pole: [0.55 * s, -0.78, -0.18],
    rollUp: [s, 0, 0], // vertical thumb-up spearhand
    reach: { direction: [direction.x, direction.y, direction.z], length: 0.43 },
  };
}

/** Arc-hand throat strike (Agwison Kaljaebi). */
function arcHandFinish(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  const direction = new THREE.Vector3(-0.18 * s, 0.26, 0.95).normalize();
  return {
    wrist: [0.09 * s, 1.42, 0.33],
    pole: [0.5 * s, -0.82, -0.1],
    rollUp: [0, 1, 0],
    reach: { direction: [direction.x, direction.y, direction.z], length: 0.43 },
  };
}

/** High grab chamber for Knee Strike (Mureup Ollyeo-chigi). */
function highGrabArm(side: TechniqueSide, pelvisDrop = 0.05): ArmTarget {
  const s = sideSign(side);
  const dropOffset = pelvisDrop - 0.05;
  return {
    wrist: [0.16 * s, 1.45 - dropOffset, 0.3],
    pole: [0.6 * s, -0.7, 0.25],
    rollUp: [0, 1, 0],
  };
}

export function blockTargets(
  height: BlockHeight,
  side: TechniqueSide,
  pelvisDrop = 0.05,
  techniqueId?: TechniqueId
): { chamber: ArmTarget; finish: ArmTarget } {
  if (techniqueId === 'high_block' || (!techniqueId && height === 'high')) {
    return {
      chamber: highBlockChamber(side, pelvisDrop),
      finish: highBlockFinish(side, pelvisDrop),
    };
  }
  if (techniqueId === 'high_outer_block') {
    return {
      chamber: highOuterBlockChamber(side, pelvisDrop),
      finish: highOuterBlockFinish(side, pelvisDrop),
    };
  }
  if (techniqueId === 'palm_block') {
    return {
      chamber: palmBlockChamber(side, pelvisDrop),
      finish: palmBlockFinish(side, pelvisDrop),
    };
  }
  if (
    techniqueId === 'knifehand_middle_block' ||
    techniqueId === 'double_knifehand_middle_block'
  ) {
    return {
      chamber: knifehandMiddleBlockChamber(side, pelvisDrop),
      finish: knifehandMiddleBlockFinish(side, pelvisDrop),
    };
  }
  if (
    techniqueId === 'middle_inside_out_block' ||
    techniqueId === 'assisted_outer_block'
  ) {
    return {
      chamber: middleInsideOutBlockChamber(side, pelvisDrop),
      finish: middleInsideOutBlockFinish(side, pelvisDrop),
    };
  }
  if (techniqueId === 'middle_outside_in_block') {
    return {
      chamber: middleOutsideInBlockChamber(side, pelvisDrop),
      finish: middleOutsideInBlockFinish(side, pelvisDrop),
    };
  }
  if (techniqueId === 'double_knifehand_low_block') {
    return { chamber: lowBlockChamber(side), finish: lowBlockFinish(side) };
  }
  if (height === 'middle') {
    return pelvisDrop > 0.06
      ? {
          chamber: middleInsideOutBlockChamber(side, pelvisDrop),
          finish: middleInsideOutBlockFinish(side, pelvisDrop),
        }
      : {
          chamber: middleOutsideInBlockChamber(side, pelvisDrop),
          finish: middleOutsideInBlockFinish(side, pelvisDrop),
        };
  }
  return { chamber: lowBlockChamber(side), finish: lowBlockFinish(side) };
}

// ── front snap kick ──────────────────────────────────────────────────────────

interface FootTarget {
  /** Ankle position in body coordinates. */
  ankle: Vec3;
  /** Unit direction the toes point. */
  toe: Vec3;
}

/** Hip-relative leg pose: a direction plus an amount of extension. */
interface LegReach {
  dir: THREE.Vector3;
  reach: number;
  toe: THREE.Vector3;
}

const ANKLE_REST_X = 0.091;
const HIP_REST_Y = 0.789;

function legReach(ankle: Vec3, hip: THREE.Vector3, toe: Vec3): LegReach {
  const vector = new THREE.Vector3(ankle[0], ankle[1], ankle[2]).sub(hip);
  return { dir: vector.clone().normalize(), reach: vector.length(), toe: new THREE.Vector3(...toe).normalize() };
}

function slerpVec(a: THREE.Vector3, b: THREE.Vector3, t: number): THREE.Vector3 {
  const dot = THREE.MathUtils.clamp(a.dot(b), -1, 1);
  const angle = Math.acos(dot);
  if (angle < 1e-5) return a.clone();
  const sin = Math.sin(angle);
  if (sin < 1e-4) {
    // Antipodal (~180°) vectors: rotate smoothly around UP (or fallback axis)
    // instead of dividing by ~0 and snapping instantaneously at t = 0.5.
    const axis = Math.abs(a.dot(UP)) < 0.9 ? UP : new THREE.Vector3(1, 0, 0);
    return a.clone().applyAxisAngle(axis, Math.PI * t).normalize();
  }
  return a
    .clone()
    .multiplyScalar(Math.sin((1 - t) * angle) / sin)
    .addScaledVector(b, Math.sin(t * angle) / sin);
}

/**
 * Ap chagi (앞차기): lift the knee, chamber the shin, snap the foot forward to
 * chest height with the ball of the foot presented, re-chamber, then plant back
 * onto the stance mark.
 *
 * The foot is interpolated as a direction *around the hip* plus a leg extension,
 * not as a straight line between two points: a straight line from the chamber
 * passes close to the hip joint, which would fold the knee inside out mid-snap.
 */
export function kickFootTarget(
  p: number,
  side: TechniqueSide,
  stance: StanceGeometry,
  comboFollowUp = false,
  hipsShift: Vec3 = [0, 0, 0],
  pelvisDropOverride?: number
): FootTarget {
  const s = sideSign(side);
  const hipY = HIP_REST_Y - (pelvisDropOverride ?? stance.pelvisDrop + 0.02);
  const hip = new THREE.Vector3(ANKLE_REST_X * s + hipsShift[0], hipY, hipsShift[2]);

  const flatToe = FLAT_FOOT_OFFSET.clone()
    .applyAxisAngle(UP, THREE.MathUtils.degToRad(stance.leadToeOutDeg) * s)
    .normalize();
  const rest = legReach([stance.leadX * s, ANKLE_HEIGHT, stance.leadZ], hip, [flatToe.x, flatToe.y, flatToe.z]);
  // Textbook Ap-Chagi chamber: knee raised cleanly above hip/belt height, shin
  // tucked underneath, expressed relative to the live upright kicking hip.
  const chamber = legReach(
    [0.09 * s + hipsShift[0], 0.66, 0.3 + hipsShift[2]],
    hip,
    [0, -0.65, 0.76]
  );
  // Crisp solar-plexus snap extension (~156° knee angle, ankle plantarflexed
  // to project the ball of the foot / Apchuk straight into the target at ~1.19 m).
  const impact = legReach(
    [0.09 * s + hipsShift[0], 1.13, 0.6 + hipsShift[2]],
    hip,
    [0, 0.28, 0.96]
  );

  const mix = (a: LegReach, b: LegReach, t: number): LegReach => ({
    dir: slerpVec(a.dir, b.dir, t),
    reach: a.reach + (b.reach - a.reach) * t,
    toe: slerpVec(a.toe, b.toe, t),
  });

  if (comboFollowUp) {
    // Combo kicks (Front Kick + Double Punch or Front Kick + Low Block + Punch):
    // finish the upright solar-plexus kick and Forward Stance landing by p=0.70
    // so the follow-up punches / block-punch have a full 38% window with a
    // distinct, easily visible beat between technique #1 and technique #2.
    let phase: LegReach;
    if (p < 0.18) phase = mix(rest, chamber, smoothstep(p / 0.18));
    else if (p < 0.22) phase = chamber;
    else if (p < 0.36) phase = mix(chamber, impact, smoothstep((p - 0.22) / 0.14));
    else if (p < 0.44) phase = impact;
    else if (p < 0.56) phase = mix(impact, chamber, smoothstep((p - 0.44) / 0.12));
    else if (p < 0.7) phase = mix(chamber, rest, smoothstep((p - 0.56) / 0.14));
    else phase = rest;

    if (p >= 0.7) {
      return { ankle: [stance.leadX * s, ANKLE_HEIGHT, stance.leadZ], toe: [flatToe.x, flatToe.y, flatToe.z] };
    }
    const ankle = hip.clone().addScaledVector(phase.dir, phase.reach);
    return { ankle: [ankle.x, ankle.y, ankle.z], toe: [phase.toe.x, phase.toe.y, phase.toe.z] };
  }

  let phase: LegReach;
  if (p < 0.26) phase = mix(rest, chamber, smoothstep(p / 0.26));
  else if (p < KICK_PHASE.chamberEnd) phase = chamber;
  else if (p < KICK_PHASE.impactEnd)
    phase = mix(chamber, impact, smoothstep((p - KICK_PHASE.chamberEnd) / (KICK_PHASE.impactEnd - KICK_PHASE.chamberEnd)));
  else if (p < 0.74) phase = mix(impact, chamber, smoothstep((p - KICK_PHASE.impactEnd) / (0.74 - KICK_PHASE.impactEnd)));
  else if (p < 0.9) phase = mix(chamber, rest, smoothstep((p - 0.74) / 0.16));
  else phase = rest;

  if (p >= 0.9) {
    return { ankle: [stance.leadX * s, ANKLE_HEIGHT, stance.leadZ], toe: [flatToe.x, flatToe.y, flatToe.z] };
  }
  const ankle = hip.clone().addScaledVector(phase.dir, phase.reach);
  return { ankle: [ankle.x, ankle.y, ankle.z], toe: [phase.toe.x, phase.toe.y, phase.toe.z] };
}

/** Mureup Ollyeo-chigi (무릎 올려치기): drives knee explosively upward to chest height and sets down. */
function kneeStrikeFootTarget(p: number, side: TechniqueSide, stance: StanceGeometry): FootTarget {
  const s = sideSign(side);
  const hipY = HIP_REST_Y - stance.pelvisDrop;
  const hip = new THREE.Vector3(ANKLE_REST_X * s, hipY, 0);
  const flatToe = FLAT_FOOT_OFFSET.clone()
    .applyAxisAngle(UP, THREE.MathUtils.degToRad(stance.leadToeOutDeg) * s)
    .normalize();
  const rest = legReach([stance.leadX * s, ANKLE_HEIGHT, stance.leadZ], hip, [flatToe.x, flatToe.y, flatToe.z]);
  const peak = legReach([0.09 * s, 0.56, 0.3], hip, [0, -0.7, 0.71]);
  const mix = (a: LegReach, b: LegReach, t: number): LegReach => ({
    dir: slerpVec(a.dir, b.dir, t),
    reach: a.reach + (b.reach - a.reach) * t,
    toe: slerpVec(a.toe, b.toe, t),
  });
  let phase: LegReach;
  if (p < 0.45) phase = mix(rest, peak, smoothstep(p / 0.45));
  else if (p < 0.65) phase = peak;
  else if (p < 0.9) phase = mix(peak, rest, smoothstep((p - 0.65) / 0.25));
  else phase = rest;
  if (p >= 0.9) {
    return { ankle: [stance.leadX * s, ANKLE_HEIGHT, stance.leadZ], toe: [flatToe.x, flatToe.y, flatToe.z] };
  }
  const ankle = hip.clone().addScaledVector(phase.dir, phase.reach);
  return { ankle: [ankle.x, ankle.y, ankle.z], toe: [phase.toe.x, phase.toe.y, phase.toe.z] };
}


/** Progress at which the landing step's punch begins (kick step: 차기 후 지르기). */
export const KICK_PUNCH_START = 0.86;

// ── pose assembly ────────────────────────────────────────────────────────────

/** Stance geometry for a step, honouring a per-step override. */
function stanceFor(input: StudentPoseInput): StanceGeometry {
  const base = STANCES[input.stanceKind];
  return input.stanceOverride ? { ...base, ...input.stanceOverride } : base;
}

/**
 * Shoulder-line rotation into the technique, in degrees, as applied to the pose.
 *
 * Shared with `finishStanceState` so a boundary blends from the number the pose
 * actually held rather than a hard-coded guess (a fixed yaw snapped the torso
 * ~23° at every step change).
 */
function torsoYawFor(input: StudentPoseInput, p: number, s: number): number {
  const stance = stanceFor(input);
  // Forward and Horseback stances hold their authored torso orientation
  // (square forward for Front Stance, 90° sideways for Horseback Stance).
  if (input.stanceKind === 'front' || input.stanceKind === 'horse') return stance.torsoYawDeg * s;
  // Hip rotation *into* the punch: the punching shoulder travels forward, which
  // is also what carries the fist past the centre line (a positive world-Y yaw
  // drives the other shoulder forward, so the side sign is negated here).
  if (input.actionType === 'punch') return -s * (10 + 21 * powerCurve(p, 0.55));
  if (input.techniqueId === 'low_block_middle_punch') {
    const baseYaw = stance.torsoYawDeg * s;
    if (p < 0.55) return baseYaw;
    const m2 = smoothstep(clamp01((p - 0.55) / 0.41));
    // Drive the opposite (reverse-punching) shoulder forward cleanly.
    const punchYaw = s * 22;
    return baseYaw + (punchYaw - baseYaw) * m2;
  }
  if (input.actionType === 'kick') {
    // Land cleanly into angled stances (e.g. Back Stance after Side Kick) as the foot plants.
    if (input.stanceKind === 'back') {
      const landMix = smoothstep(clamp01((p - 0.72) / 0.22));
      return (6 + (stance.torsoYawDeg - 6) * landMix) * s;
    }
    if (input.techniqueId === 'front_kick_low_block_punch' && p >= 0.81) {
      const m2 = smoothstep(clamp01((p - 0.81) / 0.17));
      return (6 + 16 * m2) * s;
    }
    return 6 * s;
  }
  if (input.techniqueId === 'knifehand_neck_strike') {
    // Open shoulder slightly toward the side chamber (0..0.38), then whip inward
    // into the horizontal hook knifehand strike (0.38..0.90).
    const h = p < 0.38 ? 0 : smoothstep(clamp01((p - 0.38) / 0.52));
    return (10 - 18 * h) * s;
  }
  // Outside-to-inside middle block (Momtong An-makgi): drive the blocking
  // shoulder slightly forward as the reaction fist pulls back to the hip.
  if (
    input.techniqueId === 'middle_outside_in_block' ||
    (!input.techniqueId &&
      input.actionType === 'block' &&
      input.blockHeight === 'middle' &&
      input.stanceKind === 'walking')
  ) {
    return -14 * s;
  }
  return stance.torsoYawDeg * s;
}

/**
 * Upright kicking posture weight: 1 while airborne executing the kick (standing
 * tall directly over a near-vertical support leg), easing smoothly to 0 as the
 * kicking foot plants into the landing stance (e.g. deep Forward Stance).
 */
function kickUprightWeight(input: StudentPoseInput, p: number): number {
  if (input.actionType !== 'kick') return 0;
  const isCombo =
    input.techniqueId === 'front_kick_double_punch' ||
    input.techniqueId === 'front_kick_low_block_punch';
  const riseEnd = isCombo ? 0.18 : 0.26;
  const peakEnd = isCombo ? 0.44 : 0.62;
  const landEnd = isCombo ? 0.7 : 0.9;
  if (p <= 0) return 0;
  if (p < riseEnd) return smoothstep(p / riseEnd);
  if (p <= peakEnd) return 1;
  if (p >= landEnd) return 0;
  return 1 - smoothstep((p - peakEnd) / (landEnd - peakEnd));
}

/**
 * The pose a step finishes in, read from the same formulas `applyStudentPose`
 * uses. Used to snapshot the previous step when a boundary is crossed.
 */
export function finishStanceState(
  input: StudentPoseInput,
  progress = 1
): { pelvisDrop: number; torsoYawDeg: number; hipShare: number } {
  const stance = stanceFor(input);
  const s = sideSign(input.techniqueSide);
  const p = clamp01(progress);
  const upright = kickUprightWeight(input, p);
  // While executing a kick, stand upright over the vertical support leg
  // (pelvisDrop ≈ 0.02 m) instead of squatting into the landing Forward Stance,
  // then drop smoothly into the full stance as the kicking foot lands.
  const kickPelvisDrop = 0.02;
  const pelvisDrop =
    input.actionType === 'kick'
      ? stance.pelvisDrop + (kickPelvisDrop - stance.pelvisDrop) * upright
      : stance.pelvisDrop;
  const hipShare = input.stanceKind === 'horse' ? 1.0 : input.stanceKind === 'back' ? 0.75 : 0.35;
  return {
    pelvisDrop,
    torsoYawDeg: torsoYawFor(input, p, s),
    hipShare,
  };
}

export function applyStudentPose(solver: PoseSolver, input: StudentPoseInput): void {
  const p = clamp01(input.progress);
  const side = input.techniqueSide;
  const stance = stanceFor(input);
  const lead = input.stanceLead === 'neutral' ? side : input.stanceLead;
  const rear = otherSide(lead);
  const isKick = input.actionType === 'kick';
  const entry = input.entry;
  // 1 → the step's own stance; 0 → still where the previous step left the body.
  const u = entry ? smoothstep(clamp01(p / entry.window)) : 1;

  solver.resetToRest();

  const rootMatrix = solver.rootMatrixWorld();
  const toWorld = (point: Vec3 | THREE.Vector3): THREE.Vector3 => {
    const v = Array.isArray(point) ? new THREE.Vector3(point[0], point[1], point[2]) : point.clone();
    return v.applyMatrix4(rootMatrix);
  };
  const dirToWorld = (direction: Vec3 | THREE.Vector3): THREE.Vector3 => {
    const v = Array.isArray(direction)
      ? new THREE.Vector3(direction[0], direction[1], direction[2])
      : direction.clone();
    return v.normalize().transformDirection(rootMatrix);
  };
  /** The transform the current step ends at: foot marks are resolved against it. */
  const destinationMatrix = entry?.targetRoot ?? rootMatrix;
  const rotateIntoDestination = (offset: THREE.Vector3): THREE.Vector3 =>
    offset.clone().applyMatrix4(new THREE.Matrix4().extractRotation(destinationMatrix));
  const FORWARD = dirToWorld([0, 0, 1]);

  // ── 1. Pelvis and torso ───────────────────────────────────────────────────
  const finish = finishStanceState(input, p);
  const pelvisDrop = entry ? entry.prevPelvisDrop + (finish.pelvisDrop - entry.prevPelvisDrop) * u : finish.pelvisDrop;
  const torsoYawDeg = entry
    ? entry.prevTorsoYawDeg + (finish.torsoYawDeg - entry.prevTorsoYawDeg) * u
    : finish.torsoYawDeg;

  // During a kick, stack the hips directly above the planted support ankle so
  // the support leg stands nearly vertical (up-and-down) during the kick and
  // then drives smoothly forward into the landing stance as the foot plants.
  const uprightKick = kickUprightWeight(input, p);
  const supportSide = otherSide(side);
  const targetHipsShiftX = isKick
    ? (stance.rearX - ANKLE_REST_X) * sideSign(supportSide) * 0.55 * uprightKick
    : 0;
  const targetHipsShiftZ = isKick ? Math.min(0, stance.rearZ + 0.05) * uprightKick : 0;
  const hipsShiftX = entry ? targetHipsShiftX * u : targetHipsShiftX;
  const hipsShiftZ = entry ? targetHipsShiftZ * u : targetHipsShiftZ;
  const hipsShiftBody: Vec3 = [hipsShiftX, 0, hipsShiftZ];
  const hipsShiftWorld = toWorld(hipsShiftBody).sub(toWorld([0, 0, 0]));

  solver.translate('Hips', new THREE.Vector3(hipsShiftWorld.x, -pelvisDrop, hipsShiftWorld.z));
  const hipShare =
    entry?.prevHipShare !== undefined
      ? entry.prevHipShare + (finish.hipShare - entry.prevHipShare) * u
      : finish.hipShare;
  if (torsoYawDeg !== 0) {
    // In Horseback Riding Stance, hips and torso square 100% sideways; in Back
    // Stance they align 75/25 sideways; walking/punching stances use 35/65.
    solver.rotateAboutWorldAxis('Hips', UP, THREE.MathUtils.degToRad(torsoYawDeg * hipShare));
    if (hipShare < 1) {
      solver.rotateAboutWorldAxis('Spine1', UP, THREE.MathUtils.degToRad(torsoYawDeg * (1 - hipShare)));
    }
  }
  const PELVIS_FORWARD = FORWARD.clone().applyAxisAngle(UP, THREE.MathUtils.degToRad(torsoYawDeg * hipShare));
  const isComboKick =
    input.techniqueId === 'front_kick_double_punch' ||
    input.techniqueId === 'front_kick_low_block_punch';
  if (isKick) {
    // Counterbalance: gentle upright counterbalance while the kicking leg is airborne,
    // returning vertical as the foot lands so step boundaries stay seamless.
    const leanEnd = isComboKick ? 0.7 : KICK_PUNCH_START;
    const leanWeight = p < leanEnd ? Math.sin(Math.PI * clamp01(p / leanEnd)) : 0;
    if (leanWeight > 1e-4) {
      solver.rotateAboutWorldAxis('Hips', dirToWorld([1, 0, 0]), THREE.MathUtils.degToRad(-4 * leanWeight));
    }
  }

  // ── 2. Legs ───────────────────────────────────────────────────────────────
  // Precompute foot travel distances during an entry transition so we NEVER lift
  // both feet off the mat at the same time (no double-foot hop). Whichever foot
  // travels less stays grounded as the support/pivot foot; the stepping foot
  // skims smoothly across the mat with a low ~5 cm martial-arts glide.
  const destAnkleFor = (footSide: TechniqueSide, x: number, z: number): THREE.Vector3 => {
    const rest = new THREE.Vector3(x * sideSign(footSide), ANKLE_HEIGHT, z);
    return entry?.targetRoot
      ? rest.applyMatrix4(destinationMatrix)
      : rotateIntoDestination(rest).add(toWorld([0, 0, 0]));
  };

  let liftingFoot: TechniqueSide | null = null;
  const footTravelDist: Record<TechniqueSide, number> = { left: 0, right: 0 };
  if (entry && u < 1 && !isKick) {
    const leftDest = lead === 'left' ? destAnkleFor('left', stance.leadX, stance.leadZ) : destAnkleFor('left', stance.rearX, stance.rearZ);
    const rightDest = lead === 'right' ? destAnkleFor('right', stance.leadX, stance.leadZ) : destAnkleFor('right', stance.rearX, stance.rearZ);
    footTravelDist.left = entry.prevAnkleWorld.left.distanceTo(leftDest);
    footTravelDist.right = entry.prevAnkleWorld.right.distanceTo(rightDest);
    const leftTravel = entry.footTravel?.left ?? 'step';
    const rightTravel = entry.footTravel?.right ?? 'step';
    if (leftTravel === 'step' && rightTravel !== 'step') liftingFoot = 'left';
    else if (rightTravel === 'step' && leftTravel !== 'step') liftingFoot = 'right';
    else if (leftTravel === 'step' && rightTravel === 'step') {
      // Only the foot moving further glides off the mat; the other stays planted.
      if (Math.max(footTravelDist.left, footTravelDist.right) > 0.08) {
        liftingFoot = footTravelDist.left >= footTravelDist.right ? 'left' : 'right';
      }
    }
  }

  /**
   * Plant one foot, gliding smoothly from where the previous step left it.
   */
  const plantFoot = (footSide: TechniqueSide, x: number, z: number, toeOutDeg: number, destination?: THREE.Vector3, planted = true) => {
    let ankle = destination ? destination.clone() : destAnkleFor(footSide, x, z);
    if (entry && u < 1) {
      // For a kicking leg, finish lifting off from the previous rear ankle by the
      // time the high-knee chamber arrives (p = 0.26) so the foot never drags
      // behind the body during the snap extension.
      const blendT = !planted
        ? smoothstep(clamp01(p / Math.min(entry.window, isComboKick ? 0.18 : 0.26)))
        : u;
      const from = entry.prevAnkleWorld[footSide];
      const blended =
        entry.orbitPivot && liftingFoot === footSide
          ? orbitXZ(from, ankle, entry.orbitPivot.pivotWorld, entry.orbitPivot.turnSign, blendT)
          : from.clone().lerp(ankle, blendT);
      if (liftingFoot === footSide) {
        // Low, controlled martial-arts gliding step (max 5.5 cm clearance, never a hop).
        const lift = Math.min(0.055, footTravelDist[footSide] * 0.12);
        blended.y += lift * Math.sin(Math.PI * u);
      }
      ankle = blended;
    }
    // Compensate for sensei.glb's slightly toed-out sculpted bare foot mesh on
    // parallel stances (Jumbi ready & walking) by kicking the heels outward ~8°
    // so the visual feet align dead-parallel with each other and mat footprints.
    const visualToeOutDeg =
      input.stanceKind === 'walking' || input.stanceKind === 'parallel' ? toeOutDeg - 8 : toeOutDeg;
    const toeOffset = FLAT_FOOT_OFFSET.clone().applyAxisAngle(
      UP,
      THREE.MathUtils.degToRad(visualToeOutDeg) * (footSide === 'left' ? 1 : -1)
    );
    let toeDirWorld = dirToWorld(toeOffset);
    if (entry && u < 1) {
      // During a >180° orbit spin, follow the live spinning root heading rather
      // than shortest-arc slerp (which would twist the pivot ankle backwards).
      if (!entry.orbitPivot) {
        const destToeDir = rotateIntoDestination(toeOffset).normalize();
        const prevToeDir = entry.prevToeDirWorld?.[footSide];
        if (prevToeDir && prevToeDir.lengthSq() > 1e-6) {
          toeDirWorld = slerpVec(prevToeDir.clone().normalize(), destToeDir, u);
        }
      }
    } else if (entry?.targetRoot) {
      toeDirWorld = rotateIntoDestination(toeOffset).normalize();
    }
    const toe = ankle.clone().addScaledVector(toeDirWorld, FOOT_LENGTH);
    const hip = solver.worldPosition(`${boneSide(footSide)}UpLeg`, new THREE.Vector3());
    const airbornePole = () => {
      const axis = new THREE.Vector3().subVectors(ankle, hip).normalize();
      const base = dirToWorld(AIRBORNE_LEG_POLE);
      const projected = base.clone().projectOnPlane(axis);
      if (projected.lengthSq() > 1e-4) return projected.normalize();
      return UP.clone().projectOnPlane(axis).normalize();
    };
    solver.solveTwoBoneIK(
      `${boneSide(footSide)}UpLeg`,
      `${boneSide(footSide)}Leg`,
      `${boneSide(footSide)}Foot`,
      ankle,
      planted
        ? plantedKneePole(hip, ankle, toeDirWorld, PELVIS_FORWARD)
        : airbornePole(),
      { maxReachFactor: 0.995 }
    );
    solver.aimChildAt(`${boneSide(footSide)}Foot`, toe);
    solver.alignRoll(`${boneSide(footSide)}Foot`, UP);
  };

  if (isKick || input.techniqueId === 'knee_strike') {
    const foot =
      input.techniqueId === 'knee_strike'
        ? kneeStrikeFootTarget(p, side, stance)
        : kickFootTarget(p, side, stance, isComboKick, hipsShiftBody, pelvisDrop);
    const live = toWorld(foot.ankle);
    const supportSideFoot = otherSide(side);
    plantFoot(side, stance.leadX, stance.leadZ, stance.leadToeOutDeg, live, false);
    const kicking = solver.worldPosition(`${boneSide(side)}Foot`, new THREE.Vector3());
    solver.aimChildAt(`${boneSide(side)}Foot`, kicking.clone().addScaledVector(dirToWorld(foot.toe), FOOT_LENGTH));
    solver.alignRoll(`${boneSide(side)}Foot`, UP);
    if (input.techniqueId !== 'knee_strike') {
      // Apchuk (앞축): pull toes sharply back toward the shin (+62° dorsiflexion on
      // ToeBase) during chamber-through-impact so the ball of the foot projects
      // forward as the striking surface, then flatten cleanly before landing.
      const [pullStart, pullFull, releaseStart, releaseEnd] = isComboKick
        ? [0.1, 0.28, 0.48, 0.66]
        : [0.18, 0.38, 0.64, 0.84];
      const toePullWeight =
        p <= pullStart || p >= releaseEnd
          ? 0
          : p < pullFull
            ? smoothstep((p - pullStart) / (pullFull - pullStart))
            : p <= releaseStart
              ? 1
              : 1 - smoothstep((p - releaseStart) / (releaseEnd - releaseStart));
      if (toePullWeight > 1e-4) {
        solver.rotateAboutWorldAxis(
          `${boneSide(side)}ToeBase`,
          dirToWorld([-1, 0, 0]),
          THREE.MathUtils.degToRad(62 * toePullWeight)
        );
      }
    }
    plantFoot(supportSideFoot, stance.rearX, stance.rearZ, stance.rearToeOutDeg);
  } else {
    plantFoot(lead, stance.leadX, stance.leadZ, stance.leadToeOutDeg);
    plantFoot(rear, stance.rearX, stance.rearZ, stance.rearToeOutDeg);
  }

  // ── 3. Arms ───────────────────────────────────────────────────────────────
  applyArms(solver, input, p, toWorld, dirToWorld, bodyVolume(solver), u, PELVIS_FORWARD, hipsShiftWorld);

  // ── 4. Gaze ───────────────────────────────────────────────────────────────
  // The head leads a turn: it carries the boundary's heading change on a fast
  // ramp (finished by 40% of the window) and closes back to the body's own
  // rotation by the time the window shuts.
  if (entry?.facingDeltaDeg && Math.abs(entry.facingDeltaDeg) > 0.01) {
    const lead = entry.facingDeltaDeg * (smoothstep(clamp01(p / (entry.window * 0.4))) - u);
    if (Math.abs(lead) > 0.01) solver.rotateAboutWorldAxis('Neck', UP, THREE.MathUtils.degToRad(lead));
  }
  if (torsoYawDeg !== 0) {
    if (input.stanceKind === 'back' || input.stanceKind === 'horse') {
      // Body faces sideways while the head counter-rotates 100% to look straight
      // forward in the direction of travel/attack.
      solver.rotateAboutWorldAxis('Neck', UP, THREE.MathUtils.degToRad(-torsoYawDeg * 0.55));
      solver.rotateAboutWorldAxis('Head', UP, THREE.MathUtils.degToRad(-torsoYawDeg * 0.45));
    } else {
      solver.rotateAboutWorldAxis('Neck', UP, THREE.MathUtils.degToRad(-torsoYawDeg * 0.5));
    }
  }
}

/**
 * The arm targets a step holds at a given progress.
 *
 * The pose uses these; so does a step-boundary snapshot (`prevArms`), and so does
 * the entry blend — which is why the boundary maths can blend into the *live*
 * technique instead of into a static stance. Blending into a static mark while
 * the pure path tracks a technique target is discontinuous exactly where the
 * window closes (a kicking foot snapped 0.83 m in one frame that way).
 */
export function armTargetsAt(input: StudentPoseInput, progress: number): ArmTargets {
  const p = clamp01(progress);
  const side = input.techniqueSide;
  const offSide = otherSide(side);
  const finishState = finishStanceState(input, p);
  const pelvisDrop = finishState.pelvisDrop;
  // Rotate hipChamber/pullIn into the torso plane for side-facing stances (Back & Horseback);
  // walking/front punches keep hipChamber in the square body frame.
  const sideTorsoYawDeg =
    input.stanceKind === 'back' || input.stanceKind === 'horse' ? finishState.torsoYawDeg : 0;
  const pack = (technique: ArmTarget, off: ArmTarget): ArmTargets => ({
    technique,
    off,
    left: side === 'left' ? technique : off,
    right: side === 'right' ? technique : off,
  });

  if (input.techniqueId === 'bo_jumeok_ready') {
    const mix = smoothstep(p);
    return pack(
      lerpArm(readyArm(side), boJumeokArm(side, pelvisDrop), mix, side),
      lerpArm(readyArm(offSide), boJumeokArm(offSide, pelvisDrop), mix, offSide)
    );
  }

  if (input.techniqueId === 'double_upset_punch') {
    const mix = powerCurve(p, 0.5);
    return pack(
      lerpArm(hipChamber(side, pelvisDrop, sideTorsoYawDeg), upsetPunchFinish(side), mix, side),
      lerpArm(hipChamber(offSide, pelvisDrop, sideTorsoYawDeg), upsetPunchFinish(offSide), mix, offSide)
    );
  }

  if (input.techniqueId === 'double_middle_punch') {
    // 1-2 rapid punch: offSide extends first (0..0.48), then side snaps out while offSide retracts (0.48..1).
    if (p < 0.48) {
      const m1 = powerCurve(p / 0.48, 0.45);
      return pack(
        hipChamber(side, pelvisDrop, sideTorsoYawDeg),
        lerpArm(hipChamber(offSide, pelvisDrop, sideTorsoYawDeg), punchFinish(offSide, 'middle', input.stanceKind), m1, offSide)
      );
    }
    const m2 = powerCurve((p - 0.48) / 0.52, 0.35);
    return pack(
      lerpArm(hipChamber(side, pelvisDrop, sideTorsoYawDeg), punchFinish(side, 'middle', input.stanceKind), m2, side),
      lerpArm(punchFinish(offSide, 'middle', input.stanceKind), hipChamber(offSide, pelvisDrop, sideTorsoYawDeg), m2, offSide)
    );
  }

  if (input.actionType === 'strike') {
    const mix = powerCurve(p, 0.5, 0.25);
    const tid = input.techniqueId;
    if (tid === 'knifehand_neck_strike') {
      // Chamber back to the side through p=0.38, then whip around horizontally
      // in an outside-to-inside hook-punch arc (bowing outward +X and forward +Z)
      // while the reaction hand pulls back to the ribs.
      const chamber = knifehandStrikeChamber(side, pelvisDrop);
      const finish = knifehandStrikeFinish(side, pelvisDrop);
      const h = p < 0.38 ? 0 : smoothstep(clamp01((p - 0.38) / 0.52));
      const straight = lerpArm(chamber, finish, h, side);
      const arc = Math.sin(Math.PI * h);
      const hookArm: ArmTarget = {
        ...straight,
        wrist: [
          straight.wrist[0] + 0.07 * sideSign(side) * arc,
          straight.wrist[1],
          straight.wrist[2] + 0.12 * arc,
        ],
      };
      return pack(
        hookArm,
        lerpArm(pullIn(offSide, pelvisDrop), hipChamber(offSide, pelvisDrop, sideTorsoYawDeg), h, offSide)
      );
    }
    if (tid === 'swallowform_neck_strike') {
      return pack(
        sweepArm(knifehandStrikeChamber(side, pelvisDrop), knifehandStrikeFinish(side, pelvisDrop), mix, side, 0.08),
        sweepArm(highBlockChamber(offSide, pelvisDrop), highBlockFinish(offSide, pelvisDrop), mix, offSide, 0.02)
      );
    }
    if (tid === 'spearhand_thrust') {
      return pack(
        lerpArm(hipChamber(side, pelvisDrop, sideTorsoYawDeg), spearhandFinish(side), mix, side),
        lerpArm(pullIn(offSide, pelvisDrop), solarPlexusGuard(offSide, pelvisDrop), mix, offSide)
      );
    }
    if (tid === 'backfist_strike') {
      return pack(
        lerpArm(backfistChamber(side, pelvisDrop), backfistFinish(side, pelvisDrop), mix, side),
        lerpArm(pullIn(offSide, pelvisDrop), hipChamber(offSide, pelvisDrop, sideTorsoYawDeg), mix, offSide)
      );
    }
    if (tid === 'hammerfist_downward') {
      return pack(
        sweepArm(hammerfistChamber(side, pelvisDrop), hammerfistFinish(side, pelvisDrop), mix, side, 0.06),
        lerpArm(pullIn(offSide, pelvisDrop), hipChamber(offSide, pelvisDrop, sideTorsoYawDeg), mix, offSide)
      );
    }
    if (tid === 'elbow_strike') {
      return pack(
        sweepArm(
          elbowStrikeChamber(side, pelvisDrop, sideTorsoYawDeg),
          elbowStrikeFinish(side, pelvisDrop, sideTorsoYawDeg),
          mix,
          side,
          0.05
        ),
        lerpArm(
          pullIn(offSide, pelvisDrop, sideTorsoYawDeg),
          solarPlexusGuard(offSide, pelvisDrop, sideTorsoYawDeg),
          mix,
          offSide
        )
      );
    }
    if (tid === 'uppercut_punch') {
      return pack(
        lerpArm(hipChamber(side, pelvisDrop, sideTorsoYawDeg), uppercutFinish(side), mix, side),
        lerpArm(pullIn(offSide, pelvisDrop), hipChamber(offSide, pelvisDrop, sideTorsoYawDeg), mix, offSide)
      );
    }
    if (tid === 'arc_hand_strike') {
      return pack(
        lerpArm(hipChamber(side, pelvisDrop, sideTorsoYawDeg), arcHandFinish(side), mix, side),
        lerpArm(pullIn(offSide, pelvisDrop), hipChamber(offSide, pelvisDrop, sideTorsoYawDeg), mix, offSide)
      );
    }
    if (tid === 'knee_strike') {
      const pullMix = p < 0.3 ? 0 : smoothstep(clamp01((p - 0.3) / 0.35));
      return pack(
        lerpArm(highGrabArm(side, pelvisDrop), hipChamber(side, pelvisDrop), pullMix, side),
        lerpArm(highGrabArm(offSide, pelvisDrop), hipChamber(offSide, pelvisDrop), pullMix, offSide)
      );
    }
  }

  if (input.actionType === 'punch') {
    const mix = powerCurve(p, 0.55);
    const reactRollMid: Vec3 | undefined =
      sideTorsoYawDeg !== 0
        ? (() => {
            const v = new THREE.Vector3(sideSign(offSide), 0, 0).applyAxisAngle(
              UP,
              THREE.MathUtils.degToRad(sideTorsoYawDeg)
            );
            return [v.x, v.y, v.z] as Vec3;
          })()
        : undefined;
    return pack(
      lerpArm(
        hipChamber(side, pelvisDrop, sideTorsoYawDeg),
        punchFinish(side, input.blockHeight ?? 'middle', input.stanceKind),
        mix,
        side
      ),
      // The reaction fist pulls back to the rib cage as the punch lands.
      lerpArm(
        pullIn(offSide, pelvisDrop, sideTorsoYawDeg),
        hipChamber(offSide, pelvisDrop, sideTorsoYawDeg),
        powerCurve(p, 0.35, 0.15),
        offSide,
        reactRollMid
      )
    );
  }

  if (input.actionType === 'block') {
    const height = input.blockHeight ?? 'low';
    const tid = input.techniqueId;
    const mix = powerCurve(p, 0.5, 0.3);

    if (tid === 'low_block_middle_punch') {
      // Official Kukkiwon Taegeuk 3 Jang Steps 17 & 18: crisp Low Block (0..0.42),
      // clear hold beat (0.42..0.55), then opposite-arm Middle Reverse Punch (0.55..0.96).
      if (p < 0.42) {
        const m1 = powerCurve(p / 0.42, 0.45, 0.3);
        return pack(
          sweepArm(lowBlockChamber(side), lowBlockFinish(side), m1, side, 0.16),
          lerpArm(crossHip(offSide), ribGuard(offSide), m1, offSide)
        );
      }
      if (p < 0.55) {
        return pack(lowBlockFinish(side), ribGuard(offSide));
      }
      const m2 = smoothstep(clamp01((p - 0.55) / 0.41));
      return pack(
        lerpArm(lowBlockFinish(side), hipChamber(side, pelvisDrop, sideTorsoYawDeg), m2, side),
        lerpArm(ribGuard(offSide), punchFinish(offSide, 'middle', input.stanceKind), m2, offSide)
      );
    }

    if (tid === 'low_wedge_block' || tid === 'middle_wedge_block') {
      const wHeight = tid === 'low_wedge_block' ? 'low' : 'middle';
      return pack(
        sweepArm(wedgeChamber(side, pelvisDrop), wedgeFinish(side, wHeight, pelvisDrop), mix, side, 0.04),
        sweepArm(wedgeChamber(offSide, pelvisDrop), wedgeFinish(offSide, wHeight, pelvisDrop), mix, offSide, 0.04)
      );
    }
    if (tid === 'low_x_block') {
      return pack(
        lerpArm(wedgeChamber(side, pelvisDrop), lowXBlockFinish(side, pelvisDrop), mix, side),
        lerpArm(wedgeChamber(offSide, pelvisDrop), lowXBlockFinish(offSide, pelvisDrop), mix, offSide)
      );
    }
    if (tid === 'scissors_block') {
      return pack(
        sweepArm(lowBlockChamber(side), lowBlockFinish(side), mix, side, 0.16),
        sweepArm(middleInsideOutBlockChamber(offSide, pelvisDrop), middleInsideOutBlockFinish(offSide, pelvisDrop), mix, offSide, 0.05)
      );
    }

    const { chamber, finish } = blockTargets(height, side, pelvisDrop, tid);
    const isInsideOutBlock =
      tid === 'middle_inside_out_block' ||
      tid === 'knifehand_middle_block' ||
      tid === 'double_knifehand_middle_block' ||
      tid === 'assisted_outer_block' ||
      tid === 'high_outer_block' ||
      (!tid && height === 'middle' && input.stanceKind === 'back');
    const bowAmp = height === 'high' ? 0.02 : isInsideOutBlock ? 0.05 : 0.16;
    const hasSolarPlexusGuard =
      tid === 'double_knifehand_middle_block' ||
      tid === 'double_knifehand_low_block' ||
      tid === 'assisted_outer_block';
    return pack(
      sweepArm(chamber, finish, mix, side, bowAmp),
      hasSolarPlexusGuard
        ? lerpArm(
            pullIn(offSide, pelvisDrop, sideTorsoYawDeg),
            solarPlexusGuard(offSide, pelvisDrop, sideTorsoYawDeg),
            mix,
            offSide
          )
        : height === 'low'
          ? lerpArm(crossHip(offSide), ribGuard(offSide), mix, offSide)
          : hipChamber(offSide, pelvisDrop, sideTorsoYawDeg)
    );
  }

  if (input.actionType === 'kick') {
    if (input.techniqueId === 'front_kick_double_punch') {
      // Official Kukkiwon Taegeuk 3 Jang Steps 2, 4, 14, 16:
      //   0.00..0.44: Both hands in guard during the upright solar-plexus Front Snap Kick
      //   0.44..0.56: Kicking-side fist (Punch #1) chambers back to the hip while off-hand stays forward
      //   0.56..0.60: Visible chamber beat at the hip as the kicking leg drops to land
      //   0.60..0.77: Punch #1 drives forward FROM the hip chamber while off-hand pulls back to its hip chamber
      //   0.77..0.83: Distinct hold beat so Punch #1 is clearly visible
      //   0.83..1.00: Punch #2 drives forward FROM the opposite hip chamber while Punch #1 retracts to the hip
      if (p < 0.44) {
        return pack(guardArm(side), guardArm(offSide));
      }
      if (p < 0.56) {
        const cMix = smoothstep((p - 0.44) / 0.12);
        return pack(
          lerpArm(guardArm(side), hipChamber(side, pelvisDrop), cMix, side),
          guardArm(offSide)
        );
      }
      if (p < 0.6) {
        return pack(hipChamber(side, pelvisDrop), guardArm(offSide));
      }
      if (p < 0.77) {
        const m1 = smoothstep((p - 0.6) / 0.17);
        return pack(
          lerpArm(hipChamber(side, pelvisDrop), punchFinish(side, 'middle', input.stanceKind), m1, side),
          lerpArm(guardArm(offSide), hipChamber(offSide, pelvisDrop), m1, offSide)
        );
      }
      if (p < 0.83) {
        return pack(
          punchFinish(side, 'middle', input.stanceKind),
          hipChamber(offSide, pelvisDrop)
        );
      }
      const m2 = smoothstep(clamp01((p - 0.83) / 0.17));
      return pack(
        lerpArm(punchFinish(side, 'middle', input.stanceKind), hipChamber(side, pelvisDrop), m2, side),
        lerpArm(hipChamber(offSide, pelvisDrop), punchFinish(offSide, 'middle', input.stanceKind), m2, offSide)
      );
    }

    if (input.techniqueId === 'front_kick_low_block_punch') {
      // Official Kukkiwon Taegeuk 3 Jang Steps 19 & 20: Front Snap Kick, fold arm
      // into low-block chamber while re-chambering the leg (0.42..0.56), snap Low
      // Block on landing (0.56..0.70), hold Low Block clearly (0.70..0.81), then
      // fire Middle Reverse Punch (0.81..0.98).
      if (p < 0.42) {
        return pack(guardArm(side), guardArm(offSide));
      }
      if (p < 0.56) {
        const cMix = smoothstep((p - 0.42) / 0.14);
        return pack(
          lerpArm(guardArm(side), lowBlockChamber(side), cMix, side),
          lerpArm(guardArm(offSide), crossHip(offSide), cMix, offSide)
        );
      }
      if (p < 0.7) {
        const bMix = smoothstep((p - 0.56) / 0.14);
        return pack(
          sweepArm(lowBlockChamber(side), lowBlockFinish(side), bMix, side, 0.16),
          lerpArm(crossHip(offSide), ribGuard(offSide), bMix, offSide)
        );
      }
      if (p < 0.81) {
        return pack(lowBlockFinish(side), ribGuard(offSide));
      }
      const pMix = smoothstep(clamp01((p - 0.81) / 0.17));
      return pack(
        lerpArm(lowBlockFinish(side), hipChamber(side, pelvisDrop), pMix, side),
        lerpArm(ribGuard(offSide), punchFinish(offSide, 'middle', input.stanceKind), pMix, offSide)
      );
    }

    // Guard is held through the kick; the landed step finishes with a punch/strike/block.
    const punchMix =
      p <= KICK_PUNCH_START ? 0 : powerCurve((p - KICK_PUNCH_START) / (1 - KICK_PUNCH_START), 0.5);
    const chamberMix =
      p <= KICK_PHASE.impactEnd ? 0 : smoothstep((p - KICK_PHASE.impactEnd) / (1 - KICK_PHASE.impactEnd));
    const landFinish =
      input.techniqueId === 'front_kick_backfist'
        ? backfistFinish(side, pelvisDrop)
        : punchFinish(side, input.blockHeight ?? 'middle', input.stanceKind);
    return pack(
      lerpArm(guardArm(side), landFinish, punchMix, side),
      lerpArm(guardArm(offSide), hipChamber(offSide, pelvisDrop), chamberMix, offSide)
    );
  }

  // 'ready' and anything else: both fists hanging in front of the abdomen.
  return pack(readyArm(side), readyArm(offSide));
}

function applyArms(
  solver: PoseSolver,
  input: StudentPoseInput,
  p: number,
  toWorld: (point: Vec3 | THREE.Vector3) => THREE.Vector3,
  dirToWorld: (direction: Vec3 | THREE.Vector3) => THREE.Vector3,
  volume: Capsule[],
  u: number,
  pelvisForward: THREE.Vector3,
  hipsShiftWorld: THREE.Vector3
): void {
  /**
   * Solve one arm, with the body treated as solid.
   *
   * Three enforcements, in this order, because they interact: push the wrist out
   * of the trunk, clamp it to the arm's real reach (a projection makes a target
   * *further* away, and an over-reach then folds the forearm straight back
   * through the torso), and re-pick the elbow pole if the authored one drives the
   * elbow inside the body.
   */
  /** Where a target puts the wrist, in world space (resolving deferred blends and reach). */
  const wristFor = (armSide: TechniqueSide, target: ArmTarget): THREE.Vector3 => {
    if (target.blend) {
      const a = wristFor(armSide, target.blend.a);
      const b = wristFor(armSide, target.blend.b);
      const out = a.lerp(b, target.blend.t);
      if (target.blend.bow) out.addScaledVector(dirToWorld([0, 0, 1]), target.blend.bow);
      return out;
    }
    if (!target.reach) return toWorld(target.wrist).add(hipsShiftWorld);
    const shoulder = solver.worldPosition(`${boneSide(armSide)}Arm`, new THREE.Vector3());
    return shoulder.addScaledVector(dirToWorld(target.reach.direction), target.reach.length);
  };

  const place = (armSide: TechniqueSide, from: ArmTarget, to: ArmTarget, blend: number) => {
    const shoulder = solver.worldPosition(`${boneSide(armSide)}Arm`, new THREE.Vector3());
    const upper = `${boneSide(armSide)}Arm`;
    const lower = `${boneSide(armSide)}ForeArm`;
    const hand = `${boneSide(armSide)}Hand`;
    const fullArmReach = Math.min(solver.length(upper, lower) + solver.length(lower, hand), ARM_LENGTH_M) * 0.99;

    // Resolve *both* ends directly in world space (no double-transform).
    const wFrom = wristFor(armSide, from);
    const wTo = wristFor(armSide, to);
    let wrist = wFrom.clone().lerp(wTo, blend);
    const spineCenter = solver.worldPosition('Spine1', new THREE.Vector3());
    const armOut = shoulder.clone().sub(spineCenter);
    armOut.y = 0;
    if (armOut.lengthSq() > 1e-6) armOut.normalize();

    if (blend > 0 && blend < 1 && from !== to && armOut.lengthSq() > 1e-6) {
      // If the straight entry chord between front-of-body and rear-rib targets
      // cuts through the trunk capsule (e.g. Jumbi/Low Block -> side-facing Back
      // Stance chamber), bow smoothly outward around this arm's own side of the
      // rib cage so projectOutOfBody never snaps across the capsule axis.
      const mid = wFrom.clone().lerp(wTo, 0.5);
      // Sample with an extra 0.03 m buffer beyond projectOutOfBody's 0.065 m
      // margin and scale proportionally (zero step discontinuity at chordPen=0).
      const chordPen = Math.max(
        bodyPenetration(mid, volume, 0.095),
        bodyPenetration(wFrom.clone().lerp(wTo, 0.35), volume, 0.095),
        bodyPenetration(wFrom.clone().lerp(wTo, 0.65), volume, 0.095)
      );
      if (chordPen > 0) {
        wrist.addScaledVector(armOut, chordPen * 1.5 * Math.sin(Math.PI * blend));
      }
    }
    const targetPole = slerpDir(from.pole, to.pole, blend);

    // Hold the wrist clear of the body by wrist+fist clearance margin (0.065 m) so
    // the extended fist (HandMiddle1) also stays outside the trunk/head capsules.
    const projected = projectOutOfBody(wrist, volume, 0.065);
    if (projected.distanceToSquared(wrist) > 1e-10) {
      const delta = projected.clone().sub(shoulder);
      const dist = delta.length();
      if (dist > 1e-8) {
        wrist = shoulder.clone().addScaledVector(delta.divideScalar(dist), Math.min(fullArmReach, dist));
      }
    }

    const solveWith = (poleDir: THREE.Vector3) => {
      solver.solveTwoBoneIK(upper, lower, hand, wrist, poleDir, { maxReachFactor: 0.99 });
      return solver.worldPosition(lower, new THREE.Vector3());
    };

    let pole = dirToWorld(targetPole);
    if (blend > 0 && blend < 1 && from !== to && armOut.lengthSq() > 1e-6) {
      // When the torso pivots ~180° (e.g. Right Horseback -> Left Horseback),
      // the authored start/end elbow poles are nearly antipodal so a plain slerp
      // cuts straight down through the shoulder->wrist axis (IK singularity).
      // Smoothly guide opposed poles around the live outward-and-back elbow arc.
      const pFromW = dirToWorld(from.pole);
      const pToW = dirToWorld(to.pole);
      const poleDot = pFromW.dot(pToW);
      if (poleDot < -0.3) {
        const w = smoothstep(clamp01((-poleDot - 0.3) / 0.5));
        const liveMid = armOut
          .clone()
          .multiplyScalar(0.75)
          .addScaledVector(pelvisForward, -0.75)
          .addScaledVector(UP, -0.25)
          .normalize();
        const a = slerpVec(pFromW, liveMid, blend);
        const b = slerpVec(liveMid, pToW, blend);
        const guided = slerpVec(a, b, blend);
        pole = slerpVec(pole, guided, w);
      }
    }
    const elbow = solveWith(pole);
    const penetration = bodyPenetration(elbow, volume, 0.045);
    if (penetration > 0) {
      // Push the elbow pole smoothly outward from the nearest trunk capsule.
      const outward = new THREE.Vector3();
      let distance = Infinity;
      for (const capsule of volume) {
        const axis = new THREE.Vector3().subVectors(capsule.b, capsule.a);
        const lengthSq = axis.lengthSq();
        const s0 = lengthSq > 1e-12
          ? THREE.MathUtils.clamp(new THREE.Vector3().subVectors(elbow, capsule.a).dot(axis) / lengthSq, 0, 1)
          : 0;
        const onAxis = capsule.a.clone().addScaledVector(axis, s0);
        const gap = elbow.distanceTo(onAxis);
        if (gap - capsule.radius < distance) {
          distance = gap - capsule.radius;
          outward.subVectors(elbow, onAxis);
        }
      }
      if (outward.lengthSq() > 1e-8) {
        pole = pole.clone().addScaledVector(outward.normalize(), Math.min(2.0, penetration * 18)).normalize();
        solveWith(pole);
      }
    }

    // Roll: blend the *angle* about the live limb axis instead of the direction
    // itself. Palm-up and palm-down are antipodal, and even a slerped direction
    // can pass close enough to the limb for its perpendicular component to
    // collapse — the fist then whips round (measured 64° in one frame on the low
    // block). Rotating the roll about the forearm keeps the fist where the IK put
    // it and is the corkscrew the technique actually uses.
    let roll = dirToWorld(to.rollUp);
    if (blend < 0.999 && from !== to) {
      const elbowPos = solver.worldPosition(lower, new THREE.Vector3());
      const forearmAxis = wrist.clone().sub(elbowPos);
      const axis = forearmAxis.lengthSq() > 1e-6 ? forearmAxis.normalize() : wrist.clone().sub(shoulder).normalize();
      const rollFrom = dirToWorld(from.rollUp).projectOnPlane(axis);
      const rollTo = dirToWorld(to.rollUp).projectOnPlane(axis);
      if (rollFrom.lengthSq() > 1e-6 && rollTo.lengthSq() > 1e-6) {
        const a = rollFrom.normalize();
        const b = rollTo.normalize();
        const dotAB = THREE.MathUtils.clamp(a.dot(b), -1, 1);
        let angle = Math.atan2(new THREE.Vector3().crossVectors(a, b).dot(axis), dotAB);
        if (dotAB < -0.95) {
          // Antipodal entry roll: guarantee the midpoint passes laterally outward
          // (thumb sweeping over the top) instead of picking an arbitrary sign.
          const lateral = dirToWorld([sideSign(armSide), 0, 0]);
          const posMid = a.clone().applyAxisAngle(axis, Math.PI * 0.5);
          angle = posMid.dot(lateral) >= 0 ? Math.PI : -Math.PI;
        }
        roll = a.clone().applyAxisAngle(axis, angle * blend);
      }
    }
    // Cap elbow-joint axial twist at ~90° (π/2) and distribute any remaining
    // pronation/supination onto the wrist so the elbow sleeve never collapses
    // into a 180° linear-blend-skinning pinch.
    solver.alignRoll(lower, roll, Math.PI * 0.5);

    // In Jumbi ready stance, bend the wrists slightly outward (~26°) so both
    // fists sit squared straight ahead with knuckles horizontal to the floor.
    if (input.actionType === 'ready' && input.techniqueId !== 'bo_jumeok_ready') {
      solver.rotateAboutWorldAxis(hand, UP, THREE.MathUtils.degToRad(26 * sideSign(armSide)));
    }
  };

  const current = armTargetsAt(input, p);
  // Across a boundary, blend each physical arm (left→left, right→right) from
  // where the previous step actually left it, never swapping sides when the
  // active technique hand alternates.
  const entry = input.entry;
  const prev = entry?.prevArms;
  place('left', prev?.left ?? current.left, current.left, u);
  place('right', prev?.right ?? current.right, current.right, u);
}

/** Exposed for tests: the stance table is part of the pose contract. */
export const STANCE_GEOMETRY = STANCES;
export type { StanceGeometry };
