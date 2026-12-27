import * as THREE from 'three';

/**
 * Rig-space pose solver.
 *
 * The `sensei.glb` skeleton was authored by a third-party rigger, so its bone
 * local axes do NOT follow the common "Mixamo: local X is the hinge" convention
 * the original animation code assumed. Rotating a bone about its local X axis
 * therefore moves limbs in unexpected directions (e.g. a front kick swinging the
 * leg backwards).
 *
 * This solver avoids the whole class of problem by working in world space:
 * every operation is expressed as a target position or a world-space axis, and
 * the solver converts it back into the bone's local frame using the live parent
 * transform (`local = parentWorld⁻¹ · deltaWorld · parentWorld · localRest`).
 *
 * All rotations are applied relative to the captured rest (bind) pose, so poses
 * stay deterministic and repeatable frame after frame.
 */

const BONE_PREFIX = /^mixamorig:?/i;
const UP = new THREE.Vector3(0, 1, 0);

interface RestPose {
  quaternion: THREE.Quaternion;
  position: THREE.Vector3;
  scale: THREE.Vector3;
}

export interface TwoBoneIkOptions {
  /** Soft clamp on reach as a fraction of the fully extended chain (1 = no clamp). */
  maxReachFactor?: number;
}

export class PoseSolver {
  private readonly bones = new Map<string, THREE.Bone>();
  private readonly rest = new Map<string, RestPose>();
  /** For each bone: the local axis that pointed "up" in world space at rest. */
  private readonly restUpLocal = new Map<string, THREE.Vector3>();
  /** For each bone: the local direction toward the joint it drives, at rest. */
  private readonly restAimLocal = new Map<string, THREE.Vector3>();

  private readonly scratchA = new THREE.Vector3();
  private readonly scratchB = new THREE.Vector3();
  private readonly decomposePos = new THREE.Vector3();
  private readonly decomposeScale = new THREE.Vector3();

  constructor(private readonly root: THREE.Object3D) {
    root.traverse((child) => {
      if (!(child as THREE.Bone).isBone) return;
      const name = child.name.replace(BONE_PREFIX, '');
      this.bones.set(name, child as THREE.Bone);
    });

    root.updateMatrixWorld(true);

    this.bones.forEach((bone, name) => {
      this.rest.set(name, {
        quaternion: bone.quaternion.clone(),
        position: bone.position.clone(),
        scale: bone.scale.clone(),
      });
      // Which local axis pointed up when the rig was in its bind pose?
      const worldQuat = this.objectWorldQuaternion(bone);
      this.restUpLocal.set(name, UP.clone().applyQuaternion(worldQuat.invert()).normalize());

      // And which local direction pointed at the child joint? Together with the
      // up axis this gives a full basis for setting a bone's orientation exactly.
      const child = bone.children.find((c) => (c as THREE.Bone).isBone) as
        | THREE.Bone
        | undefined;
      if (child) {
        const toChild = child.getWorldPosition(new THREE.Vector3()).sub(
          bone.getWorldPosition(new THREE.Vector3())
        );
        if (toChild.lengthSq() > 1e-12) {
          this.restAimLocal.set(
            name,
            toChild.normalize().applyQuaternion(worldQuat.invert()).normalize()
          );
        }
      }
    });
  }

  // ── lookups ────────────────────────────────────────────────────────────────

  has(name: string): boolean {
    return this.bones.has(name);
  }

  bone(name: string): THREE.Bone | undefined {
    return this.bones.get(name);
  }

  /** Distance in world units between two bone origins (bone "lengths" in world space). */
  length(fromName: string, toName: string): number {
    return this.worldPosition(fromName, new THREE.Vector3()).distanceTo(
      this.worldPosition(toName, new THREE.Vector3())
    );
  }

  /** The first child bone, i.e. the joint this bone's rotation swings around. */
  childName(name: string): string | null {
    const bone = this.bones.get(name);
    if (!bone) return null;
    const child = bone.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone | undefined;
    return child ? child.name.replace(BONE_PREFIX, '') : null;
  }

  worldPosition(name: string, target = new THREE.Vector3()): THREE.Vector3 {
    const bone = this.bones.get(name);
    if (!bone) throw new Error(`PoseSolver: unknown bone "${name}"`);
    return bone.getWorldPosition(target);
  }

