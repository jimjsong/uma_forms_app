import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PoseSolver } from './kinematics';
import { applyStudentPose } from './studentPose';
import { studentPoseInputForStep } from './stepPose';
import { loadSenseiRig } from './testing/rigFixture';
import {
  bodyPenetration,
  bodyVolume,
  CLEARANCE_EPSILON,
  LIMB_RADIUS,
  segmentBodyPenetration,
  segmentSegmentDistance,
} from './bodyVolume';
import { FORMS_CATALOG } from '../data/poomsaeData';

/**
 * Physical constraints for every pose the app can show.
 *
 * The pose code authors targets by intent ("the blocking fist ends here") and lets
 * IK place the bones. Nothing in that pipeline knows the body is a solid, so an
 * authored target can put a wrist inside the chest or drive an elbow through the
 * ribs — which is exactly what shipped once: the low block's reaction fist
 * chambered on the wrong side of the hip and the arm had to pass through the
 * abdomen to get there.
 *
 * The body is modelled as capsules through the trunk and head (see bodyVolume),
 * with each joint held clear by its own thickness. This test sweeps every step of
 * every form at fine resolution and fails on any joint that ends up inside.
 */

/**
 * Outstanding penetrations by step — now empty: every single step of every form
 * must hold every elbow, wrist, and fist completely clear of the trunk and head.
 */
const KNOWN_INSIDE_BODY: Record<string, number> = {};

/** Joints that must never be inside the body, with the thickness to hold clear. */
const CONSTRAINED_JOINTS: { bones: string[]; margin: number; label: string }[] = [
  { bones: ['LeftForeArm', 'RightForeArm'], margin: 0.03, label: 'elbow' },
  { bones: ['LeftHand', 'RightHand'], margin: 0.035, label: 'wrist' },
  { bones: ['LeftHandMiddle1', 'RightHandMiddle1'], margin: 0.04, label: 'fist' },
];

const angleAt = (solver: PoseSolver, a: string, b: string, c: string): number => {
  const pa = solver.worldPosition(a, new THREE.Vector3());
  const pb = solver.worldPosition(b, new THREE.Vector3());
  const pc = solver.worldPosition(c, new THREE.Vector3());
  const u = pa.sub(pb);
  const v = pc.sub(pb);
  if (u.lengthSq() < 1e-12 || v.lengthSq() < 1e-12) return 180;
  return (u.angleTo(v) * 180) / Math.PI;
};

