import { describe, it } from 'vitest';
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';
import { PoseSolver } from '../src/animation/kinematics';
import { applyStudentPose, armTargetsAt, finishStanceState } from '../src/animation/studentPose';
import { studentPoseInputForStep, footTravelForStep } from '../src/animation/stepPose';
import { loadSenseiRig } from '../src/animation/testing/rigFixture';
import { FORMS_CATALOG } from '../src/data/poomsaeData';

/** Simulates the jumbi -> movement 1 boundary exactly as the component drives it. */
describe('first transition (jumbi -> movement 1)', () => {
  const rig = loadSenseiRig();
  const solver = new PoseSolver(rig.root);
  const outline: string[] = [];
  const steps = FORMS_CATALOG[0].steps;

  it('sweeps the lead foot, pivots the support foot, and looks before it moves', () => {
    const prevStep = steps[0];   // jumbi
    const curStep = steps[1];    // left walking stance, low block
    const ENTRY_WINDOW = 0.55;
    const MARK = 0.75;
    const smoothstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
    const lerpAngle = (a: number, b: number, t: number) => {
      let d = b - a;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      return a + d * t;
    };

    // Snapshot the previous finish (as the component does).
    rig.root.position.set(prevStep.floorPosition[0] * MARK, 0, prevStep.floorPosition[1] * MARK);
    rig.root.rotation.set(0, THREE.MathUtils.degToRad(prevStep.bodyRotationY), 0);
    rig.root.updateMatrixWorld(true);
    const prevInput = studentPoseInputForStep(prevStep, 1);
    applyStudentPose(solver, prevInput);
    const prevArms = armTargetsAt(prevInput, 1);
    const finish = finishStanceState(prevInput, 1);
    const readyLeft = solver.worldPosition('LeftFoot', new THREE.Vector3());
    const readyRight = solver.worldPosition('RightFoot', new THREE.Vector3());
    // The head's facing axis, captured in the rest pose and applied to the live pose.
    const headRestQuat = solver.worldQuaternion('Head', new THREE.Quaternion());
    const headFwdLocal = new THREE.Vector3(0, 0, 1).applyQuaternion(headRestQuat.clone().invert());

    const entry = {
      prevAnkleWorld: { left: readyLeft.clone(), right: readyRight.clone() },
      prevPelvisDrop: finish.pelvisDrop,
      prevTorsoYawDeg: finish.torsoYawDeg,
      prevArms,
      window: ENTRY_WINDOW,
      footTravel: footTravelForStep(prevStep, curStep),
      facingDeltaDeg: ((curStep.bodyRotationY - prevStep.bodyRotationY + 540) % 360) - 180,
      targetRoot: new THREE.Matrix4()
        .makeRotationY((curStep.bodyRotationY * Math.PI) / 180)
        .setPosition(curStep.floorPosition[0] * MARK, 0, curStep.floorPosition[1] * MARK),
    };

    outline.push(`foot travel: lead(left)=${entry.footTravel.left} support(right)=${entry.footTravel.right}`);
    outline.push(`facing delta: ${entry.facingDeltaDeg}deg`);
    outline.push(`ready ankles: left=(${readyLeft.x.toFixed(3)}, ${readyLeft.z.toFixed(3)}) right=(${readyRight.x.toFixed(3)}, ${readyRight.z.toFixed(3)})`);
    outline.push('');
    outline.push('   p   rootYaw  headYaw | right ankle (x,z)  dev | left ankle (x,z)   lift | Lfist(body)          Rfist(body)');

    const prevPos = new THREE.Vector3(prevStep.floorPosition[0] * MARK, 0, prevStep.floorPosition[1] * MARK);
    const targetPos = new THREE.Vector3(curStep.floorPosition[0] * MARK, 0, curStep.floorPosition[1] * MARK);
    const prevYaw = THREE.MathUtils.degToRad(prevStep.bodyRotationY);
    const targetYaw = THREE.MathUtils.degToRad(curStep.bodyRotationY);

    let maxPivotDev = 0, maxLift = 0, headAhead = 0, pathLen = 0;
    let prevLeft: THREE.Vector3 | null = null;
    for (let i = 0; i <= 20; i++) {
      const p = i / 20;
      const u = Math.min(1, p / ENTRY_WINDOW);
      const su = smoothstep(u);
      rig.root.position.lerpVectors(prevPos, targetPos, su);
      rig.root.rotation.set(0, lerpAngle(prevYaw, targetYaw, su), 0);
      rig.root.updateMatrixWorld(true);
      const input = studentPoseInputForStep(curStep, p);
      input.entry = entry as never;
      applyStudentPose(solver, input);
      rig.root.updateMatrixWorld(true);

      const inv = new THREE.Matrix4().copy(rig.root.matrixWorld).invert();
      const rAnkle = solver.worldPosition('RightFoot', new THREE.Vector3());
      const lAnkle = solver.worldPosition('LeftFoot', new THREE.Vector3());
      const lFist = solver.worldPosition('LeftHand', new THREE.Vector3()).applyMatrix4(inv);
      const rFist = solver.worldPosition('RightHand', new THREE.Vector3()).applyMatrix4(inv);
      const fwd = headFwdLocal.clone().applyQuaternion(solver.worldQuaternion('Head', new THREE.Quaternion()));
      const headYaw = (Math.atan2(fwd.x, fwd.z) * 180) / Math.PI;
      const rootYaw = (rig.root.rotation.y * 180) / Math.PI;

      const dev = Math.hypot(rAnkle.x - readyRight.x, rAnkle.z - readyRight.z);
      maxPivotDev = Math.max(maxPivotDev, dev);
      maxLift = Math.max(maxLift, lAnkle.y - readyLeft.y);
      if (headYaw - rootYaw > headAhead) headAhead = headYaw - rootYaw;
      if (prevLeft) pathLen += lAnkle.distanceTo(prevLeft);
      prevLeft = lAnkle.clone();

      if (i % 2 === 0) {
        outline.push(
          `${p.toFixed(2)}  ${rootYaw.toFixed(0).padStart(5)}  ${headYaw.toFixed(0).padStart(6)} | ` +
          `(${rAnkle.x.toFixed(2)},${rAnkle.z.toFixed(2)}) ${dev.toFixed(3)} | ` +
          `(${lAnkle.x.toFixed(2)},${lAnkle.z.toFixed(2)}) ${(lAnkle.y - readyLeft.y).toFixed(3)} | ` +
          `(${lFist.x.toFixed(2)},${lFist.y.toFixed(2)},${lFist.z.toFixed(2)}) (${rFist.x.toFixed(2)},${rFist.y.toFixed(2)},${rFist.z.toFixed(2)})`
        );
      }
    }
    outline.push('');
    outline.push(`max support-foot drift during the turn : ${maxPivotDev.toFixed(3)} m  (the "stands in the same place" check)`);
    outline.push(`max lead-foot lift above the mat      : ${maxLift.toFixed(3)} m  (ball contact = ~0 lift)`);
    outline.push(`lead-foot path length swept           : ${pathLen.toFixed(3)} m`);
    outline.push(`head leads the body by at most        : ${headAhead.toFixed(1)} deg`);
    outline.push(`body yaw at p=0.15 / head yaw         : see table (head should be turned first)`);

    writeFileSync('.viz/first.txt', outline.join('\n') + '\n');
  });
});
