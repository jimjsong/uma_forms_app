import * as THREE from 'three';
import type { PoseSolver } from './kinematics';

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
export type StanceKind = 'walking' | 'front' | 'parallel';
export type BlockHeight = 'low' | 'middle' | 'high';

export interface StudentPoseInput {
  actionType: 'block' | 'punch' | 'kick' | 'ready' | 'strike';
  blockHeight?: BlockHeight;
  techniqueSide: TechniqueSide;
  stanceKind: StanceKind;
  stanceLead: TechniqueSide | 'neutral';
  /** 0 → chamber, 1 → technique complete. */
  progress: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Knee/elbow pole. A hinge can only bend one way, and this direction stays
 * stable through the whole kick: th⟪HERMES-CONTEXT-COMPRESSION: 252 of 452 chars omitted here by Hermes's context compressor. This is NOT part of the original tool call and must never be reproduced in new output — always write full, untruncated content.⟫
/**
 * Knee/elbow pole. A hinge can only bend one way, and this direction stays
 * stable through the whole kick: the knee bulges forward while the thigh hangs,
 * sags below the line when the leg is extended, and never becomes parallel to
 * the leg (which would flip the knee inside out mid-snap).
 */
const LEG_POLE = new THREE.Vector3(0, -0.36, 0.93).normalize();

/** Floor contact height of the ankle joint in the bind pose. */
const ANKLE_HEIGHT = 0.097;
/** Ankle → toe joint offset in the bind pose (a flat foot). */
const FLAT_FOOT_OFFSET = new THREE.Vector3(0, -0.086, 0.151);
/** Distance from the ankle joint to the toe joint. */
const FOOT_LENGTH = FLAT_FOOT_OFFSET.length();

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
    leadX: 0.165,
    rearX: 0.165,
    pelvisDrop: 0,
    leadToeOutDeg: 5,
    rearToeOutDeg: 5,
    torsoYawDeg: 0,
  },
  walking: {
    leadZ: 0.26,
    rearZ: -0.24,
    leadX: 0.1,
    rearX: 0.13,
    pelvisDrop: 0.05,
    leadToeOutDeg: 6,
    rearToeOutDeg: 28,
    torsoYawDeg: 8,
  },
  front: {
    leadZ: 0.36,
    rearZ: -0.33,
    leadX: 0.12,
    rearX: 0.16,
    pelvisDrop: 0.13,
    leadToeOutDeg: 8,
    rearToeOutDeg: 30,
    torsoYawDeg: 0,
  },
};

type Vec3 = [number, number, number];

/** Where one arm ends up, where its elbow bulges, and how the hand is rolled. */
interface ArmTarget {
  /** Wrist position in body coordinates. */
  wrist: Vec3;
  /** Direction the elbow bulges. */
  pole: Vec3;
  /** The direction the back of the hand faces. */
  rollUp: Vec3;
}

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

const lerpArm = (a: ArmTarget, b: ArmTarget, t: number): ArmTarget => ({
  wrist: lerp3(a.wrist, b.wrist, t),
  pole: lerp3(a.pole, b.pole, t),
  rollUp: lerp3(a.rollUp, b.rollUp, t),
});

// ── arm target tables ────────────────────────────────────────────────────────
// Every wrist target sits inside the 0.44 m shoulder→wrist sphere; anything
// beyond it is clamped by the IK (which would look like a locked-out arm), so
// these numbers are the contract that keeps punches and blocks reachable.

/** Fist chambered at its own hip, palm up — the universal "ready" position. */
function hipChamber(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    wrist: [0.2 * s, 1.0, -0.11],
    pole: [0.55 * s, -0.35, -0.75],
    rollUp: [0, -1, 0], // palm up
  };
}

/** Fist drawn forward past the hip, used as the pull-in point for a strike. */
function pullIn(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    wrist: [0.16 * s, 1.08, 0.18],
    pole: [0.6 * s, -0.5, -0.1],
    rollUp: [0, 1, 0],
  };
}

