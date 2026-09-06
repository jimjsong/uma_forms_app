import * as THREE from 'three';
import { PoseKeyframe } from '../types';

/**
 * Pose space utilities.
 *
 * A PoseKeyframe stores, per bone, an XYZ euler (radians) that is composed
 * ON TOP of the bind pose:  final = bindQuat * XYZ(euler).
 * This matches how the original procedural code used bone.rotateX/Y/Z chains,
 * so existing hand-tuned constants convert exactly.
 */

const tmpA = new THREE.Quaternion();
const tmpB = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();

export type Axis = 'x' | 'y' | 'z';

const AXIS_VEC_X = new THREE.Vector3(1, 0, 0);
const AXIS_VEC_Y = new THREE.Vector3(0, 1, 0);
const AXIS_VEC_Z = new THREE.Vector3(0, 0, 1);

/** Build a quaternion from an XYZ euler triple (radians). */
export function eulerToQuat(e: [number, number, number], out: THREE.Quaternion): THREE.Quaternion {
  tmpEuler.set(e[0], e[1], e[2], 'XYZ');
  return out.setFromEuler(tmpEuler);
}

/** Convert a composed quaternion to the XYZ-euler triple stored in PoseKeyframe. */
export function quatToTriple(q: THREE.Quaternion): [number, number, number] {
  tmpEuler.setFromQuaternion(q, 'XYZ');
  return [tmpEuler.x, tmpEuler.y, tmpEuler.z];
}

/** Append an local-axis rotation: q = q * AxisAngle(axis, angle) (same as bone.rotateOnAxis). */
export function rotateLocal(q: THREE.Quaternion, axis: Axis, angle: number): THREE.Quaternion {
  const v = axis === 'x' ? AXIS_VEC_X : axis === 'y' ? AXIS_VEC_Y : AXIS_VEC_Z;
  tmpA.setFromAxisAngle(v, angle);
  return q.multiply(tmpA);
}

/**
 * Flatten a PoseKeyframe into bone -> final quaternion (bind * pose).
 * `restQuats` supplies bind poses; bones missing there are skipped.
 */
export function poseToQuatMap(
  pose: PoseKeyframe | undefined,
  restQuats: Map<string, THREE.Quaternion>,
  out: Map<string, THREE.Quaternion>
): void {
  out.clear();
  if (!pose) return;
  for (const [bone, e] of Object.entries(pose.bones)) {
    const rest = restQuats.get(bone);
    if (!rest) continue;
    tmpB.copy(rest);
    tmpA.setFromEuler(new THREE.Euler(e[0], e[1], e[2], 'XYZ'));
    tmpB.multiply(tmpA);
    out.set(bone, tmpB.clone());
  }
}

/**
 * Blend two pose maps (chamber -> execution) into `out`.
 * Keys are the union of both maps; a missing side falls back to the bind pose.
 */
export function blendQuatMaps(
  from: Map<string, THREE.Quaternion>,
  to: Map<string, THREE.Quaternion>,
  t: number,
  out: Map<string, THREE.Quaternion>
): void {
  out.clear();
  for (const [name, b] of to) {
    const a = from.get(name);
    if (a) {
      const q = a.clone();
      q.slerp(b, t);
      out.set(name, q);
    } else {
      out.set(name, b.clone());
    }
  }
  for (const [name, a] of from) {
    if (!to.has(name)) out.set(name, a.clone());
  }
}

/** Taekwondo power curve (shared by playback and the editor scrub preview). */
export function snapCurve(p: number): number {
  const c = Math.min(1, Math.max(0, p));
  return c < 0.55
    ? 0.5 * Math.pow(c / 0.55, 1.8)
    : 0.5 + 0.5 * Math.pow((c - 0.55) / 0.45, 0.45);
}

/** Shortest-path angle lerp (radians). */
export function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}