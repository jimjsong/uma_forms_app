/**
 * Naturalness sweep: every step of every form, sampled right through from start
 * to finish, checked for the artefacts that read as "the rig is broken" rather
 * than "the technique is wrong" — feet through the mat, feet standing on their
 * edge, knees bending backwards or locking, hands passing through the head, and
 * joints teleporting between frames.
 *
 * These are deliberately loose thresholds: they do not encode technique, they
 * only catch breakage. Technique itself is pinned in `studentPose.test.ts`
 * against the Kukkiwon reference.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PoseSolver } from './kinematics';
import { applyStudentPose } from './studentPose';
import { studentPoseInputForStep } from './stepPose';
import { loadSenseiRig } from './testing/rigFixture';
import { FORMS_CATALOG } from '../data/poomsaeData';

const UP = new THREE.Vector3(0, 1, 0);
const SIDES = ['Left', 'Right'] as const;
const SAMPLE = 0.02;
/** An ankle this low is standing on the mat, so the sole has to be flat. */
const PLANTED_ANKLE_Y = 0.12;

describe('naturalness sweep', () => {
  it('keeps every step free of broken joints', () => {
    const rig = loadSenseiRig();
    const solver = new PoseSolver(rig.root);

    // Sole normal in the bind pose, when the foot is provably flat on the mat.
    const soleLocal = new Map<string, THREE.Vector3>();
    for (const side of SIDES) {
      soleLocal.set(
        side,
        UP.clone()
          .applyQuaternion(solver.worldQuaternion(`${side}Foot`).clone().invert())
          .normalize()
      );
    }

    const problems: string[] = [];

    for (const form of FORMS_CATALOG) {
      for (const step of form.steps) {
        const where = `${form.name} (${form.koreanName}) step ${step.stepNumber} (${step.englishTitle})`;
        const worst = {
          tilt: { Left: 0, Right: 0 } as Record<string, number>,
          kneeMax: { Left: 0, Right: 0 } as Record<string, number>,
          kneeMin: { Left: 999, Right: 999 } as Record<string, number>,
          headGap: { Left: 9, Right: 9 } as Record<string, number>,
          toeLow: 9,
          jump: 0,
          jumpJoint: '',
        };
        let previous: Record<string, THREE.Vector3> | null = null;
        let previousQuat: Record<string, THREE.Quaternion> | null = null;
        const spin = { LeftHand: 0, RightHand: 0, LeftFoot: 0, RightFoot: 0 } as Record<string, number>;

        for (let p = 0; p <= 1 + 1e-9; p += SAMPLE) {
          applyStudentPose(solver, studentPoseInputForStep(step, p));
          const joints = {
            LeftHand: solver.worldPosition('LeftHand', new THREE.Vector3()),
            RightHand: solver.worldPosition('RightHand', new THREE.Vector3()),
            LeftFoot: solver.worldPosition('LeftFoot', new THREE.Vector3()),
            RightFoot: solver.worldPosition('RightFoot', new THREE.Vector3()),
            LeftLeg: solver.worldPosition('LeftLeg', new THREE.Vector3()),
            RightLeg: solver.worldPosition('RightLeg', new THREE.Vector3()),
            Head: solver.worldPosition('Head', new THREE.Vector3()),
          };

          for (const side of SIDES) {
            const ankle = joints[`${side}Foot` as keyof typeof joints];
            const knee = joints[`${side}Leg` as keyof typeof joints];
            const hip = solver.worldPosition(`${side}UpLeg`, new THREE.Vector3());
            const toe = solver.worldPosition(`${side}ToeBase`, new THREE.Vector3());
            const hand = joints[`${side}Hand` as keyof typeof joints];

            worst.toeLow = Math.min(worst.toeLow, toe.y);
            worst.headGap[side] = Math.min(worst.headGap[side], hand.distanceTo(joints.Head));

            if (ankle.y < PLANTED_ANKLE_Y) {
              const sole = soleLocal
                .get(side)!
                .clone()
                .applyQuaternion(solver.worldQuaternion(`${side}Foot`))
                .normalize();
              worst.tilt[side] = Math.max(
                worst.tilt[side],
                THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.abs(sole.dot(UP)))))
              );
            }

            // Interior angle at the knee: a leg cannot straighten past 180° and a
            // knee that folds to nothing is a rig error, not a pose choice.
            const interior = THREE.MathUtils.radToDeg(
              Math.acos(
                THREE.MathUtils.clamp(
                  knee
                    .clone()
                    .sub(hip)
                    .normalize()
                    .dot(knee.clone().sub(ankle).normalize()),
                  -1,
                  1
                )
              )
            );
            worst.kneeMax[side] = Math.max(worst.kneeMax[side], interior);
            worst.kneeMin[side] = Math.min(worst.kneeMin[side], interior);
          }

          // Orientation continuity: a hand or foot that flips between frames reads
          // as the fist inverting and snapping back, which is a rotation artefact
          // that no position check can see.
          const quats: Record<string, THREE.Quaternion> = {
            LeftHand: solver.worldQuaternion('LeftHand').clone(),
            RightHand: solver.worldQuaternion('RightHand').clone(),
            LeftFoot: solver.worldQuaternion('LeftFoot').clone(),
            RightFoot: solver.worldQuaternion('RightFoot').clone(),
          };
          if (previousQuat) {
            for (const [name, q] of Object.entries(quats)) {
              const dot = Math.min(1, Math.abs(q.dot(previousQuat[name])));
              spin[name] = Math.max(spin[name], THREE.MathUtils.radToDeg(2 * Math.acos(dot)));
            }
          }
          previousQuat = quats;

          if (previous) {
            for (const [name, v] of Object.entries(joints)) {
              const d = v.distanceTo(previous[name]);
              if (d > worst.jump) {
                worst.jump = d;
                worst.jumpJoint = `${name} @ ${(p * 100).toFixed(0)}%`;
              }
            }
          }
          previous = joints;
        }

        // A kick genuinely moves faster than a block; everything else is a slow,
        // deliberate movement and should never teleport.
        const jumpLimit = step.actionType === 'kick' ? 0.16 : 0.12;
        // The fastest legitimate motion in the form is the inner block's sweep,
        // measured at 32°/frame sustained over half a dozen frames. The flips this
        // check exists to catch measured 48-180° in a *single* frame, so 40 is a
        // boundary between the two rather than a tuned value.
        const spinLimit = step.actionType === 'kick' ? 45 : 40;
        for (const [name, deg] of Object.entries(spin)) {
          if (deg > spinLimit) {
            problems.push(`${where}: ${name} rotates ${deg.toFixed(0)}° in one frame — a snap, not a movement`);
          }
        }
        if (worst.jump > jumpLimit) {
          problems.push(`${where}: ${worst.jumpJoint} jumps ${worst.jump.toFixed(3)} m in one frame`);
        }
        if (worst.toeLow < 0.004) {
          problems.push(`${where}: a toe sinks to ${worst.toeLow.toFixed(3)} m — through the mat`);
        }
        for (const side of SIDES) {
          if (worst.tilt[side] > 25) {
            problems.push(
              `${where}: ${side.toLowerCase()} planted foot tilts ${worst.tilt[side].toFixed(0)}° off the mat`
            );
          }
          if (worst.kneeMax[side] > 176) {
            problems.push(`${where}: ${side.toLowerCase()} knee locks straight to ${worst.kneeMax[side].toFixed(0)}°`);
          }
          if (worst.kneeMin[side] < 22) {
            problems.push(`${where}: ${side.toLowerCase()} knee folds to ${worst.kneeMin[side].toFixed(0)}°`);
          }
          if (worst.headGap[side] < 0.11) {
            problems.push(
              `${where}: ${side.toLowerCase()} hand passes within ${worst.headGap[side].toFixed(3)} m of the head`
            );
          }
        }
      }
    }

    expect(problems, problems.join('\n')).toEqual([]);
  });
});