  worldQuaternion(name: string, target = new THREE.Quaternion()): THREE.Quaternion {
    const bone = this.bones.get(name);
    if (!bone) throw new Error(`PoseSolver: unknown bone "${name}"`);
    return this.objectWorldQuaternion(bone, target);
  }

  private objectWorldQuaternion(bone: THREE.Object3D, target = new THREE.Quaternion()): THREE.Quaternion {
    bone.updateWorldMatrix(true, false);
    // Decompose rather than setFromRotationMatrix: the world matrix carries the
    // rig's scale (1.78 at the root, plus the source file's own unit scale), and
    // setFromRotationMatrix silently returns a non-unit, warped quaternion for a
    // scaled matrix — which would make every world-space pose correction wrong.
    bone.matrixWorld.decompose(this.decomposePos, target, this.decomposeScale);
    return target.normalize();
  }

  /** Flush all bone matrices so subsequent world reads are current. */
  refresh(): void {
    this.root.updateMatrixWorld(true);
  }

  /**
   * The transform from rig/body coordinates (+X left, +Y up, +Z forward, metres)
   * into world space — includes the animated root position and heading.
   */
  rootMatrixWorld(): THREE.Matrix4 {
    this.root.updateMatrixWorld(true);
    return this.root.matrixWorld;
  }

  // ── pose state ─────────────────────────────────────────────────────────────

  resetToRest(): void {
    this.bones.forEach((bone, name) => {
      const rest = this.rest.get(name)!;
      bone.position.copy(rest.position);
      bone.quaternion.copy(rest.quaternion);
      bone.scale.copy(rest.scale);
    });
    this.refresh();
  }

  // ── rotations expressed in world space ─────────────────────────────────────

  /**
   * Applies `deltaWorld` (a rotation about a world-space axis) to a bone, on top
   * of whatever pose it already has.
   */
  applyWorldRotation(name: string, deltaWorld: THREE.Quaternion): boolean {
    const bone = this.bones.get(name);
    if (!bone || !bone.parent) return false;
    const parentWorld = this.objectWorldQuaternion(bone.parent, new THREE.Quaternion());
    const local = parentWorld
      .clone()
      .invert()
      .multiply(deltaWorld)
      .multiply(parentWorld);
    bone.quaternion.premultiply(local);
    this.refresh();
    return true;
  }

  rotateAboutWorldAxis(name: string, axisWorld: THREE.Vector3, radians: number): boolean {
    const delta = new THREE.Quaternion().setFromAxisAngle(axisWorld.clone().normalize(), radians);
    return this.applyWorldRotation(name, delta);
  }

  /**
   * Rotates a limb about its own length axis so that its "rest up" reference
   * axis aims as close as possible at `desiredWorldDir`. Use this to control the
   * roll of a forearm (palm up/down) without disturbing where the joint points.
   *
   * When `maxParentTwistRad` is supplied and the required axial twist exceeds it
   * (e.g. ~180° on a vertical Middle Block, which causes linear-blend-skinning
   * "candy-wrapper" collapse at the elbow crease), the excess twist is smoothly
   * distributed onto the child bone (wrist/hand) about the exact same limb axis.
   */
  alignRoll(name: string, desiredWorldDir: THREE.Vector3, maxParentTwistRad?: number): boolean {
    const bone = this.bones.get(name);
    const childName = this.childName(name);
    if (!bone || !childName) return false;

    const axis = this.worldPosition(childName, new THREE.Vector3())
      .sub(this.worldPosition(name, new THREE.Vector3()))
      .normalize();
    const currentQuat = this.worldQuaternion(name, new THREE.Quaternion());
    const upLocal = this.restUpLocal.get(name);
    if (!upLocal) return false;

    const currentUp = upLocal.clone().applyQuaternion(currentQuat);
    const from = currentUp.clone().projectOnPlane(axis);
    const to = desiredWorldDir.clone().projectOnPlane(axis);
    if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return false;
    from.normalize();
    to.normalize();

    const angle = Math.atan2(
      axis.dot(this.scratchA.copy(from).cross(to)),
      THREE.MathUtils.clamp(from.dot(to), -1, 1)
    );
    if (Math.abs(angle) < 1e-5) return true;
    if (maxParentTwistRad !== undefined && Math.abs(angle) > maxParentTwistRad) {
      const parentAngle = Math.sign(angle) * maxParentTwistRad;
      const childAngle = angle - parentAngle;
      this.rotateAboutWorldAxis(name, axis, parentAngle);
      return this.rotateAboutWorldAxis(childName, axis, childAngle);
    }
    return this.rotateAboutWorldAxis(name, axis, angle);
  }

