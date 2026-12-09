import * as THREE from 'three';
import type { PoseSolver } from './kinematics';

/**
 * A solid proxy for the trunk and head, assembled from the rig's own joints every
 * frame.
 *
 * It is deliberately crude — a handful of capsules — because that is the level of
 * detail a pose needs. A pose is wrong when a hand or an elbow is inside the body;
 * being five millimetres off the surface is invisible. Walking the joints instead
 * of using a static box keeps the volume valid while the torso leans, twists or
 * drops, which is what makes it usable as a constraint rather than a check.
 *
 * The radii are measured, not guessed: sampling the bind-pose mesh in world space
 * (the sensei scan, after the app's −90° X rotation and 1.78 scale) gives an
 * abdomen half-depth of 0.17–0.19 m including the dobok, a waist/hip half-width
 * around 0.19 m, a neck around 0.10 m and a head around 0.10 m. Bands at
 * y 1.20–1.46 measure 0.5 m wide only because the arms and sleeves are inside
 * those bands, so the chest radius is taken from the depth, not the width.
 */
export interface Capsule {
  a: THREE.Vector3;
  b: THREE.Vector3;
  radius: number;
}

/** Roughly the forearm's own thickness, so a joint is held clear by its own bulk. */
export const LIMB_RADIUS = 0.045;

/** Tolerance below which a penetration is treated as touching, not intersecting. */
export const CLEARANCE_EPSILON = 0.005;

const TRUNK_CHAIN: { from: string; to: string; radius: number }[] = [
  { from: 'Hips', to: 'Spine', radius: 0.185 },
  { from: 'Spine', to: 'Spine1', radius: 0.175 },
  { from: 'Spine1', to: 'Spine2', radius: 0.15 },
  { from: 'Spine2', to: 'Neck', radius: 0.115 },
  { from: 'Neck', to: 'Head', radius: 0.095 },
  { from: 'Head', to: 'HeadTop_End', radius: 0.105 },
];

const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();
const _closest = new THREE.Vector3();

/** The live trunk-and-head volume for the current pose, in world space. */
export function bodyVolume(solver: PoseSolver): Capsule[] {
  return TRUNK_CHAIN.map(({ from, to, radius }) => ({
    a: solver.worldPosition(from, new THREE.Vector3()),
    b: solver.worldPosition(to, new THREE.Vector3()),
    radius,
  }));
}

/** Closest point on a capsule's axis to `point`, written into `_closest`. */
function closestOnAxis(point: THREE.Vector3, cap: Capsule): THREE.Vector3 {
  _ab.subVectors(cap.b, cap.a);
  const lengthSq = _ab.lengthSq();
  const t =
    lengthSq > 1e-12
      ? THREE.MathUtils.clamp(_ap.subVectors(point, cap.a).dot(_ab) / lengthSq, 0, 1)
      : 0;
  return _closest.copy(cap.a).addScaledVector(_ab, t);
}

/** How deep a point sits inside the body, in metres; 0 when it is clear. */
export function bodyPenetration(
  point: THREE.Vector3,
  volume: Capsule[],
  margin = LIMB_RADIUS
): number {
  let worst = 0;
  for (const cap of volume) {
    const distance = point.distanceTo(closestOnAxis(point, cap)) ;
    worst = Math.max(worst, cap.radius + margin - distance);
  }
  return worst;
}

/**
 * Shortest Euclidean distance between two line segments [p1, q1] and [p2, q2].
 * Used for continuous limb-vs-trunk and limb-vs-limb collision checks.
 */
export function segmentSegmentDistance(
  p1: THREE.Vector3,
  q1: THREE.Vector3,
  p2: THREE.Vector3,
  q2: THREE.Vector3
): number {
  const d1 = new THREE.Vector3().subVectors(q1, p1);
  const d2 = new THREE.Vector3().subVectors(q2, p2);
  const r = new THREE.Vector3().subVectors(p1, p2);
  const a = d1.dot(d1);
  const e = d2.dot(d2);
  const f = d2.dot(r);
  const EPS = 1e-10;
  let s = 0;
  let t = 0;

  if (a <= EPS && e <= EPS) return p1.distanceTo(p2);
  if (a <= EPS) {
    t = THREE.MathUtils.clamp(f / e, 0, 1);
  } else {
    const c = d1.dot(r);
    if (e <= EPS) {
      s = THREE.MathUtils.clamp(-c / a, 0, 1);
    } else {
      const b = d1.dot(d2);
      const denom = a * e - b * b;
      s = denom !== 0 ? THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = THREE.MathUtils.clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
      }
    }
  }
  const c1 = p1.clone().addScaledVector(d1, s);
  const c2 = p2.clone().addScaledVector(d2, t);
  return c1.distanceTo(c2);
}

/**
 * Maximum penetration depth of a continuous limb segment [segA, segB] (with radius `margin`)
 * against the trunk-and-head capsule chain; returns 0 when clear.
 */
export function segmentBodyPenetration(
  segA: THREE.Vector3,
  segB: THREE.Vector3,
  volume: Capsule[],
  margin = 0.03
): number {
  let worst = 0;
  for (const cap of volume) {
    const dist = segmentSegmentDistance(segA, segB, cap.a, cap.b);
    worst = Math.max(worst, cap.radius + margin - dist);
  }
  return worst;
}

/**
 * Push a point out of the body volume. Authored targets stay the intent; this is
 * the guarantee that the intent is physically reachable — used on every arm
 * target before the IK runs, so no step can drive a hand through the torso.
 */
export function projectOutOfBody(
  point: THREE.Vector3,
  volume: Capsule[],
  margin = LIMB_RADIUS
): THREE.Vector3 {
  const out = point.clone();
  const push = new THREE.Vector3();
  for (let pass = 0; pass < 4; pass++) {
    let worst = CLEARANCE_EPSILON;
    let worstCap: Capsule | null = null;
    for (const cap of volume) {
      const distance = out.distanceTo(closestOnAxis(out, cap));
      const penetration = cap.radius + margin - distance;
      if (penetration > worst) {
        worst = penetration;
        worstCap = cap;
      }
    }
    if (!worstCap) break;
    closestOnAxis(out, worstCap);
    push.subVectors(out, _closest);
    // Dead centre of a capsule has no outward direction: push forward instead.
    if (push.lengthSq() < 1e-10) push.set(0, 0, 1);
    out.copy(_closest).addScaledVector(push.normalize(), worstCap.radius + margin);
  }
  return out;
}
