import { describe, it } from 'vitest';
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';
import { PoseSolver } from '../src/animation/kinematics';
import { applyStudentPose } from '../src/animation/studentPose';
import { studentPoseInputForStep } from '../src/animation/stepPose';
import { loadSenseiRig } from '../src/animation/testing/rigFixture';
import { bodyPenetration, bodyVolume } from '../src/animation/bodyVolume';
import { FORMS_CATALOG } from '../src/data/poomsaeData';

/** Checks the five things movement 1 was asked to get right, in world space. */
describe('movement 1 positions', () => {
  it('measures stance, chamber and reaction hand', () => {
    const rig = loadSenseiRig();
    const solver = new PoseSolver(rig.root);
    const step = FORMS_CATALOG[0].steps[1];
    const MODE = step;
    rig.root.position.set(MODE.floorPosition[0] * 0.75, 0, MODE.floorPosition[1] * 0.75);
    rig.root.rotation.set(0, THREE.MathUtils.degToRad(MODE.bodyRotationY), 0);
    rig.root.updateMatrixWorld(true);

    const out: string[] = [];
    for (const p of [0.25, 1.0]) {
      solver.resetToRest();
      rig.root.updateMatrixWorld(true);
      applyStudentPose(solver, studentPoseInputForStep(MODE, p));
      rig.root.updateMatrixWorld(true);
      const W = (b: string) => solver.worldPosition(b, new THREE.Vector3());
      const knee = W('LeftLeg'), ankle = W('LeftFoot'), toe = W('LeftToe_End');
      const rAnkle = W('RightFoot'), rToe = W('RightToe_End');
      const lFist = W('LeftHand'), rFist = W('RightHand');
      const head = W('Head'), neck = W('Neck');
      const ear = head.clone().add(new THREE.Vector3(-0.09, 0, 0)); // right ear, body's right = -X
      const volume = bodyVolume(solver);

      out.push(`── progress ${p}`);
      out.push(`  lead ankle world (${ankle.x.toFixed(3)}, ${ankle.y.toFixed(3)}, ${ankle.z.toFixed(3)})  toe (${toe.x.toFixed(3)}, ${toe.y.toFixed(3)}, ${toe.z.toFixed(3)})`);
      out.push(`  rear ankle world (${rAnkle.x.toFixed(3)}, ${rAnkle.y.toFixed(3)}, ${rAnkle.z.toFixed(3)})  toe (${rToe.x.toFixed(3)}, ${rToe.y.toFixed(3)}, ${rToe.z.toFixed(3)})`);
      out.push(`  lead knee world (${knee.x.toFixed(3)}, ${knee.y.toFixed(3)}, ${knee.z.toFixed(3)})`);
      const over = Math.hypot(knee.x - ankle.x, knee.z - ankle.z);
      out.push(`  >> knee-over-foot: knee is ${over.toFixed(3)} m ${over < 0.06 ? 'ABOVE the ankle (OK)' : 'OFF the ankle (BAD)'}`);
      const dL = new THREE.Vector3().subVectors(toe, ankle).setY(0).normalize();
      const dR = new THREE.Vector3().subVectors(rToe, rAnkle).setY(0).normalize();
      const between = (dL.angleTo(dR) * 180) / Math.PI;
      out.push(`  >> feet parallel: toe directions differ by ${between.toFixed(1)}° ${between < 12 ? '(parallel, OK)' : '(NOT parallel)'}`);
      out.push(`  stance depth: ${Math.abs(ankle.z - rAnkle.z).toFixed(3)} m front-to-back, ${Math.abs(ankle.x - rAnkle.x).toFixed(3)} m across`);
      out.push(`  >> knee bend: ${((() => {
        const hip = W('LeftUpLeg');
        const u = new THREE.Vector3().subVectors(hip, knee), v = new THREE.Vector3().subVectors(ankle, knee);
        return (u.angleTo(v) * 180) / Math.PI;
      })()).toFixed(1)}° (interior)`);
      out.push(`  side foot height: lead ${ankle.y.toFixed(3)} m, rear ${rAnkle.y.toFixed(3)} m, toe tips ${toe.y.toFixed(3)} / ${rToe.y.toFixed(3)}`);
      out.push(`  chamber: left fist (${lFist.x.toFixed(3)}, ${lFist.y.toFixed(3)}, ${lFist.z.toFixed(3)}) vs right ear (${ear.x.toFixed(3)}, ${ear.y.toFixed(3)}, ${ear.z.toFixed(3)}) -> ${lFist.distanceTo(ear).toFixed(3)} m from the ear, head ${head.y.toFixed(3)}`);
      out.push(`  reaction: right fist (${rFist.x.toFixed(3)}, ${rFist.y.toFixed(3)}, ${rFist.z.toFixed(3)}) neck-height ${(rFist.y - neck.y).toFixed(3)} m, ${rFist.y > 1.1 ? 'UP ON THE RIBS' : 'below the ribs'}`);
      out.push(`  >> reaction hand clearance from the body: ${bodyPenetration(rFist, volume, 0.04) <= 0.005 ? 'OUTSIDE the mesh' : `INSIDE by ${bodyPenetration(rFist, volume, 0.04).toFixed(3)} m`}`);
      out.push('');
    }
    writeFileSync('.viz/pose1.txt', out.join('\n') + '\n');
  });
});
