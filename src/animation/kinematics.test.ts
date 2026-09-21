import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PoseSolver } from './kinematics';
import { loadSenseiRig } from './testing/rigFixture';

const FWD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

function makeSolver() {
  const rig = loadSenseiRig();
  return { rig, solver: new PoseSolver(rig.root) };
}

describe('PoseSolver: rig-independent world-space posing', () => {
  it('finds the skeleton and measures the bind pose', () => {
    const { solver } = makeSolver();
    expect(solver.has('Hips')).toBe(true);
    expect(solver.has('RightFoot')).toBe(true);
    expect(solver.has('LeftHand')).toBe(true);

    // Bind pose: standing on the floor, ankle just above it.
    expect(solver.worldPosition('RightFoot').y).toBeCloseTo(0.097, 2);
    expect(solver.worldPosition('LeftFoot').y).toBeCloseTo(0.097, 2);
    expect(solver.length('RightUpLeg', 'RightLeg')).toBeCloseTo(0.377, 2);
    expect(solver.length('RightLeg', 'RightFoot')).toBeCloseTo(0.326, 2);
  });

  it('puts a joint exactly where it is aimed', () => {
    const { solver } = makeSolver();
    solver.resetToRest();

    const target = new THREE.Vector3(-0.05, 0.9, 0.55);
    solver.solveTwoBoneIK('RightUpLeg', 'RightLeg', 'RightFoot', target, FWD);

    expect(solver.worldPosition('RightFoot').distanceTo(target)).toBeLessThan(0.002);
  });

  it('clamps unreachable targets instead of tearing the chain apart', () => {
    const { solver } = makeSolver();
    solver.resetToRest();

    const hip = solver.worldPosition('RightUpLeg').clone();
    const far = new THREE.Vector3(-0.05, 3.0, 3.0);
    solver.solveTwoBoneIK('RightUpLeg', 'RightLeg', 'RightFoot', far, FWD);

    const ankle = solver.worldPosition('RightFoot');
    const reach = solver.length('RightUpLeg', 'RightLeg') + solver.length('RightLeg', 'RightFoot');
    expect(ankle.distanceTo(hip)).toBeLessThanOrEqual(reach + 1e-3);
    // Still aimed at the target, just not all the way there.
    const direction = ankle.clone().sub(hip).normalize();
    expect(direction.dot(far.clone().sub(hip).normalize())).toBeGreaterThan(0.999);
  });

  it('bends the knee toward the pole direction, not away from it', () => {
    const { solver } = makeSolver();
    solver.resetToRest();

    const hip = solver.worldPosition('RightUpLeg').clone();
    solver.solveTwoBoneIK('RightUpLeg', 'RightLeg', 'RightFoot', new THREE.Vector3(-0.09, 0.6, 0.2), FWD);
    const kneeForward = solver.worldPosition('RightLeg').clone().sub(hip);
    expect(kneeForward.z).toBeGreaterThan(0); // knee bulges forward

    solver.resetToRest();
    solver.solveTwoBoneIK('RightUpLeg', 'RightLeg', 'RightFoot', new THREE.Vector3(-0.09, 0.6, -0.2), FWD);
    const kneeBack = solver.worldPosition('RightLeg').clone().sub(hip);
    expect(kneeBack.z).toBeGreaterThan(0); // pole still governs the knee, not the target
  });

  it('aims a bone at a world target and is not fooled by the rig bone axes', () => {
    const { solver } = makeSolver();
    solver.resetToRest();
    solver.aimChildAt('RightArm', new THREE.Vector3(-0.2, 1.35, 0.6));
    const elbowDirection = solver
      .worldPosition('RightForeArm')
      .clone()
      .sub(solver.worldPosition('RightArm'))
      .normalize();
    expect(elbowDirection.z).toBeGreaterThan(0.9); // forearm segment points forward
  });

  it('rotates bones about a world axis regardless of the local frame', () => {
    const { solver } = makeSolver();
    solver.resetToRest();
    const before = solver.worldPosition('RightHand').clone();
    // Yaw the torso: the right shoulder must travel forward (+Z), left backward.
    solver.rotateAboutWorldAxis('Hips', UP, THREE.MathUtils.degToRad(30));
    const after = solver.worldPosition('RightHand');
    expect(after.z).toBeGreaterThan(before.z);
    expect(solver.worldPosition('LeftHand').z).toBeLessThan(before.z);
  });

  it('lowers the pelvis in world units', () => {
    const { solver } = makeSolver();
    solver.resetToRest();
    const before = solver.worldPosition('Hips').y;
    solver.translate('Hips', new THREE.Vector3(0, -0.13, 0));
    expect(solver.worldPosition('Hips').y).toBeCloseTo(before - 0.13, 3);
  });

  it('aligns forearm roll so palms can face up or down', () => {
    const { solver } = makeSolver();
    solver.resetToRest();

    // Capture the rest "up" reference axis in the forearm's own local frame.
    const restQuat = solver.worldQuaternion('RightForeArm').clone();
    const upLocal = UP.clone().applyQuaternion(restQuat.invert());

    solver.solveTwoBoneIK(
      'RightArm',
      'RightForeArm',
      'RightHand',
      new THREE.Vector3(-0.05, 1.25, 0.4),
      DOWN,
      { maxReachFactor: 0.98 }
    );
    const before = upLocal.clone().applyQuaternion(solver.worldQuaternion('RightForeArm'));
    expect(before.y).toBeLessThan(0.9);

    const wristBefore = solver.worldPosition('RightHand').clone();
    solver.alignRoll('RightForeArm', UP);
    const after = upLocal.clone().applyQuaternion(solver.worldQuaternion('RightForeArm'));

    expect(after.y).toBeGreaterThan(0.9);
    // Rolling the forearm must not move the wrist.
    expect(solver.worldPosition('RightHand').distanceTo(wristBefore)).toBeLessThan(1e-4);
  });
});
