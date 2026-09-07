import * as THREE from 'three';
import type { EvaluatedMovementState } from './evaluateMovement';
import type { StandardBoneName } from './rigAdapter';
import type { Quat } from '../domain/types';

/**
 * Returns the mirrored counterpart for any standard humanoid bone name.
 */
export function getMirroredBoneName(boneName: StandardBoneName): StandardBoneName {
  if (boneName.startsWith('Left')) {
    return boneName.replace(/^Left/, 'Right') as StandardBoneName;
  } else if (boneName.startsWith('Right')) {
    return boneName.replace(/^Right/, 'Left') as StandardBoneName;
  }
  return boneName;
}

/**
 * Reflects a rotation quaternion across the sagittal (X=0) symmetry plane.
 * For standard right-handed coordinates (+X right, +Y up, +Z forward):
 * Reflecting across X plane inverts x and w (or y and z depending on convention).
 * Quat [x, y, z, w] reflection across X: [-x, y, z, -w] or equivalent [x, -y, -z, w].
 */
export function mirrorQuaternion(q: Quat): Quat {
  const [x, y, z, w] = q;
  return [-x, y, z, -w];
}

/**
 * Applies pure evaluated movement state to a 3D avatar hierarchy and root object.
 */
export function applyEvaluatedPoseToRig(
  bonesMap: Map<StandardBoneName, THREE.Bone>,
  state: EvaluatedMovementState,
  rootGroup: THREE.Group | null,
  isMirrorMode: boolean = false
) {
  // 1. Root group translation & heading
  if (rootGroup) {
    const [rx, ry, rz] = state.rootPosition;
    if (isMirrorMode) {
      rootGroup.position.set(-rx, ry, rz);
      rootGroup.rotation.y = -state.rootHeadingRad;
    } else {
      rootGroup.position.set(rx, ry, rz);
      rootGroup.rotation.y = state.rootHeadingRad;
    }
  }

  // 2. Bone orientations
  for (const [boneNameStr, quat] of Object.entries(state.boneRotations)) {
    const sourceBoneName = boneNameStr as StandardBoneName;
    const targetBoneName = isMirrorMode ? getMirroredBoneName(sourceBoneName) : sourceBoneName;
    const targetBone = bonesMap.get(targetBoneName);

    if (targetBone) {
      const [qx, qy, qz, qw] = isMirrorMode ? mirrorQuaternion(quat) : quat;
      targetBone.quaternion.set(qx, qy, qz, qw);
    }
  }
}
