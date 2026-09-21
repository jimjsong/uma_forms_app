import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PoseSolver } from './kinematics';
import { applyStudentPose } from './studentPose';
import { studentPoseInputForStep } from './stepPose';
import { loadSenseiRig } from './testing/rigFixture';
import { bodyPenetration, bodyVolume, CLEARANCE_EPSILON, LIMB_RADIUS } from './bodyVolume';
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
 * Steps whose arms are clear of the body today. The ratchet: these must stay
 * clear, so any new pose work that drives a hand into the torso fails here.
 */
const CLEAN_JOINT_STEPS = [
  'taegeuk-1:0', // jumbi
  'taegeuk-1:1', // left forward stance, low block
  'taegeuk-1:3',
  'taegeuk-1:5',
  'taegeuk-1:11',
  'taegeuk-1:17',
];

/**
 * Outstanding penetrations, by step, as measured when the constraint model landed.
 * These are authored targets that sit closer to the trunk than the body surface:
 * three families so far — the pulled-back reaction fist of a punch (0.05 m), the
 * inner block's finish in front of the opposite shoulder (0.11 m), and the high
 * block's chamber (0.05 m). Each one is fixed by moving the target, which is why
 * the values are recorded here rather than tolerated silently: the map may only
 * shrink, and once it is empty every step of the form is physically possible.
 */
const KNOWN_INSIDE_BODY: Record<string, number> = {
  'taegeuk-1:2': 0.053,
  'taegeuk-1:4': 0.058,
  'taegeuk-1:6': 0.053,
  'taegeuk-1:7': 0.11,
  'taegeuk-1:8': 0.058,
  'taegeuk-1:9': 0.109,
  'taegeuk-1:10': 0.053,
  'taegeuk-1:12': 0.058,
  'taegeuk-1:13': 0.048,
  'taegeuk-1:14': 0.052,
  'taegeuk-1:15': 0.047,
  'taegeuk-1:16': 0.057,
  'taegeuk-1:18': 0.053,
};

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
      const clean = CLEAN_JOINT_STEPS.includes(key);
      const known = KNOWN_INSIDE_BODY[key];
      if (!clean && known === undefined) {
        failures.push(`${key} is neither listed clean nor as a known leftover`);
        continue;
      }
      if (clean && known !== undefined) {
        failures.push(`${key} is listed both clean and as a known leftover`);
        continue;
      }
      if (clean) {
        // A ratchet: these steps hold the arms clear today and must keep doing so.
        if (worst > CLEARANCE_EPSILON) {
          failures.push(`${key} was clean, now ${worst.toFixed(3)} m inside the body (${where})`);
        }
      } else if (worst > known + 0.002) {
        failures.push(`${key} regressed: ${worst.toFixed(3)} m inside the body (${where}), was ${known.toFixed(3)}`);
      }
    }

    expect(
      failures.length,
      `physical-constraint ratchet:\n  ${failures.join('\n  ')}\n` +
        `Known leftovers still to fix:\n  ${Object.entries(KNOWN_INSIDE_BODY)
          .map(([k, v]) => `${k} ${v.toFixed(3)} m`)
          .join('\n  ')}`
    ).toBe(0);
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

  it('keeps the limb clearance margin consistent with the modelled limb radius', () => {
    expect(LIMB_RADIUS).toBeGreaterThan(0.03);
  });
});