/**
 * Momtong jireugi (몸통지르기): straight centre-line extension at solar-plexus
 * height. Aimed from the shoulder so the arm reaches full extension instead of
 * guessing an absolute point.
 */
function punchFinish(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  const shoulder = new THREE.Vector3(0.23 * s, 1.347, -0.075);
  const direction = new THREE.Vector3(-0.3 * s, -0.16, 1).normalize();
  const wrist = shoulder.clone().addScaledVector(direction, 0.425);
  return {
    wrist: [wrist.x, wrist.y, wrist.z],
    pole: [0.6 * s, -0.75, -0.2],
    rollUp: [0, 1, 0], // palm down
  };
}

/** Arae makgi (아래막기): fist crosses the opposite shoulder, then sweeps down. */
function lowBlockChamber(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    wrist: [-0.06 * s, 1.4, 0.12],
    pole: [0.35 * s, -0.2, 0.9],
    rollUp: [0, -1, 0],
  };
}

function lowBlockFinish(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    // Just in front of the centre line, two fists above the lead knee.
    wrist: [0.15 * s, 1.02, 0.19],
    pole: [0.35 * s, -0.8, -0.45],
    rollUp: [0, 1, 0], // knuckles down, palm facing the floor
  };
}

/** Eolgol makgi (얼굴막기): forearm rises diagonally in front of the forehead. */
function highBlockChamber(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    wrist: [0.06 * s, 1.1, 0.02],
    pole: [0.5 * s, -0.7, -0.5],
    rollUp: [0, -1, 0],
  };
}

function highBlockFinish(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    wrist: [0.06 * s, 1.6, 0.14],
    pole: [0.75 * s, 0.15, 0.65],
    rollUp: [0, 1, 0],
  };
}

/** Momtong an-makgi (몸통안막기): forearm sweeps in across the chest. */
function innerBlockChamber(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    wrist: [0.37 * s, 1.33, -0.3],
    pole: [0.55 * s, 0.35, -0.4],
    rollUp: [0, 1, 0],
  };
}

function innerBlockFinish(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    // Fist finishes just past the centre line at shoulder height.
    wrist: [-0.03 * s, 1.25, 0.16],
    pole: [0.55 * s, -0.75, 0.1],
    rollUp: [0, 1, 0],
  };
}

/** Sparring-style guard used while the kicking leg is off the floor. */
function guardArm(side: TechniqueSide): ArmTarget {
  const s = sideSign(side);
  return {
    wrist: [0.13 * s, 1.26, 0.2],
    pole: [0.8 * s, -0.6, 0.1],
    rollUp: [0, 1, 0],
  };
}

