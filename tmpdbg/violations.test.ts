import { describe, it } from 'vitest';
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';
import { PoseSolver } from '../src/animation/kinematics';
import { applyStudentPose } from '../src/animation/studentPose';
import { studentPoseInputForStep } from '../src/animation/stepPose';
import { loadSenseiRig } from '../src/animation/testing/rigFixture';
import { bodyPenetration, bodyVolume } from '../src/animation/bodyVolume';
import { FORMS_CATALOG } from '../src/data/poomsaeData';

describe('violation summary', () => {
  it('reports the worst penetration per step', () => {
    const rig = loadSenseiRig();
    const solver = new PoseSolver(rig.root);
    const joints = [
      ['LeftForeArm', 0.03], ['RightForeArm', 0.03],
      ['LeftHand', 0.035], ['RightHand', 0.035],
      ['LeftHandMiddle1', 0.04], ['RightHandMiddle1', 0.04],
    ] as [string, number][];
    const lines: string[] = [];
    for (const form of FORMS_CATALOG) {
      form.steps.forEach((step, i) => {
        let worst = 0; let where = ''; let count = 0;
        for (let sample = 0; sample <= 50; sample++) {
          const p = sample / 50;
          solver.resetToRest();
          rig.root.position.set(0, 0, 0);
          rig.root.rotation.set(0, 0, 0);
          rig.root.updateMatrixWorld(true);
          applyStudentPose(solver, studentPoseInputForStep(step, p));
          rig.root.updateMatrixWorld(true);
          const volume = bodyVolume(solver);
          for (const [bone, margin] of joints) {
            const depth = bodyPenetration(solver.worldPosition(bone, new THREE.Vector3()), volume, margin);
            if (depth > 0.005) count++;
            if (depth > worst) { worst = depth; where = `${bone} @p=${p.toFixed(2)}`; }
          }
        }
        lines.push(
          `${String(i).padStart(2)}  ${step.englishTitle.padEnd(38)} ${step.stanceEnglish.padEnd(24)} ` +
          `worst ${worst.toFixed(3)} m  ${count ? `${String(count).padStart(3)} samples  ${where}` : 'CLEAN'}`
        );
      });
    }
    writeFileSync('.viz/violations.txt', lines.join('\n') + '\n');
  });
});
