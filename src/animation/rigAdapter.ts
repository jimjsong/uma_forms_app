import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';

/**
 * Standard canonical humanoid bone names.
 * These correspond to standard Mixamo / humanoid joint names without prefixes.
 */
export const STANDARD_BONE_NAMES = [
  // Core
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'HeadTop_End',

  // Left Arm & Hand
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'LeftHandThumb1',
  'LeftHandThumb2',
  'LeftHandThumb3',
  'LeftHandIndex1',
  'LeftHandIndex2',
  'LeftHandIndex3',
  'LeftHandMiddle1',
  'LeftHandMiddle2',
  'LeftHandMiddle3',
  'LeftHandRing1',
  'LeftHandRing2',
  'LeftHandRing3',
  'LeftHandPinky1',
  'LeftHandPinky2',
  'LeftHandPinky3',

  // Right Arm & Hand
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'RightHandThumb1',
  'RightHandThumb2',
  'RightHandThumb3',
  'RightHandIndex1',
  'RightHandIndex2',
  'RightHandIndex3',
  'RightHandMiddle1',
  'RightHandMiddle2',
  'RightHandMiddle3',
  'RightHandRing1',
  'RightHandRing2',
  'RightHandRing3',
  'RightHandPinky1',
  'RightHandPinky2',
  'RightHandPinky3',

  // Left Leg & Foot
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'LeftToeBase',

  // Right Leg & Foot
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
  'RightToeBase',
] as const;

export type StandardBoneName = (typeof STANDARD_BONE_NAMES)[number];

export interface RigInspectionResult {
  modelName: string;
  totalMeshes: number;
  totalTriangles: number;
  totalVertices: number;
  boundingBox: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  heightMeters: number;
  boneCount: number;
  detectedBones: string[];
  standardBonesFound: StandardBoneName[];
  missingStandardBones: StandardBoneName[];
  hasFingers: boolean;
  hasNonFiniteTransforms: boolean;
  nonFiniteErrors: string[];
  materials: {
    meshName: string;
    materialName: string;
    hasTexture: boolean;
  }[];
}

/**
 * Normalizes bone names by stripping known prefixes ('mixamorig', 'mixamorig:', etc.)
 */
export function normalizeBoneName(rawName: string): StandardBoneName | null {
  const cleaned = rawName.replace(/^mixamorig:?_?/i, '');
  if (STANDARD_BONE_NAMES.includes(cleaned as StandardBoneName)) {
    return cleaned as StandardBoneName;
  }
  return null;
}

/**
 * Maps all bones in an Object3D hierarchy to a standardized bone map.
 */
export function extractStandardBones(root: THREE.Object3D): Map<StandardBoneName, THREE.Bone> {
  const boneMap = new Map<StandardBoneName, THREE.Bone>();

  root.traverse((child) => {
    if ((child as THREE.Bone).isBone) {
      const standardName = normalizeBoneName(child.name);
      if (standardName && !boneMap.has(standardName)) {
        boneMap.set(standardName, child as THREE.Bone);
      }
    }
  });

  return boneMap;
}

/**
 * Inspects a 3D model hierarchy for geometry, topology, scale, and rig integrity.
 */
export function inspectModel(root: THREE.Object3D, modelName = 'Model'): RigInspectionResult {
  let totalMeshes = 0;
  let totalTriangles = 0;
  let totalVertices = 0;
  const detectedBones: string[] = [];
  const standardBonesFound: StandardBoneName[] = [];
  const nonFiniteErrors: string[] = [];
  const materials: RigInspectionResult['materials'] = [];

  // Update world matrices before computing bounding box
  root.updateWorldMatrix(true, true);
  const bbox = new THREE.Box3().setFromObject(root);

  root.traverse((child) => {
    // Check finite transforms
    const { position, rotation, scale } = child;
    if (
      !Number.isFinite(position.x) || !Number.isFinite(position.y) || !Number.isFinite(position.z) ||
      !Number.isFinite(rotation.x) || !Number.isFinite(rotation.y) || !Number.isFinite(rotation.z) ||
      !Number.isFinite(scale.x) || !Number.isFinite(scale.y) || !Number.isFinite(scale.z)
    ) {
      nonFiniteErrors.push(`Non-finite transform detected on node "${child.name}"`);
    }

    // Inspect bones
    if ((child as THREE.Bone).isBone) {
      detectedBones.push(child.name);
      const standardName = normalizeBoneName(child.name);
      if (standardName && !standardBonesFound.includes(standardName)) {
        standardBonesFound.push(standardName);
      }
    }

    // Inspect meshes
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      totalMeshes++;
      const geometry = mesh.geometry;
      if (geometry) {
        const posAttr = geometry.getAttribute('position');
        if (posAttr) {
          totalVertices += posAttr.count;
        }
        if (geometry.index) {
          totalTriangles += geometry.index.count / 3;
        } else if (posAttr) {
          totalTriangles += posAttr.count / 3;
        }
      }

      // Materials
      const meshMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      meshMats.forEach((mat) => {
        if (mat) {
          const stdMat = mat as THREE.MeshStandardMaterial;
          materials.push({
            meshName: mesh.name || 'UnnamedMesh',
            materialName: mat.name || 'UnnamedMaterial',
            hasTexture: Boolean(stdMat.map),
          });
        }
      });
    }
  });

  const missingStandardBones = STANDARD_BONE_NAMES.filter(
    (name) => !standardBonesFound.includes(name)
  );

  const hasFingers = [
    'LeftHandThumb1',
    'LeftHandIndex1',
    'RightHandThumb1',
    'RightHandIndex1',
  ].every((f) => standardBonesFound.includes(f as StandardBoneName));

  const size = new THREE.Vector3();
  bbox.getSize(size);

  return {
    modelName,
    totalMeshes,
    totalTriangles: Math.round(totalTriangles),
    totalVertices,
    boundingBox: {
      min: [bbox.min.x, bbox.min.y, bbox.min.z],
      max: [bbox.max.x, bbox.max.y, bbox.max.z],
      size: [size.x, size.y, size.z],
    },
    heightMeters: size.y,
    boneCount: detectedBones.length,
    detectedBones,
    standardBonesFound,
    missingStandardBones,
    hasFingers,
    hasNonFiniteTransforms: nonFiniteErrors.length > 0,
    nonFiniteErrors,
    materials,
  };
}

