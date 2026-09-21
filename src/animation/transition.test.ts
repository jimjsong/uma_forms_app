import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PoseSolver } from './kinematics';
import { applyStudentPose, armTargetsAt } from './studentPose';
import { studentPoseInputForStep } from './stepPose';
import { loadSenseiRig } from './testing/rigFixture';
import { FORMS_CATALOG } from '../data/poomsaeData';

describe('step-boundary transitions', () => {
  const rig = loadSenseiRig();
  const solver = new PoseSolver(rig.root);
  const ENTRY_WINDOW = 0.55;
  const SAMPLES = 20;
  const joints = ['LeftHand','RightHand','LeftFoot','RightFoot','Head','Hips'];
  const stanceDrop: Record<string, number> = { walking: 0.05, front: 0.13, parallel: 0 };
  const stanceYaw: Record<string, number> = { walking: 8, front: 0, parallel: 0 };

  it('per-sample motion stays bounded during entry transitions', () => {
    const steps = FORMS_CATALOG[0].steps;
    let worst = 0;
    let worstLabel = '';

    for (let i = 1; i < steps.length; i++) {
      const prevStep = steps[i - 1];
      const curStep = steps[i];

      // Snapshot previous finish.
      rig.root.position.set(prevStep.floorPosition[0] * 0.75, 0, prevStep.floorPosition[1] * 0.75);
      rig.root.rotation.y = THREE.MathUtils.degToRad(prevStep.bodyRotationY);
      rig.root.updateMatrixWorld(true);
      const prevInput = studentPoseInputForStep(prevStep, 1);
      applyStudentPose(solver, prevInput);
      const prevAnkleWorld = {
        left: solver.worldPosition('LeftFoot', new THREE.Vector3()),
        right: solver.worldPosition('RightFoot', new THREE.Vector3()),
      };
      const prevArms = armTargetsAt(prevInput, 1);
      const prevStance = prevInput.stanceKind;

      let prevPositions: Record<string, THREE.Vector3> = {};
      for (let si = 0; si <= SAMPLES; si++) {
        const p = (si / SAMPLES) * ENTRY_WINDOW;
        const u = Math.min(1, p / ENTRY_WINDOW);
        const su = u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);

        rig.root.position.lerpVectors(
          new THREE.Vector3(prevStep.floorPosition[0] * 0.75, 0, prevStep.floorPosition[1] * 0.75),
          new THREE.Vector3(curStep.floorPosition[0] * 0.75, 0, curStep.floorPosition[1] * 0.75),
          su
        );
        const prevRotY = THREE.MathUtils.degToRad(prevStep.bodyRotationY);
        const curRotY = THREE.MathUtils.degToRad(curStep.bodyRotationY);
        let dRot = curRotY - prevRotY;
        while (dRot > Math.PI) dRot -= 2 * Math.PI;
        while (dRot < -Math.PI) dRot += 2 * Math.PI;
        rig.root.rotation.y = prevRotY + dRot * su;
        rig.root.updateMatrixWorld(true);

        const input = studentPoseInputForStep(curStep, p);
        input.entry = {
          prevAnkleWorld,
          prevPelvisDrop: stanceDrop[prevStance] ?? 0.05,
          prevTorsoYawDeg: -(stanceYaw[prevStance] ?? 8),
          prevArms,
          window: ENTRY_WINDOW,
        };
        applyStudentPose(solver, input);

        const positions: Record<string, THREE.Vector3> = {};
        for (const j of joints) positions[j] = solver.worldPosition(j, new THREE.Vector3());

        if (si > 0) {
          for (const j of joints) {
            const d = positions[j].distanceTo(prevPositions[j]);
            if (d > worst) {
              worst = d;
              worstLabel = `b${i-1}->${i} ${j} si=${si} d=${d.toFixed(3)}`;
            }
          }
        }
        prevPositions = positions;
      }
    }
    console.log('worst per-sample motion:', worst.toFixed(3), 'at', worstLabel);
    // During a transition, feet may travel 0.5+ m over the whole window,
    // but per-sample (20 samples over 25% of progress) should be modest.
    expect(worst).toBeLessThanOrEqual(0.25); // foot arc during 180° turn step
  });

  it('entry pose converges to natural finish at p=1', () => {
    const steps = FORMS_CATALOG[0].steps;
    let worst = 0;
    let worstLabel = '';

    for (let i = 1; i < steps.length; i++) {
      const prevStep = steps[i - 1];
      const curStep = steps[i];

      // Natural finish: solve curStep at p=1, no entry.
      rig.root.position.set(curStep.floorPosition[0] * 0.75, 0, curStep.floorPosition[1] * 0.75);
      rig.root.rotation.y = THREE.MathUtils.degToRad(curStep.bodyRotationY);
      rig.root.updateMatrixWorld(true);
      const naturalInput = studentPoseInputForStep(curStep, 1);
      applyStudentPose(solver, naturalInput);
      const natural: Record<string, THREE.Vector3> = {};
      for (const j of joints) natural[j] = solver.worldPosition(j, new THREE.Vector3());

      // Entry finish: snapshot prev, then solve curStep at p=1 with entry.
      rig.root.position.set(prevStep.floorPosition[0] * 0.75, 0, prevStep.floorPosition[1] * 0.75);
      rig.root.rotation.y = THREE.MathUtils.degToRad(prevStep.bodyRotationY);
      rig.root.updateMatrixWorld(true);
      const prevInput = studentPoseInputForStep(prevStep, 1);
      applyStudentPose(solver, prevInput);
      const prevAnkleWorld = {
        left: solver.worldPosition('LeftFoot', new THREE.Vector3()),
        right: solver.worldPosition('RightFoot', new THREE.Vector3()),
      };
      const prevArms = armTargetsAt(prevInput, 1);

      rig.root.position.set(curStep.floorPosition[0] * 0.75, 0, curStep.floorPosition[1] * 0.75);
      rig.root.rotation.y = THREE.MathUtils.degToRad(curStep.bodyRotationY);
      rig.root.updateMatrixWorld(true);
      const entryInput = studentPoseInputForStep(curStep, 1);
      entryInput.entry = {
        prevAnkleWorld,
        prevPelvisDrop: stanceDrop[prevInput.stanceKind] ?? 0.05,
        prevTorsoYawDeg: -(stanceYaw[prevInput.stanceKind] ?? 8),
        prevArms,
        window: ENTRY_WINDOW,
      };
      applyStudentPose(solver, entryInput);

      for (const j of joints) {
        const d = solver.worldPosition(j, new THREE.Vector3()).distanceTo(natural[j]);
        if (d > worst) {
          worst = d;
          worstLabel = `conv ${i} ${j} d=${d.toFixed(4)}`;
        }
      }
    }
    console.log('worst convergence error:', worst.toFixed(4), 'at', worstLabel);
    // At p=1 with entry present, hasEntry=false (p > window), so pEff=1 and
    // the pose should be identical to the natural finish.
    expect(worst).toBeLessThanOrEqual(0.001);
  });
});