  /**
   * Sets a bone's world orientation exactly, from the direction it should point
   * and the direction its "up" axis should face.
   *
   * Prefer this over `alignRoll` for hands and forearms. `alignRoll` corrects
   * whatever twist the IK happened to leave behind, and the correction is a
   * shortest-path rotation — so when the inherited twist is close to antipodal to
   * the target the rotation angle approaches 180° about an undefined axis and the
   * limb spins. Measured: a forearm flipping 48° in a single frame mid-low-block
   * while its direction barely moved. Building the orientation from a basis
   * instead makes the twist a pure function of the pose.
   */
  setOrientation(name: string, aimWorld: THREE.Vector3, upWorld: THREE.Vector3): boolean {
    const bone = this.bones.get(name);
    const restAim = this.restAimLocal.get(name);
    const restUp = this.restUpLocal.get(name);
    if (!bone || !restAim || !restUp) return false;

    const localAim = restAim.clone().normalize();
    const localUp = restUp.clone().addScaledVector(localAim, -restUp.dot(localAim));
    if (localUp.lengthSq() < 1e-8) return false;
    localUp.normalize();
    const localThird = new THREE.Vector3().crossVectors(localUp, localAim).normalize();

    const world = aimWorld.clone();
    if (world.lengthSq() < 1e-12) return false;
    world.normalize();
    // An up direction parallel to the aim carries no information; fall back to the
    // bone's current up so the result stays continuous instead of jumping.
    let up = upWorld.clone().addScaledVector(world, -upWorld.dot(world));
    if (up.lengthSq() < 1e-8) {
      const currentUp = restUp.clone().applyQuaternion(this.worldQuaternion(name));
      up = currentUp.addScaledVector(world, -currentUp.dot(world));
    }
    if (up.lengthSq() < 1e-8) return false;
    up.normalize();
    const third = new THREE.Vector3().crossVectors(up, world).normalize();

    const restBasis = new THREE.Matrix4().makeBasis(localThird, localUp, localAim);
    const worldBasis = new THREE.Matrix4().makeBasis(third, up, world);
    const desiredWorldQuat = new THREE.Quaternion()
      .setFromRotationMatrix(worldBasis)
      .multiply(new THREE.Quaternion().setFromRotationMatrix(restBasis).invert());

    const parentWorldQuat = bone.parent
      ? this.objectWorldQuaternion(bone.parent, new THREE.Quaternion())
      : new THREE.Quaternion();
    bone.quaternion.copy(parentWorldQuat.invert().multiply(desiredWorldQuat));
    this.refresh();
    return true;
  }

  /**
   * Rotates a bone about a given world axis so its "up" axis points as close as
   * possible to `desiredWorldDir`.
   *
   * Unlike `alignRoll` the rotation axis is supplied rather than inferred from a
   * shortest-path between two directions, so the correction has no ambiguity when
   * the current and desired roll are far apart. Use it to set a leaf bone's facing
   * (a hand's palm, a foot's sole): rotating about the parent limb's axis changes
   * the facing without moving the bone's origin.
   */
  twistTo(name: string, axisWorld: THREE.Vector3, desiredWorldDir: THREE.Vector3): boolean {
    const upLocal = this.restUpLocal.get(name);
    if (!upLocal) return false;
    const axis = axisWorld.clone();
    if (axis.lengthSq() < 1e-12) return false;
    axis.normalize();
    const currentUp = upLocal
      .clone()
      .applyQuaternion(this.worldQuaternion(name))
      .projectOnPlane(axis);
    const desired = desiredWorldDir.clone().projectOnPlane(axis);
    if (currentUp.lengthSq() < 1e-8 || desired.lengthSq() < 1e-8) return false;
    currentUp.normalize();
    desired.normalize();
    const angle = Math.atan2(
      axis.dot(this.scratchA.copy(currentUp).cross(desired)),
      THREE.MathUtils.clamp(currentUp.dot(desired), -1, 1)
    );
    if (Math.abs(angle) < 1e-5) return true;
    return this.rotateAboutWorldAxis(name, axis, angle);
  }