describe('physical constraints', () => {
  const rig = loadSenseiRig();
  const solver = new PoseSolver(rig.root);

  it('keeps every hand, fist and elbow out of the trunk and head', () => {
    const measured = new Map<string, { worst: number; where: string }>();
    for (const form of FORMS_CATALOG) {
      form.steps.forEach((step, stepIndex) => {
        let worst = 0;
        let where = '';
        for (let sample = 0; sample <= 50; sample++) {
          const p = sample / 50;
          solver.resetToRest();
          rig.root.position.set(0, 0, 0);
          rig.root.rotation.set(0, 0, 0);
          rig.root.updateMatrixWorld(true);
          applyStudentPose(solver, studentPoseInputForStep(step, p));
          rig.root.updateMatrixWorld(true);
          const volume = bodyVolume(solver);
          for (const joint of CONSTRAINED_JOINTS) {
            for (const bone of joint.bones) {
              const depth = bodyPenetration(
                solver.worldPosition(bone, new THREE.Vector3()),
                volume,
                joint.margin
              );
              if (depth > worst) {
                worst = depth;
                where = `${bone} @p=${p.toFixed(2)}`;
              }
            }
          }
        }
        measured.set(`${form.id}:${stepIndex}`, { worst, where });
      });
    }

    const failures: string[] = [];
    for (const [key, { worst, where }] of measured) {
      const known = KNOWN_INSIDE_BODY[key];
      const limit = known !== undefined ? known + 0.002 : CLEARANCE_EPSILON;
      if (worst > limit) {
        failures.push(`${key} penetrates body by ${worst.toFixed(3)} m (${where})`);
      }
    }

    expect(Object.keys(KNOWN_INSIDE_BODY).length).toBe(0);
    expect(
      failures.length,
      `physical-constraint violations:\n  ${failures.join('\n  ')}`
    ).toBe(0);
  });

  it('keeps continuous forearm segments clear of the trunk, head, and opposite forearm', () => {
    const violations: string[] = [];
    for (const form of FORMS_CATALOG) {
      form.steps.forEach((step, stepIndex) => {
        let worstTrunk = 0;
        let worstTrunkWhere = '';
        let minArmGap = Infinity;
        let minArmWhere = '';

        for (let sample = 0; sample <= 50; sample++) {
          const p = sample / 50;
          solver.resetToRest();
          rig.root.position.set(0, 0, 0);
          rig.root.rotation.set(0, 0, 0);
          rig.root.updateMatrixWorld(true);
          applyStudentPose(solver, studentPoseInputForStep(step, p));
          rig.root.updateMatrixWorld(true);

          const volume = bodyVolume(solver);
          const lElbow = solver.worldPosition('LeftForeArm', new THREE.Vector3());
          const lWrist = solver.worldPosition('LeftHand', new THREE.Vector3());
          const rElbow = solver.worldPosition('RightForeArm', new THREE.Vector3());
          const rWrist = solver.worldPosition('RightHand', new THREE.Vector3());

          const lPen = segmentBodyPenetration(lElbow, lWrist, volume, 0.025);
          if (lPen > worstTrunk) {
            worstTrunk = lPen;
            worstTrunkWhere = `LeftForeArm->Hand @p=${p.toFixed(2)}`;
          }
          const rPen = segmentBodyPenetration(rElbow, rWrist, volume, 0.025);
          if (rPen > worstTrunk) {
            worstTrunk = rPen;
            worstTrunkWhere = `RightForeArm->Hand @p=${p.toFixed(2)}`;
          }

          const armGap = segmentSegmentDistance(lElbow, lWrist, rElbow, rWrist);
          if (armGap < minArmGap) {
            minArmGap = armGap;
            minArmWhere = `@p=${p.toFixed(2)}`;
          }
        }

        if (worstTrunk > 0.015) {
          violations.push(
            `${form.id}:${stepIndex} forearm segment clips trunk by ${worstTrunk.toFixed(3)} m (${worstTrunkWhere})`
          );
        }
        if (minArmGap < 0.04) {
          violations.push(
            `${form.id}:${stepIndex} forearms overlap (gap=${minArmGap.toFixed(3)} m ${minArmWhere})`
          );
        }
      });
    }
    expect(violations, `segment collision violations:\n  ${violations.join('\n  ')}`).toEqual([]);
  });

  it('never hyperextends an elbow or a knee', () => {
    const violations: string[] = [];
    for (const form of FORMS_CATALOG) {
      form.steps.forEach((step, stepIndex) => {
        for (let sample = 0; sample <= 50; sample++) {
          const p = sample / 50;
          solver.resetToRest();
          rig.root.position.set(0, 0, 0);
          rig.root.rotation.set(0, 0, 0);
          rig.root.updateMatrixWorld(true);
          applyStudentPose(solver, studentPoseInputForStep(step, p));
          rig.root.updateMatrixWorld(true);
          const elbows = [
            ['LeftArm', 'LeftForeArm', 'LeftHand'],
            ['RightArm', 'RightForeArm', 'RightHand'],
          ];
          const knees = [
            ['LeftUpLeg', 'LeftLeg', 'LeftFoot'],
            ['RightUpLeg', 'RightLeg', 'RightFoot'],
          ];
          for (const [a, b, c] of [...elbows, ...knees]) {
            const angle = angleAt(solver, a, b, c);
            // 180° is a dead-straight limb; more than that is a backward joint.
            if (angle > 179.5) {
              violations.push(
                `${form.id} step ${stepIndex} p=${p.toFixed(2)} ${b} extended backwards (${angle.toFixed(1)}°)`
              );
            }
          }
        }
      });
    }
    expect(violations.length, `hyperextended joints:\n  ${violations.slice(0, 8).join('\n  ')}`).toBe(0);
  });

  it('keeps every foot on or above the floor', () => {
    const violations: string[] = [];
    for (const form of FORMS_CATALOG) {
      form.steps.forEach((step, stepIndex) => {
        for (let sample = 0; sample <= 50; sample++) {
          const p = sample / 50;
          solver.resetToRest();
          rig.root.position.set(0, 0, 0);
          rig.root.rotation.set(0, 0, 0);
          rig.root.updateMatrixWorld(true);
          applyStudentPose(solver, studentPoseInputForStep(step, p));
          rig.root.updateMatrixWorld(true);
          for (const bone of ['LeftToe_End', 'RightToe_End', 'LeftFoot', 'RightFoot']) {
            const y = solver.worldPosition(bone, new THREE.Vector3()).y;
            // The ankle joint sits 0.097 m up and the toe joint can touch the mat.
            const floor = bone.includes('Toe') ? -0.01 : 0.02;
            if (y < floor) {
              violations.push(
                `${form.id} step ${stepIndex} p=${p.toFixed(2)} ${bone} below the floor at y=${y.toFixed(3)}`
              );
            }
          }
        }
      });
    }
    expect(violations.length, `feet below the floor:\n  ${violations.slice(0, 8).join('\n  ')}`).toBe(0);
  });

  it('keeps every knee bending anatomically forward (never backward behind the hip-ankle line)', () => {
    const violations: string[] = [];
    for (const form of FORMS_CATALOG) {
      form.steps.forEach((step, stepIndex) => {
        for (let sample = 0; sample <= 50; sample++) {
          const p = sample / 50;
          solver.resetToRest();
          rig.root.position.set(0, 0, 0);
          rig.root.rotation.set(0, 0, 0);
          rig.root.updateMatrixWorld(true);
          applyStudentPose(solver, studentPoseInputForStep(step, p));
          rig.root.updateMatrixWorld(true);

          // Anatomical pelvis forward vector (equals +Z for square stances, rotates
          // sideways with Hips for Back Stance and Horseback Riding Stance).
          const pelvisLateral = solver
            .worldPosition('RightUpLeg', new THREE.Vector3())
            .sub(solver.worldPosition('LeftUpLeg', new THREE.Vector3()));
          pelvisLateral.y = 0;
          const bodyFwd =
            pelvisLateral.lengthSq() > 1e-6
              ? new THREE.Vector3(0, 1, 0).cross(pelvisLateral.normalize()).normalize()
              : new THREE.Vector3(0, 0, 1);
          for (const side of ['Left', 'Right'] as const) {
            const hip = solver.worldPosition(`${side}UpLeg`, new THREE.Vector3());
            const knee = solver.worldPosition(`${side}Leg`, new THREE.Vector3());
            const ankle = solver.worldPosition(`${side}Foot`, new THREE.Vector3());
            const axis = ankle.clone().sub(hip);
            const lenSq = axis.lengthSq();
            const t = lenSq > 1e-10 ? knee.clone().sub(hip).dot(axis) / lenSq : 0.5;
            const onAxis = hip.clone().addScaledVector(axis, t);
            const bulge = knee.clone().sub(onAxis);
            if (ankle.y < 0.25) {
              // Planted leg: anatomical knee hinges forward (+Z), never backward (-Z).
              const forwardBulge = bulge.dot(bodyFwd);
              if (forwardBulge < -0.005) {
                violations.push(
                  `${form.id} step ${stepIndex} p=${p.toFixed(2)} ${side}Leg bends backward (forwardBulge=${forwardBulge.toFixed(3)} m)`
                );
              }
            } else if (ankle.y > hip.y) {
              // High kick leg above hip: anatomical knee hinges upward (+Y), never hyperextending downward.
              if (bulge.y < -0.005) {
                violations.push(
                  `${form.id} step ${stepIndex} p=${p.toFixed(2)} ${side}Leg bends inverted mid-kick (upBulge=${bulge.y.toFixed(3)} m)`
                );
              }
            }
          }
        }
      });
    }
    expect(violations, `backward-bending knees:\n  ${violations.slice(0, 10).join('\n  ')}`).toEqual([]);
  });

  it('keeps the limb clearance margin consistent with the modelled limb radius', () => {
    expect(LIMB_RADIUS).toBeGreaterThan(0.03);
  });
});
