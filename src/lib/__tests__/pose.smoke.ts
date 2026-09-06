/**
 * Logic smoke test for the pose pipeline (no WebGL needed):
 *   npx esbuild src/lib/__tests__/pose.smoke.ts --bundle --platform=node --outfile=/tmp/pose.smoke.cjs && node /tmp/pose.smoke.cjs
 */
import * as THREE from 'three';
import { TAEGEUK_IL_JANG } from '../../data/poomsaeData';
import { extractStepPoses } from '../extractPoses';
import { poseToQuatMap, blendQuatMaps, snapCurve } from '../pose';

let failures = 0;
const check = (name: string, cond: boolean, detail = '') => {
  if (!cond) {
    failures++;
    console.log(`FAIL: ${name} ${detail}`);
  }
};

// Fake bind pose: every editor joint exists with identity bind quaternion.
const restQuats = new Map<string, THREE.Quaternion>();
for (const side of ['Left', 'Right']) {
  for (const j of ['UpLeg', 'Leg', 'Foot', 'Arm', 'ForeArm', 'Hand', 'Shoulder']) {
    restQuats.set(`mixamorig${side}${j}`, new THREE.Quaternion());
  }
}
restQuats.set('mixamorigSpine1', new THREE.Quaternion());

for (const step of TAEGEUK_IL_JANG.steps) {
  const { chamber, execution } = extractStepPoses(step);
  check(`step ${step.stepNumber}: chamber has bones`, Object.keys(chamber.bones).length > 0);
  check(`step ${step.stepNumber}: execution has bones`, Object.keys(execution.bones).length > 0);

  // All angles finite and within [-pi, pi]
  for (const [kfName, kf] of [['chamber', chamber], ['execution', execution]] as const) {
    for (const [bone, e] of Object.entries(kf.bones)) {
      check(
        `step ${step.stepNumber} ${kfName} ${bone}: finite & bounded`,
        e.every((v) => Number.isFinite(v) && Math.abs(v) <= Math.PI + 1e-3),
        JSON.stringify(e)
      );
      check(`step ${step.stepNumber} ${kfName} ${bone}: bone in bind set`, restQuats.has(bone), bone);
    }
  }

  // Pose maps resolve and blend without NaN
  const a = new Map<string, THREE.Quaternion>();
  const b = new Map<string, THREE.Quaternion>();
  const out = new Map<string, THREE.Quaternion>();
  poseToQuatMap(chamber, restQuats, a);
  poseToQuatMap(execution, restQuats, b);
  for (const t of [0, 0.25, 0.55, 0.8, 1]) {
    blendQuatMaps(a, b, snapCurve(t), out);
    for (const q of out.values()) {
      check(`step ${step.stepNumber}: quat normalized at t=${t}`, Math.abs(q.length() - 1) < 1e-3);
    }
  }

  // Punch/block/kick steps must differ between chamber and execution (motion exists)
  if (step.actionType !== 'ready') {
    const same = JSON.stringify(chamber.bones) === JSON.stringify(execution.bones);
    check(`step ${step.stepNumber}: chamber != execution`, !same);
  }
}

// Specific sanity: right middle punch execution has right arm raised forward
const punch = TAEGEUK_IL_JANG.steps.find((s) => s.englishTitle.includes('Right Walking Stance, Middle Punch'))!;
const punchExec = extractStepPoses(punch).execution;
const rArm = punchExec.bones['mixamorigRightArm'];
check('right punch execution: RightArm present', !!rArm, JSON.stringify(punchExec.bones));
check('right punch execution: RightArm Z near -1.83..-1.7 region', !!rArm && Math.abs(rArm[2]) > 1.5, JSON.stringify(rArm));

// Left-title step mirrors to Left-side bones
const leftBlock = TAEGEUK_IL_JANG.steps.find((s) => s.englishTitle.toLowerCase().includes('left'))!;
const lb = extractStepPoses(leftBlock);
check('left step: LeftArm present', !!lb.execution.bones['mixamorigLeftArm'], JSON.stringify(Object.keys(lb.execution.bones)));

// snapCurve monotonic + endpoints
check('snapCurve(0)=0', Math.abs(snapCurve(0)) < 1e-9);
check('snapCurve(1)=1', Math.abs(snapCurve(1) - 1) < 1e-9);
let prev = -1;
let mono = true;
for (let i = 0; i <= 1000; i++) {
  const v = snapCurve(i / 1000);
  if (v < prev - 1e-12) mono = false;
  prev = v;
}
check('snapCurve monotonic', mono);

if (failures === 0) {
  console.log(`PASS: all checks OK (${TAEGEUK_IL_JANG.steps.length} steps)`);
} else {
  console.log(`${failures} FAILURES`);
  process.exit(1);
}