  // ── translation expressed in world space ───────────────────────────────────

  /** Offsets a bone by `deltaWorld` (used to sink the pelvis for low stances). */
  translate(name: string, deltaWorld: THREE.Vector3): boolean {
    const bone = this.bones.get(name);
    if (!bone || !bone.parent) return false;
    const parentWorldQuat = this.objectWorldQuaternion(bone.parent, new THREE.Quaternion());
    const parentScale = bone.parent.getWorldScale(new THREE.Vector3());
    const local = deltaWorld.clone().applyQuaternion(parentWorldQuat.invert());
    local.set(local.x / (parentScale.x || 1), local.y / (parentScale.y || 1), local.z / (parentScale.z || 1));
    bone.position.add(local);
    this.refresh();
    return true;
  }

  // ── aiming and IK ──────────────────────────────────────────────────────────

  /**
   * Swings a bone (minimal rotation) so the joint it drives points at
   * `targetWorld`. Only the direction matters — the chain length is preserved.
   */
  aimChildAt(name: string, targetWorld: THREE.Vector3): boolean {
    const childName = this.childName(name);
    if (!childName) return false;

    const origin = this.worldPosition(name, new THREE.Vector3());
    const childPos = this.worldPosition(childName, this.scratchB.clone());
    const current = childPos.sub(origin).normalize();
    const desired = targetWorld.clone().sub(origin);
    if (desired.lengthSq() < 1e-10) return false;

    const delta = new THREE.Quaternion().setFromUnitVectors(current, desired.normalize());
    return this.applyWorldRotation(name, delta);
  }

  /**
   * Two-bone analytic IK (hip→knee→ankle, shoulder→elbow→wrist).
   *
   * `poleDir` says which way the middle joint should bulge (the direction the
   * knee or elbow points). Out-of-reach targets are clamped onto the reachable
   * sphere so the chain straightens toward them instead of snapping.
   */
  solveTwoBoneIK(
    rootName: string,
    midName: string,
    endName: string,
    endTargetWorld: THREE.Vector3,
    poleDirWorld: THREE.Vector3,
    options: TwoBoneIkOptions = {}
  ): boolean {
    this.refresh();
    const rootPos = this.worldPosition(rootName, new THREE.Vector3());
    const midPos = this.worldPosition(midName, new THREE.Vector3());
    const endPos = this.worldPosition(endName, new THREE.Vector3());

    const l1 = rootPos.distanceTo(midPos);
    const l2 = midPos.distanceTo(endPos);
    if (l1 < 1e-6 || l2 < 1e-6) return false;

    const maxReach = (l1 + l2) * (options.maxReachFactor ?? 0.999);
    const minReach = Math.abs(l1 - l2) + 1e-4;

    const dir = this.scratchA.copy(endTargetWorld).sub(rootPos);
    let distance = dir.length();
    if (distance < 1e-8) return false;
    dir.divideScalar(distance);
    distance = THREE.MathUtils.clamp(distance, minReach, maxReach);

    const target = rootPos.clone().addScaledVector(dir, distance);

    // Interior angle at the root of the root→mid segment.
    const cosAngle = THREE.MathUtils.clamp((l1 * l1 + distance * distance - l2 * l2) / (2 * l1 * distance), -1, 1);
    const angle = Math.acos(cosAngle);

    let axis = new THREE.Vector3().crossVectors(dir, poleDirWorld.clone().normalize());
    if (axis.lengthSq() < 1e-8) {
      axis = new THREE.Vector3().crossVectors(dir, UP);
      if (axis.lengthSq() < 1e-8) axis = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(1, 0, 0));
    }
    axis.normalize();

    const midTarget = rootPos.clone().addScaledVector(dir.clone().applyAxisAngle(axis, angle), l1);

    this.aimChildAt(rootName, midTarget);
    this.aimChildAt(midName, target);
    return true;
  }
}
