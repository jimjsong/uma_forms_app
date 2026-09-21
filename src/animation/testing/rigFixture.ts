import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

/**
 * Test-only rig fixture.
 *
 * `useGLTF` is unavailable in a Node test process, so the GLB is parsed directly:
 * only the node graph (names + local transforms) is needed, which is exactly what
 * the glTF JSON chunk contains. The resulting hierarchy reproduces the same stack
 * the app renders (`AvatarMartialArtist`): a root group holding an inner group
 * rotated -90° about X and scaled 1.78, which is what turns the Z-up Tripo source
 * model into an upright, metre-scaled character standing on the floor.
 *
 * Measured facts about this rig (world space, character facing +Z, up +Y):
 *   - ankle joint at y ≈ 0.097, hip joint at y ≈ 0.789 (bind pose)
 *   - thigh 0.377, shin 0.326, arm segments 0.181 / 0.259
 *   - bone local axes do NOT match Mixamo conventions, hence world-space posing.
 */

export const RIG_ROOT_ROTATION_X = -Math.PI / 2;
export const RIG_ROOT_SCALE = 1.78;

export interface RigFixture {
  root: THREE.Group;
  scene: THREE.Object3D;
  boneNames: string[];
}

function readGlbJson(file: string): {
  nodes: Array<Record<string, unknown>>;
  skins?: Array<{ joints?: number[] }>;
} {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file} is not a GLB`);
  let offset = 12;
  while (offset < buf.length) {
    const length = buf.readUInt32LE(offset);
    const type = buf.readUInt32LE(offset + 4);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 0x4e4f534a) {
      return JSON.parse(new TextDecoder().decode(data));
    }
    offset += 8 + length + ((4 - (length % 4)) % 4);
  }
  throw new Error(`${file} has no JSON chunk`);
}

export function loadSenseiRig(): RigFixture {
  const file = path.resolve(process.cwd(), 'public/models/sensei.glb');
  const json = readGlbJson(file);

  // glTF joint nodes become THREE.Bone (that is what GLTFLoader does and what
  // makes skeleton traversal / PoseSolver work).
  const jointIndices = new Set<number>();
  (json.skins || []).forEach((skin) => (skin.joints || []).forEach((j) => jointIndices.add(j)));

  const objects = json.nodes.map((node, index) => {
    const object: THREE.Object3D = jointIndices.has(index) ? new THREE.Bone() : new THREE.Object3D();
    object.name = (node.name as string) || `node_${index}`;
    if (node.matrix) {
      const matrix = new THREE.Matrix4().fromArray(node.matrix as number[]);
      matrix.decompose(object.position, object.quaternion, object.scale);
    } else {
      if (node.translation) object.position.fromArray(node.translation as number[]);
      if (node.rotation) object.quaternion.fromArray(node.rotation as number[]);
      if (node.scale) object.scale.fromArray(node.scale as number[]);
    }
    return object;
  });

  const children = json.nodes.map(() => [] as number[]);
  json.nodes.forEach((node, index) => {
    (children[index] = ((node.children as number[]) || []).slice()).forEach((child) => {
      objects[index].add(objects[child]);
    });
  });

  const sceneRoot = new THREE.Group();
  sceneRoot.name = 'sensei.glb';
  json.nodes.forEach((_, index) => {
    const isChild = children.some((list) => list.includes(index));
    if (!isChild) sceneRoot.add(objects[index]);
  });

  const root = new THREE.Group();
  const inner = new THREE.Group();
  inner.rotation.set(RIG_ROOT_ROTATION_X, 0, 0);
  inner.scale.setScalar(RIG_ROOT_SCALE);
  inner.add(sceneRoot);
  root.add(inner);

  const boneNames: string[] = [];
  root.traverse((child) => {
    if ((child as THREE.Bone).isBone) boneNames.push(child.name);
  });

  return { root, scene: sceneRoot, boneNames };
}