/**
 * Safely clones a model using SkeletonUtils and deeply clones its materials
 * so diagnostic view mutations (clay/wireframe) do not mutate shared GLTF cache.
 */
export function cloneModelWithIsolatedMaterials(scene: THREE.Group): THREE.Group {
  const clone = SkeletonUtils.clone(scene) as THREE.Group;

  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => m.clone());
      } else if (mesh.material) {
        mesh.material = mesh.material.clone();
      }

      // Store original material reference on userData for switching back
      mesh.userData.__originalMaterial = Array.isArray(mesh.material)
        ? mesh.material.map((m) => m.clone())
        : mesh.material.clone();
    }
  });

  return clone;
}

export type MaterialAuditMode = 'original' | 'clay' | 'wireframe';

const clayMaterial = new THREE.MeshStandardMaterial({
  color: 0xdedede,
  roughness: 0.82,
  metalness: 0.05,
  flatShading: false,
  side: THREE.DoubleSide,
});

const wireframeMaterial = new THREE.MeshBasicMaterial({
  color: 0x3b82f6,
  wireframe: true,
});

/**
 * Applies diagnostic material mode without polluting shared assets.
 */
export function applyMaterialMode(root: THREE.Object3D, mode: MaterialAuditMode) {
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;

      if (mode === 'original') {
        if (mesh.userData.__originalMaterial) {
          mesh.material = Array.isArray(mesh.userData.__originalMaterial)
            ? mesh.userData.__originalMaterial.map((m: THREE.Material) => m.clone())
            : mesh.userData.__originalMaterial.clone();
        }
      } else if (mode === 'clay') {
        mesh.material = clayMaterial;
      } else if (mode === 'wireframe') {
        mesh.material = wireframeMaterial;
      }
    }
  });
}

/**
 * Captures clean rest pose quaternions for all detected standard bones.
 */
export function captureRestPose(
  bones: Map<StandardBoneName, THREE.Bone>
): Map<StandardBoneName, THREE.Quaternion> {
  const restQuats = new Map<StandardBoneName, THREE.Quaternion>();
  bones.forEach((bone, name) => {
    restQuats.set(name, bone.quaternion.clone());
  });
  return restQuats;
}

/**
 * Resets all standard bones to their cached rest quaternions.
 */
export function resetToRestPose(
  bones: Map<StandardBoneName, THREE.Bone>,
  restQuats: Map<StandardBoneName, THREE.Quaternion>
) {
  bones.forEach((bone, name) => {
    const rest = restQuats.get(name);
    if (rest) {
      bone.quaternion.copy(rest);
    }
  });
}

/**
 * Diagnostic test pose definitions for evaluating deformations in Phase 1 & 2.
 */
export type DiagnosticPoseId =
  | 'rest'
  | 'punch_middle'
  | 'high_block'
  | 'low_block'
  | 'front_kick_extension'
  | 'fist_clench_check';

