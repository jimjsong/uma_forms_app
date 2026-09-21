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