export function blockTargets(
  height: BlockHeight,
  side: TechniqueSide
): { chamber: ArmTarget; finish: ArmTarget } {
  if (height === 'high') return { chamber: highBlockChamber(side), finish: highBlockFinish(side) };
  if (height === 'middle') return { chamber: innerBlockChamber(side), finish: innerBlockFinish(side) };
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

function legReach(ankle: Vec3, hipY: number, toe: Vec3, sign: number): LegReach {
  const hip = new THREE.Vector3(ANKLE_REST_X * sign, hipY, 0);
  const vector = new THREE.Vector3(ankle[0], ankle[1], ankle[2]).sub(hip);
  return { dir: vector.clone().normalize(), reach: vector.length(), toe: new THREE.Vector3(...toe).normalize() };
}

function slerpVec(a: THREE.Vector3, b: THREE.Vector3, t: number): THREE.Vector3 {
  const angle = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
  if (angle < 1e-5) return a.clone();
  const sin = Math.sin(angle);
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
export function kickFootTarget(p: number, side: TechniqueSide, stance: StanceGeometry): FootTarget {
  const s = sideSign(side);
  const hipY = HIP_REST_Y - stance.pelvisDrop - 0.02;

  const rest = legReach([stance.leadX * s, ANKLE_HEIGHT, stance.leadZ], hipY, [-0.07 * s, 0, 0.997], s);
  const chamber = legReach([0.09 * s, 0.575, 0.175], hipY, [0, -0.5, 0.87], s);
  const impact = legReach([0.09 * s, 0.95, 0.58], hipY, [-0.36 * s, 0.15, 0.92], s);

  const mix = (a: LegReach, b: LegReach, t: number): LegReach => ({
    dir: slerpVec(a.dir, b.dir, t),
    reach: a.reach + (b.reach - a.reach) * t,
    toe: slerpVec(a.toe, b.toe, t),
  });

  let phase: LegReach;
  if (p < 0.2) phase = mix(rest, chamber, smoothstep(p / 0.2));
  else if (p < 0.4) phase = chamber;
  else if (p < 0.62) phase = mix(chamber, impact, smoothstep((p - 0.4) / 0.22));
  else if (p < 0.78) phase = mix(impact, chamber, smoothstep((p - 0.62) / 0.16));
  else phase = mix(chamber, rest, smoothstep((p - 0.78) / 0.22));

  const hip = new THREE.Vector3(ANKLE_REST_X * s, hipY, 0);
  const ankle = hip.addScaledVector(phase.dir, phase.reach);
  return { ankle: [ankle.x, ankle.y, ankle.z], toe: [phase.toe.x, phase.toe.y, phase.toe.z] };
}


/** Progress at which the landing step's punch begins (kick step: 차기 후 지르기). */
export const KICK_PUNCH_START = 0.86;

// ── pose assembly ────────────────────────────────────────────────────────────

export function applyStudentPose(solver: PoseSolver, input: StudentPoseInput): void {
  const p = clamp01(input.progress);
  const side = input.techniqueSide;
  const s = sideSign(side);
  const stance = STANCES[input.stanceKind];
  const lead = input.stanceLead === 'neutral' ? side : input.stanceLead;
  const rear = otherSide(lead);
  const isKick = input.actionType === 'kick';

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

  // ── 1. Pelvis and torso ───────────────────────────────────────────────────
  solver.translate('Hips', new THREE.Vector3(0, -(stance.pelvisDrop + (isKick ? 0.02 : 0)), 0));

  let torsoYawDeg = stance.torsoYawDeg * s;
  if (input.actionType === 'punch') torsoYawDeg = s * (10 + 21 * powerCurve(p, 0.55));
  if (isKick) torsoYawDeg = 6 * s;
  if (torsoYawDeg !== 0) {
    solver.rotateAboutWorldAxis('Hips', UP, THREE.MathUtils.degToRad(torsoYawDeg * 0.35));
    solver.rotateAboutWorldAxis('Spine1', UP, THREE.MathUtils.degToRad(torsoYawDeg * 0.65));
  }
  if (isKick) {
    // Counterbalance: lean the torso back off the kicking leg.
    solver.rotateAboutWorldAxis('Hips', new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-7));
  }

  // ── 2. Legs ───────────────────────────────────────────────────────────────
  const plantFoot = (footSide: TechniqueSide, x: number, z: number, toeOutDeg: number) => {
    const sign = sideSign(footSide);
    const ankle = toWorld([x * sign, ANKLE_HEIGHT, z]);
    const toeOffset = FLAT_FOOT_OFFSET.clone().applyAxisAngle(
      UP,
      THREE.MathUtils.degToRad(toeOutDeg) * (footSide === 'left' ? 1 : -1)
    );
    const toe = toWorld(new THREE.Vector3(x * sign, ANKLE_HEIGHT, z).add(toeOffset));
    solver.solveTwoBoneIK(`${footSide}UpLeg`, `${footSide}Leg`, `${footSide}Foot`, ankle, FORWARD, {
      maxReachFactor: 0.995,
    });
    solver.aimChildAt(`${footSide}Foot`, toe);
  };

  if (isKick) {
    const foot = kickFootTarget(p, side, stance);
    const ankleWorld = toWorld(foot.ankle);
    solver.solveTwoBoneIK(`${side}UpLeg`, `${side}Leg`, `${side}Foot`, ankleWorld, FORWARD, {
      maxReachFactor: 0.995,
    });
    solver.aimChildAt(
      `${side}Foot`,
      ankleWorld.clone().addScaledVector(dirToWorld(foot.toe), FOOT_LENGTH)
    );
    // The support foot keeps its mark on the mat for the whole kick.
    plantFoot(rear, stance.rearX, stance.rearZ, stance.rearToeOutDeg);
  } else {
    plantFoot(lead, stance.leadX, stance.leadZ, stance.leadToeOutDeg);
    plantFoot(rear, stance.rearX, stance.rearZ, stance.rearToeOutDeg);
  }

  // ── 3. Arms ───────────────────────────────────────────────────────────────
  applyArms(solver, input, p, toWorld, dirToWorld);

  // ── 4. Keep the gaze on the opponent rather than locked to the torso ──────
  if (torsoYawDeg !== 0) {
    solver.rotateAboutWorldAxis('Neck', UP, THREE.MathUtils.degToRad(-torsoYawDeg * 0.5));
  }
}

function applyArms(
  solver: PoseSolver,
  input: StudentPoseInput,
  p: number,
  toWorld: (point: Vec3 | THREE.Vector3) => THREE.Vector3,
  dirToWorld: (direction: Vec3 | THREE.Vector3) => THREE.Vector3
): void {
  const side = input.techniqueSide;
  const offSide = otherSide(side);

  const place = (armSide: TechniqueSide, target: ArmTarget) => {
    solver.solveTwoBoneIK(
      `${armSide}Arm`,
      `${armSide}ForeArm`,
      `${armSide}Hand`,
      toWorld(target.wrist),
      dirToWorld(target.pole),
      { maxReachFactor: 0.99 }
    );
    solver.alignRoll(`${armSide}ForeArm`, dirToWorld(target.rollUp));
  };

  if (input.actionType === 'punch') {
    const mix = powerCurve(p, 0.55);
    place(side, lerpArm(hipChamber(side), punchFinish(side), mix));
    // The reaction fist pulls back to the hip as the punch lands.
    place(offSide, lerpArm(pullIn(offSide), hipChamber(offSide), powerCurve(p, 0.35, 0.15)));
    return;
  }

  if (input.actionType === 'block') {
    const { chamber, finish } = blockTargets(input.blockHeight ?? 'low', side);
    place(side, lerpArm(chamber, finish, powerCurve(p, 0.5, 0.3)));
    place(offSide, hipChamber(offSide));
    return;
  }

  if (input.actionType === 'kick') {
    // Guard is held through the kick; the landed step finishes with a punch.
    const punchMix =
      p <= KICK_PUNCH_START ? 0 : powerCurve((p - KICK_PUNCH_START) / (1 - KICK_PUNCH_START), 0.5);
    place(side, lerpArm(guardArm(side), punchFinish(side), punchMix));
    place(offSide, lerpArm(guardArm(offSide), hipChamber(offSide), punchMix));
    return;
  }

  // 'ready' and any other category: fists in front of the abdomen.
  place(side, {
    wrist: [0.12 * sideSign(side), 1.12, 0.24],
    pole: [0.6 * sideSign(side), -0.5, 0.3],
    rollUp: [0, -1, 0],
  });
  place(offSide, {
    wrist: [0.12 * sideSign(offSide), 1.12, 0.24],
    pole: [0.6 * sideSign(offSide), -0.5, 0.3],
    rollUp: [0, -1, 0],
  });
}

/** Exposed for tests: the stance table is part of the pose contract. */
export const STANCE_GEOMETRY = STANCES;
export type { StanceGeometry };