export function applyDiagnosticPose(
  poseId: DiagnosticPoseId,
  bones: Map<StandardBoneName, THREE.Bone>,
  restQuats: Map<StandardBoneName, THREE.Quaternion>
) {
  // Always reset to rest first
  resetToRestPose(bones, restQuats);

  if (poseId === 'rest') {
    return;
  }

  const applyFist = (side: 'Left' | 'Right') => {
    ['Index', 'Middle', 'Ring', 'Pinky'].forEach((finger) => {
      const b1 = bones.get(`${side}Hand${finger}1` as StandardBoneName);
      const b2 = bones.get(`${side}Hand${finger}2` as StandardBoneName);
      const b3 = bones.get(`${side}Hand${finger}3` as StandardBoneName);
      if (b1) b1.rotateX(1.35);
      if (b2) b2.rotateX(1.52);
      if (b3) b3.rotateX(1.26);
    });

    const isLeft = side === 'Left';
    const t1 = bones.get(`${side}HandThumb1` as StandardBoneName);
    const t2 = bones.get(`${side}HandThumb2` as StandardBoneName);
    const t3 = bones.get(`${side}HandThumb3` as StandardBoneName);
    if (t1) {
      t1.rotateX(0.35);
      t1.rotateY(isLeft ? 0.52 : -0.52);
      t1.rotateZ(isLeft ? -1.05 : 1.05);
    }
    if (t2) t2.rotateX(0.52);
    if (t3) t3.rotateX(1.05);
  };

  if (poseId === 'fist_clench_check') {
    applyFist('Left');
    applyFist('Right');
    return;
  }

  if (poseId === 'punch_middle') {
    applyFist('Left');
    applyFist('Right');

    // Right hand punch forward, Left hand chambered at waist
    const rArm = bones.get('RightArm');
    const rForeArm = bones.get('RightForeArm');
    const rHand = bones.get('RightHand');
    if (rArm) {
      rArm.rotateX(-1.3);
      rArm.rotateZ(0.1);
    }
    if (rForeArm) {
      rForeArm.rotateY(1.45); // Pronation
    }
    if (rHand) {
      rHand.rotateX(0.05);
    }

    const lArm = bones.get('LeftArm');
    const lForeArm = bones.get('LeftForeArm');
    if (lArm) {
      lArm.rotateX(0.45);
      lArm.rotateZ(0.2);
    }
    if (lForeArm) {
      lForeArm.rotateX(-1.5); // 90 deg elbow flex at hip
      lForeArm.rotateY(-1.45); // Supination (palm up)
    }

    // Walking stance (Ap-seogi): left foot forward
    const lUpLeg = bones.get('LeftUpLeg');
    const lLeg = bones.get('LeftLeg');
    const rUpLeg = bones.get('RightUpLeg');
    if (lUpLeg) lUpLeg.rotateX(-0.35);
    if (lLeg) lLeg.rotateX(0.2);
    if (rUpLeg) rUpLeg.rotateX(0.25);
  } else if (poseId === 'high_block') {
    applyFist('Left');
    applyFist('Right');

    // Left high block above forehead
    const lArm = bones.get('LeftArm');
    const lForeArm = bones.get('LeftForeArm');
    if (lArm) {
      lArm.rotateX(-2.1);
      lArm.rotateZ(-0.4);
    }
    if (lForeArm) {
      lForeArm.rotateX(-1.3);
      lForeArm.rotateY(-1.1);
    }

    // Right chamber
    const rArm = bones.get('RightArm');
    const rForeArm = bones.get('RightForeArm');
    if (rArm) rArm.rotateX(0.45);
    if (rForeArm) {
      rForeArm.rotateX(-1.5);
      rForeArm.rotateY(1.45);
    }
  } else if (poseId === 'low_block') {
    applyFist('Left');
    applyFist('Right');

    // Left low block over lead thigh
    const lArm = bones.get('LeftArm');
    const lForeArm = bones.get('LeftForeArm');
    if (lArm) {
      lArm.rotateX(-0.6);
      lArm.rotateZ(-0.3);
    }
    if (lForeArm) {
      lForeArm.rotateX(-0.4);
    }

    // Right chamber
    const rArm = bones.get('RightArm');
    const rForeArm = bones.get('RightForeArm');
    if (rArm) rArm.rotateX(0.45);
    if (rForeArm) {
      rForeArm.rotateX(-1.5);
      rForeArm.rotateY(1.45);
    }
  } else if (poseId === 'front_kick_extension') {
    applyFist('Left');
    applyFist('Right');

    // Right leg extended in front kick
    const rUpLeg = bones.get('RightUpLeg');
    const rLeg = bones.get('RightLeg');
    const rFoot = bones.get('RightFoot');
    if (rUpLeg) rUpLeg.rotateX(-1.45); // Thigh horizontal/high
    if (rLeg) rLeg.rotateX(0.1); // Knee extended
    if (rFoot) rFoot.rotateX(0.7); // Ankle plantarflexed (ap chuk / ball of foot)

    // Supporting left leg
    const lUpLeg = bones.get('LeftUpLeg');
    const lLeg = bones.get('LeftLeg');
    if (lUpLeg) lUpLeg.rotateX(0.1);
    if (lLeg) lLeg.rotateX(0.15); // Slight bend in supporting knee

    // Guard arm posture
    const lArm = bones.get('LeftArm');
    const lForeArm = bones.get('LeftForeArm');
    const rArm = bones.get('RightArm');
    const rForeArm = bones.get('RightForeArm');
    if (lArm) lArm.rotateX(-0.5);
    if (lForeArm) lForeArm.rotateX(-1.4);
    if (rArm) rArm.rotateX(-0.5);
    if (rForeArm) rForeArm.rotateX(-1.4);
  }
}
