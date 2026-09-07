import type { Pose, Quat, Vec3 } from './types';

/**
 * Spherical linear interpolation between two normalized quaternions [x, y, z, w].
 * Always takes the acute angle (shortest path) unless explicitly inverted.
 */
export function slerpQuat(qa: Quat, qb: Quat, t: number): Quat {
  let [ax, ay, az, aw] = qa;
  let [bx, by, bz, bw] = qb;

  // Compute dot product (cosine of half angle)
  let cosHalfTheta = ax * bx + ay * by + az * bz + aw * bw;

  // If negative, negate one quaternion to take the shortest arc
  if (cosHalfTheta < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    cosHalfTheta = -cosHalfTheta;
  }

  // If quaternions are very close, use linear interpolation to avoid division by zero
  if (cosHalfTheta >= 0.9995) {
    const rx = ax + t * (bx - ax);
    const ry = ay + t * (by - ay);
    const rz = az + t * (bz - az);
    const rw = aw + t * (bw - aw);
    const len = Math.hypot(rx, ry, rz, rw) || 1.0;
    return [rx / len, ry / len, rz / len, rw / len];
  }

  const halfTheta = Math.acos(cosHalfTheta);
  const sinHalfTheta = Math.sqrt(1.0 - cosHalfTheta * cosHalfTheta);
  const ratioA = Math.sin((1 - t) * halfTheta) / sinHalfTheta;
  const ratioB = Math.sin(t * halfTheta) / sinHalfTheta;

  return [
    ax * ratioA + bx * ratioB,
    ay * ratioA + by * ratioB,
    az * ratioA + bz * ratioB,
    aw * ratioA + bw * ratioB,
  ];
}

/**
 * Linear interpolation between two 3D vectors.
 */
export function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

/**
 * Resolves a final pose applying explicit precedence:
 * Base Bone Rotations -> Pose-level Overrides -> Contextual / Movement Overrides.
 */
export function resolvePoseTransforms(
  pose: Pose,
  contextualOverrides?: Record<string, Quat>
): {
  boneRotations: Record<string, Quat>;
  pelvisPosition: Vec3;
} {
  const resolvedRotations: Record<string, Quat> = { ...pose.boneRotations };

  // 1. Apply pose overrides
  if (pose.overrides) {
    for (const [bone, quat] of Object.entries(pose.overrides)) {
      resolvedRotations[bone] = quat;
    }
  }

  // 2. Apply movement-specific contextual overrides
  if (contextualOverrides) {
    for (const [bone, quat] of Object.entries(contextualOverrides)) {
      resolvedRotations[bone] = quat;
    }
  }

  return {
    boneRotations: resolvedRotations,
    pelvisPosition: [...pose.pelvisPosition],
  };
}

/**
 * Interpolates between two resolved poses at normalized time t in [0.0, 1.0].
 */
export function interpolateResolvedPoses(
  startRotations: Record<string, Quat>,
  startPelvis: Vec3,
  endRotations: Record<string, Quat>,
  endPelvis: Vec3,
  t: number
): {
  boneRotations: Record<string, Quat>;
  pelvisPosition: Vec3;
} {
  const clampedT = Math.max(0, Math.min(1, t));
  const interpolatedRotations: Record<string, Quat> = {};

  // Union of all bone keys from both poses
  const allBones = new Set([...Object.keys(startRotations), ...Object.keys(endRotations)]);

  for (const bone of allBones) {
    const qStart = startRotations[bone] || [0, 0, 0, 1];
    const qEnd = endRotations[bone] || [0, 0, 0, 1];
    interpolatedRotations[bone] = slerpQuat(qStart, qEnd, clampedT);
  }

  const interpolatedPelvis = lerpVec3(startPelvis, endPelvis, clampedT);

  return {
    boneRotations: interpolatedRotations,
    pelvisPosition: interpolatedPelvis,
  };
}
