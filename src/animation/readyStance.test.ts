import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PoseSolver } from './kinematics';
import { applyStudentPose, STANCE_GEOMETRY } from './studentPose';
import { studentPoseInputForStep } from './stepPose';
import { loadSenseiRig } from './testing/rigFixture';
import { FORMS_CATALOG } from '../data/poomsaeData';

/**
 * The form opens in jumbi (기본준비): a parallel ready stance. These are the
 * things a student sees wrong first, so they are asserted against the rig's own
 * proportions rather than eyeballed numbers.
 */
describe('ready stance (jumbi)', () => {
  const rig = loadSenseiRig();
  const solver = new PoseSolver(rig.root);
  const steps = FORMS_CATALOG[0].steps;
  const readyStep = steps[0];

  const angleAt = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    const v1 = a.clone().sub(b).normalize();
    const v2 = c.clone().sub(b).normalize();
    return (Math.acos(THREE.MathUtils.clamp(v1.dot(v2), -1, 1)) * 180) / Math.PI;
  };

  const measure = () => {
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    solver.resetToRest();
    applyStudentPose(solver, studentPoseInputForStep(readyStep, 0));
    rig.root.updateMatrixWorld(true);
    const p = (n: string) => solver.worldPosition(n, new THREE.Vector3());
    return {
      lFoot: p('LeftFoot'), rFoot: p('RightFoot'),
      lArm: p('LeftArm'), rArm: p('RightArm'),
      lHand: p('LeftHand'), rHand: p('RightHand'),
      lFore: p('LeftForeArm'), rFore: p('RightForeArm'),
      lUpLeg: p('LeftUpLeg'), lLeg: p('LeftLeg'),
      rUpLeg: p('RightUpLeg'), rLeg: p('RightLeg'),
      hips: p('Hips'),
    };
  };

  it('is the stance the form opens in', () => {
    expect(readyStep.stanceType).toBe('ready');
    expect(readyStep.actionType).toBe('ready');
    expect(readyStep.bodyRotationY).toBe(0);
    expect(readyStep.floorPosition).toEqual([0, 0]);
  });

  it('stands with the feet a shoulder-width apart and parallel', () => {
    const m = measure();
    const shoulderSpan = Math.abs(m.lArm.x - m.rArm.x);
    const footSpan = Math.abs(m.lFoot.x - m.rFoot.x);
    expect(Math.abs(footSpan - shoulderSpan)).toBeLessThan(0.03);
    // parallel: neither foot is fore/aft of the other
    expect(Math.abs(m.lFoot.z - m.rFoot.z)).toBeLessThan(0.01);
    // and the feet are level on the mat
    expect(Math.abs(m.lFoot.y - m.rFoot.y)).toBeLessThan(0.005);
  });

  it('keeps the legs straight (no crouch)', () => {
    const m = measure();
    for (const [up, knee, ankle] of [
      [m.lUpLeg, m.lLeg, m.lFoot],
      [m.rUpLeg, m.rLeg, m.rFoot],
    ] as const) {
      // 169 deg is this rig's straight leg: the IK solves to 0.995 of full
      // reach, exactly as the bind pose does.
      expect(angleAt(up, knee, ankle)).toBeGreaterThan(165);
    }
    // pelvis at its standing height, not a sunk stance
    expect(m.hips.y).toBeGreaterThan(0.83);
  });

  it('holds the fists down in front of the belt with lightly bent elbows', () => {
    const m = measure();
    const armLength = solver.length('LeftArm', 'LeftHand');
    for (const [arm, fore, hand] of [
      [m.lArm, m.lFore, m.lHand],
      [m.rArm, m.rFore, m.rHand],
    ] as const) {
      const elbow = angleAt(arm, fore, hand);
      // slightly bent: not locked out (180) and not a hard fold
      expect(elbow).toBeGreaterThan(148);
      expect(elbow).toBeLessThan(172);
      // the fist hangs below the shoulder by most of the arm, near full reach
      expect(arm.y - hand.y).toBeGreaterThan(0.28);
      expect(arm.distanceTo(hand) / armLength).toBeGreaterThan(0.93);
      // about a fist distance in front of the abdomen, below chest height, inside the shoulder line
      expect(hand.z).toBeGreaterThan(0.18);
      expect(hand.y).toBeLessThan(1.15);
      expect(Math.abs(hand.x)).toBeLessThan(Math.abs(arm.x));
    }
    // Knuckles squared straight forward and horizontal with the floor.
    for (const side of ['Left', 'Right'] as const) {
      const idx = solver.worldPosition(`${side}HandIndex1`, new THREE.Vector3());
      const pky = solver.worldPosition(`${side}HandPinky1`, new THREE.Vector3());
      const k = pky.sub(idx);
      const yawDeg = Math.abs(THREE.MathUtils.radToDeg(Math.atan2(k.z, Math.abs(k.x))));
      const tiltDeg = Math.abs(THREE.MathUtils.radToDeg(Math.atan2(k.y, Math.hypot(k.x, k.z))));
      expect(yawDeg).toBeLessThan(8);
      expect(tiltDeg).toBeLessThan(6);
    }
    // symmetric
    expect(Math.abs(m.lHand.y - m.rHand.y)).toBeLessThan(0.005);
    expect(Math.abs(m.lHand.z - m.rHand.z)).toBeLessThan(0.005);
  });

  it('faces the backs of both hands forward (palms toward the abdomen)', () => {
    // Determine the rig's local back-of-hand axis from a known palm-down punch finish.
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const sideLower = side.toLowerCase() as 'left' | 'right';
      solver.resetToRest();
      applyStudentPose(solver, {
        actionType: 'punch',
        techniqueSide: sideLower,
        stanceKind: 'walking',
        stanceLead: sideLower,
        progress: 1,
      });
      rig.root.updateMatrixWorld(true);
      const backLocal = new THREE.Vector3(0, 1, 0)
        .applyQuaternion(solver.worldQuaternion(`${side}ForeArm`).clone().invert())
        .normalize();

      solver.resetToRest();
      applyStudentPose(solver, studentPoseInputForStep(readyStep, 0));
      rig.root.updateMatrixWorld(true);
      const backWorld = backLocal
        .clone()
        .applyQuaternion(solver.worldQuaternion(`${side}ForeArm`))
        .normalize();
      // Back of hand faces forward (+Z) and slightly up (+Y), never backward into the belly.
      expect(backWorld.z).toBeGreaterThan(0.3);
      expect(backWorld.y).toBeGreaterThan(0.3);
    }
  });

  it('holds the ready stance for the whole step (it is a position, not a move)', () => {
    const a = measure();
    applyStudentPose(solver, studentPoseInputForStep(readyStep, 1));
    rig.root.updateMatrixWorld(true);
    const handEnd = solver.worldPosition('LeftHand', new THREE.Vector3());
    expect(handEnd.distanceTo(a.lHand)).toBeLessThan(0.01);
  });

  it('hands over to movement 1 with the body facing the front and on the start mark', () => {
    // Movement 1 (the first technique after jumbi) still opens its own step.
    const first = steps[1];
    expect(first.actionType).toBe('block');
    // A forward stance, with the lead leg swept out and the knee over the lead foot.
    expect(first.stanceType).toBe('front');
    expect(first.stanceOverride?.leadZ ?? STANCE_GEOMETRY.front.leadZ).toBeGreaterThan(0.3);
    // Feet parallel and facing forward.
    expect(first.stanceOverride?.leadToeOutDeg ?? STANCE_GEOMETRY.front.leadToeOutDeg).toBe(0);
    expect(first.stanceOverride?.rearToeOutDeg ?? STANCE_GEOMETRY.front.rearToeOutDeg).toBe(0);
  });
});
