import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PoseSolver } from './kinematics';
import { applyStudentPose, armTargetsAt, finishStanceState, orbitXZ } from './studentPose';
import { footTravelForStep, studentPoseInputForStep } from './stepPose';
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

  it('starts every step boundary seamlessly with zero arm-swap teleport and keeps one foot grounded', () => {
    for (const form of FORMS_CATALOG) {
      const formId = form.id;
      const steps = form.steps;
      let worstBoundaryJump = 0;
      let worstBoundaryLabel = '';
      const airborneViolations: string[] = [];

      for (let i = 1; i < steps.length; i++) {
        const prevStep = steps[i - 1];
        const curStep = steps[i];

        // 1. Solve previous step finish at p=1.
        rig.root.position.set(prevStep.floorPosition[0] * 0.75, 0, prevStep.floorPosition[1] * 0.75);
        rig.root.rotation.y = THREE.MathUtils.degToRad(prevStep.bodyRotationY);
        rig.root.updateMatrixWorld(true);
        const prevInput = studentPoseInputForStep(prevStep, 1);
        applyStudentPose(solver, prevInput);

        const prevJoints: Record<string, THREE.Vector3> = {};
        for (const j of joints) prevJoints[j] = solver.worldPosition(j, new THREE.Vector3());
        const prevAnkleWorld = {
          left: prevJoints.LeftFoot.clone(),
          right: prevJoints.RightFoot.clone(),
        };
        const prevToeDirWorld = {
          left: solver.worldPosition('LeftToeBase', new THREE.Vector3()).sub(prevAnkleWorld.left).normalize(),
          right: solver.worldPosition('RightToeBase', new THREE.Vector3()).sub(prevAnkleWorld.right).normalize(),
        };
        const prevArms = armTargetsAt(prevInput, 1);
        const prevFinish = finishStanceState(prevInput, 1);
        const targetRoot = new THREE.Matrix4()
          .makeRotationY(THREE.MathUtils.degToRad(curStep.bodyRotationY))
          .setPosition(curStep.floorPosition[0] * 0.75, 0, curStep.floorPosition[1] * 0.75);

        const entry = {
          prevAnkleWorld,
          prevToeDirWorld,
          prevPelvisDrop: prevFinish.pelvisDrop,
          prevTorsoYawDeg: prevFinish.torsoYawDeg,
          prevHipShare: prevFinish.hipShare,
          prevArms,
          window: ENTRY_WINDOW,
          footTravel: footTravelForStep(prevStep, curStep),
          targetRoot,
        };

        // 2. At p=0 of curStep (root still at prev position/rotation), pose must match prev finish.
        const startInput = studentPoseInputForStep(curStep, 0);
        startInput.entry = entry;
        applyStudentPose(solver, startInput);
        for (const j of joints) {
          const d = solver.worldPosition(j, new THREE.Vector3()).distanceTo(prevJoints[j]);
          if (d > worstBoundaryJump) {
            worstBoundaryJump = d;
            worstBoundaryLabel = `${formId} b${i - 1}->${i} ${j} d=${d.toFixed(4)}`;
          }
        }

        // 3. Sweep transition: at least one foot must remain planted on the mat (no double-foot hop).
        for (let si = 0; si <= SAMPLES; si++) {
          const p = (si / SAMPLES) * ENTRY_WINDOW;
          const u = Math.min(1, p / ENTRY_WINDOW);
          const su = u * u * (3 - 2 * u);
          rig.root.position.lerpVectors(
            new THREE.Vector3(prevStep.floorPosition[0] * 0.75, 0, prevStep.floorPosition[1] * 0.75),
            new THREE.Vector3(curStep.floorPosition[0] * 0.75, 0, curStep.floorPosition[1] * 0.75),
            su
          );
          const prevRotY = THREE.MathUtils.degToRad(prevStep.bodyRotationY);
          const curRotY = THREE.MathUtils.degToRad(curStep.bodyRotationY);
          let dRot =
            curStep.turnDeltaDeg !== undefined
              ? THREE.MathUtils.degToRad(curStep.turnDeltaDeg)
              : curRotY - prevRotY;
          if (curStep.turnDeltaDeg === undefined) {
            while (dRot > Math.PI) dRot -= 2 * Math.PI;
            while (dRot < -Math.PI) dRot += 2 * Math.PI;
          }
          rig.root.rotation.y = prevRotY + dRot * su;
          rig.root.updateMatrixWorld(true);

          const stepInput = studentPoseInputForStep(curStep, p);
          stepInput.entry = entry;
          applyStudentPose(solver, stepInput);
          const ly = solver.worldPosition('LeftFoot', new THREE.Vector3()).y;
          const ry = solver.worldPosition('RightFoot', new THREE.Vector3()).y;
          if (Math.min(ly, ry) > 0.12) {
            airborneViolations.push(`${formId} b${i - 1}->${i} si=${si}: both feet airborne (L=${ly.toFixed(3)}, R=${ry.toFixed(3)})`);
          }
          if (curStep.actionType !== 'kick' && curStep.techniqueId !== 'knee_strike' && Math.max(ly, ry) > 0.18) {
            airborneViolations.push(`${formId} b${i - 1}->${i} si=${si}: non-kick foot lifts too high (L=${ly.toFixed(3)}, R=${ry.toFixed(3)})`);
          }
        }
      }

      expect(worstBoundaryJump, `boundary seam jump at ${worstBoundaryLabel}`).toBeLessThanOrEqual(0.02);
      expect(airborneViolations, airborneViolations.join('\n')).toEqual([]);
    }
  });

  it('anchors the pivot foot along the travel axis on 180° turns (Kicho Il Bu and Taegeuk 1)', () => {
    const checks: Array<{ formId: string; pairs: Array<{ from: number; to: number; pivotBone: 'LeftFoot' | 'RightFoot' }> }> = [
      {
        formId: 'kicho-1',
        pairs: [
          { from: 2, to: 3, pivotBone: 'LeftFoot' },
          { from: 10, to: 11, pivotBone: 'LeftFoot' },
          { from: 18, to: 19, pivotBone: 'LeftFoot' },
        ],
      },
      {
        formId: 'kicho-2',
        pairs: [
          { from: 2, to: 3, pivotBone: 'LeftFoot' },
          { from: 10, to: 11, pivotBone: 'LeftFoot' },
          { from: 18, to: 19, pivotBone: 'LeftFoot' },
        ],
      },
      {
        formId: 'kicho-3',
        pairs: [
          { from: 2, to: 3, pivotBone: 'LeftFoot' },
          { from: 10, to: 11, pivotBone: 'LeftFoot' },
          { from: 18, to: 19, pivotBone: 'LeftFoot' },
        ],
      },
      {
        formId: 'taegeuk-1',
        pairs: [
          { from: 2, to: 3, pivotBone: 'LeftFoot' },
          { from: 8, to: 9, pivotBone: 'RightFoot' },
          { from: 14, to: 15, pivotBone: 'LeftFoot' },
        ],
      },
      {
        formId: 'taegeuk-2',
        pairs: [
          { from: 2, to: 3, pivotBone: 'LeftFoot' },
          { from: 8, to: 9, pivotBone: 'LeftFoot' },
          { from: 13, to: 14, pivotBone: 'LeftFoot' },
        ],
      },
    ];
    for (const { formId, pairs } of checks) {
      const steps = FORMS_CATALOG.find((f) => f.id === formId)!.steps;
      for (const { from, to, pivotBone } of pairs) {
        const prevStep = steps[from];
        const curStep = steps[to];

        rig.root.position.set(prevStep.floorPosition[0] * 0.75, 0, prevStep.floorPosition[1] * 0.75);
        rig.root.rotation.y = THREE.MathUtils.degToRad(prevStep.bodyRotationY);
        rig.root.updateMatrixWorld(true);
        applyStudentPose(solver, studentPoseInputForStep(prevStep, 1));
        const before = solver.worldPosition(pivotBone, new THREE.Vector3());

        rig.root.position.set(curStep.floorPosition[0] * 0.75, 0, curStep.floorPosition[1] * 0.75);
        rig.root.rotation.y = THREE.MathUtils.degToRad(curStep.bodyRotationY);
        rig.root.updateMatrixWorld(true);
        applyStudentPose(solver, studentPoseInputForStep(curStep, 1));
        const after = solver.worldPosition(pivotBone, new THREE.Vector3());

        // Along the X travel line of the 180° pivot, the pivot foot stays anchored in place.
        expect(Math.abs(after.x - before.x), `${formId} pivot X drift on ${from}->${to}`).toBeLessThan(0.03);
      }
    }

    // Verify official Kukkiwon 180° turn directions in Taegeuk Il Jang:
    // Step 3 (-180° clockwise/right), Step 9 (+180° counter-clockwise/left toward inside of form),
    // Step 15 (-180° clockwise/right).
    const taegeuk1 = FORMS_CATALOG.find((f) => f.id === 'taegeuk-1')!.steps;
    expect(taegeuk1[3].turnDeltaDeg).toBe(-180);
    expect(taegeuk1[9].turnDeltaDeg).toBe(180);
    expect(taegeuk1[15].turnDeltaDeg).toBe(-180);

    const taegeuk2 = FORMS_CATALOG.find((f) => f.id === 'taegeuk-2')!.steps;
    expect(taegeuk2[3].turnDeltaDeg).toBe(-180);
    expect(taegeuk2[9].turnDeltaDeg).toBe(-180);
    expect(taegeuk2[13].turnDeltaDeg).toBe(270);
    expect(taegeuk2[14].turnDeltaDeg).toBe(-180);
  });

  it('pivots on the front right foot while orbiting the back left foot 270° counter-clockwise on Kicho 1–3 and Taegeuk 2', () => {
    const orbitCases: Array<{ formId: string; pairs: ReadonlyArray<readonly [number, number]>; minClearance: number }> = [
      { formId: 'kicho-1', pairs: [[8, 9], [16, 17]], minClearance: 0.6 },
      { formId: 'kicho-2', pairs: [[8, 9], [16, 17]], minClearance: 0.6 },
      { formId: 'kicho-3', pairs: [[8, 9], [16, 17]], minClearance: 0.55 },
      { formId: 'taegeuk-2', pairs: [[12, 13]], minClearance: 0.45 },
    ];
    for (const { formId, pairs, minClearance } of orbitCases) {
      const steps = FORMS_CATALOG.find((f) => f.id === formId)!.steps;
      for (const [from, to] of pairs) {
        const prevStep = steps[from];
        const curStep = steps[to];
        expect(curStep.turnDeltaDeg).toBe(270);

        const prevPos = new THREE.Vector3(prevStep.floorPosition[0] * 0.75, 0, prevStep.floorPosition[1] * 0.75);
        const targetPos = new THREE.Vector3(curStep.floorPosition[0] * 0.75, 0, curStep.floorPosition[1] * 0.75);
        const prevRotY = THREE.MathUtils.degToRad(prevStep.bodyRotationY);
        const turnDeltaRad = THREE.MathUtils.degToRad(curStep.turnDeltaDeg!);

        rig.root.position.copy(prevPos);
        rig.root.rotation.y = prevRotY;
        rig.root.updateMatrixWorld(true);
        const prevInput = studentPoseInputForStep(prevStep, 1);
        applyStudentPose(solver, prevInput);

        const pivotStart = solver.worldPosition('RightFoot', new THREE.Vector3());
        const leftStart = solver.worldPosition('LeftFoot', new THREE.Vector3());
        const prevFinish = finishStanceState(prevInput, 1);
        const targetRoot = new THREE.Matrix4()
          .makeRotationY(THREE.MathUtils.degToRad(curStep.bodyRotationY))
          .setPosition(targetPos);

        const entry = {
          prevAnkleWorld: { left: leftStart.clone(), right: pivotStart.clone() },
          prevPelvisDrop: prevFinish.pelvisDrop,
          prevTorsoYawDeg: prevFinish.torsoYawDeg,
          prevArms: armTargetsAt(prevInput, 1),
          window: ENTRY_WINDOW,
          footTravel: footTravelForStep(prevStep, curStep),
          targetRoot,
          turnDeltaRad,
          orbitPivot: { pivotWorld: pivotStart.clone(), turnSign: 1 as const },
        };

        // Sweep through the entire 270° spin: front right foot stays anchored in place,
        // sweeping left foot maintains clearance (> 0.6 m from pivot) and never crosses through it.
        let maxPivotDrift = 0;
        let minFootSeparation = Infinity;
        for (let si = 0; si <= SAMPLES; si++) {
          const p = (si / SAMPLES) * ENTRY_WINDOW;
          const u = Math.min(1, p / ENTRY_WINDOW);
          const su = u * u * (3 - 2 * u);
          rig.root.position.copy(orbitXZ(prevPos, targetPos, pivotStart, 1, su));
          rig.root.rotation.y = prevRotY + turnDeltaRad * su;
          rig.root.updateMatrixWorld(true);

          const stepInput = studentPoseInputForStep(curStep, p);
          stepInput.entry = entry;
          applyStudentPose(solver, stepInput);

          const rFoot = solver.worldPosition('RightFoot', new THREE.Vector3());
          const lFoot = solver.worldPosition('LeftFoot', new THREE.Vector3());
          maxPivotDrift = Math.max(maxPivotDrift, Math.hypot(rFoot.x - pivotStart.x, rFoot.z - pivotStart.z));
          minFootSeparation = Math.min(minFootSeparation, Math.hypot(lFoot.x - rFoot.x, lFoot.z - rFoot.z));
        }

        expect(maxPivotDrift, `${formId} step ${from}->${to} front pivot drift`).toBeLessThan(0.02);
        expect(minFootSeparation, `${formId} step ${from}->${to} sweeping back foot clearance`).toBeGreaterThan(minClearance);
      }
    }
  });

  it('transitions seamlessly from the final step of Kicho Il Bu, Ee Bu & Sam Bu back to Jumbi (Baro)', () => {
    for (const formId of ['kicho-1', 'kicho-2', 'kicho-3'] as const) {
      const steps = FORMS_CATALOG.find((f) => f.id === formId)!.steps;
      const lastStep = steps[steps.length - 1];
      const readyStep = steps[0];

      rig.root.position.set(lastStep.floorPosition[0] * 0.75, 0, lastStep.floorPosition[1] * 0.75);
      rig.root.rotation.y = THREE.MathUtils.degToRad(lastStep.bodyRotationY);
      rig.root.updateMatrixWorld(true);
      const prevInput = studentPoseInputForStep(lastStep, 1);
      applyStudentPose(solver, prevInput);

      const prevJoints: Record<string, THREE.Vector3> = {};
      for (const j of joints) prevJoints[j] = solver.worldPosition(j, new THREE.Vector3());
      const prevAnkleWorld = { left: prevJoints.LeftFoot.clone(), right: prevJoints.RightFoot.clone() };
      const prevFinish = finishStanceState(prevInput, 1);
      const targetRoot = new THREE.Matrix4()
        .makeRotationY(THREE.MathUtils.degToRad(readyStep.bodyRotationY))
        .setPosition(readyStep.floorPosition[0] * 0.75, 0, readyStep.floorPosition[1] * 0.75);

      const entry = {
        prevAnkleWorld,
        prevPelvisDrop: prevFinish.pelvisDrop,
        prevTorsoYawDeg: prevFinish.torsoYawDeg,
        prevArms: armTargetsAt(prevInput, 1),
        window: ENTRY_WINDOW,
        footTravel: footTravelForStep(lastStep, readyStep),
        targetRoot,
      };

      const startInput = studentPoseInputForStep(readyStep, 0);
      startInput.entry = entry;
      applyStudentPose(solver, startInput);
      for (const j of joints) {
        expect(solver.worldPosition(j, new THREE.Vector3()).distanceTo(prevJoints[j]), `${formId} Baro seam ${j}`).toBeLessThanOrEqual(0.02);
      }

      // Converges cleanly to Jumbi on the start mark at p=1.
      rig.root.position.set(0, 0, 0);
      rig.root.rotation.y = 0;
      rig.root.updateMatrixWorld(true);
      const endInput = studentPoseInputForStep(readyStep, 1);
      endInput.entry = entry;
      applyStudentPose(solver, endInput);
      expect(Math.abs(solver.worldPosition('LeftFoot').z)).toBeLessThan(0.01);
      expect(Math.abs(solver.worldPosition('RightFoot').z)).toBeLessThan(0.01);
    }
  });

  it('keeps Kicho Ee Bu high block transitions completely free of arm/wrist flicker', () => {
    const steps = FORMS_CATALOG.find((f) => f.id === 'kicho-2')!.steps;
    const armBones = ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand'];

    for (const [fromIdx, toIdx] of [
      [5, 6],
      [6, 7],
      [7, 8],
      [13, 14],
      [14, 15],
      [15, 16],
    ] as const) {
      const prevStep = steps[fromIdx];
      const curStep = steps[toIdx];
      const prevPos = new THREE.Vector3(prevStep.floorPosition[0] * 0.75, 0, prevStep.floorPosition[1] * 0.75);
      const targetPos = new THREE.Vector3(curStep.floorPosition[0] * 0.75, 0, curStep.floorPosition[1] * 0.75);
      const rotY = THREE.MathUtils.degToRad(prevStep.bodyRotationY);

      rig.root.position.copy(prevPos);
      rig.root.rotation.y = rotY;
      rig.root.updateMatrixWorld(true);
      const prevInput = studentPoseInputForStep(prevStep, 1);
      applyStudentPose(solver, prevInput);
      const prevAnkleWorld = {
        left: solver.worldPosition('LeftFoot', new THREE.Vector3()),
        right: solver.worldPosition('RightFoot', new THREE.Vector3()),
      };
      const prevToeDirWorld = {
        left: solver.worldPosition('LeftToeBase', new THREE.Vector3()).sub(prevAnkleWorld.left).normalize(),
        right: solver.worldPosition('RightToeBase', new THREE.Vector3()).sub(prevAnkleWorld.right).normalize(),
      };
      const prevFinish = finishStanceState(prevInput, 1);
      const entry = {
        prevAnkleWorld,
        prevToeDirWorld,
        prevPelvisDrop: prevFinish.pelvisDrop,
        prevTorsoYawDeg: prevFinish.torsoYawDeg,
        prevArms: armTargetsAt(prevInput, 1),
        window: ENTRY_WINDOW,
        footTravel: footTravelForStep(prevStep, curStep),
        targetRoot: new THREE.Matrix4().makeRotationY(rotY).setPosition(targetPos),
        prevRootPos: prevPos,
        prevRootRotY: rotY,
      };

      let prevQ: Record<string, THREE.Quaternion> | null = null;
      let prevP: Record<string, THREE.Vector3> | null = null;
      for (let i = 0; i <= 100; i++) {
        const p = i / 100;
        const useEntry = p < ENTRY_WINDOW ? entry : undefined;
        if (useEntry) {
          const u = Math.min(1, p / ENTRY_WINDOW);
          const su = u * u * (3 - 2 * u);
          rig.root.position.lerpVectors(prevPos, targetPos, su);
        } else {
          rig.root.position.copy(targetPos);
        }
        rig.root.rotation.y = rotY;
        rig.root.updateMatrixWorld(true);

        const input = studentPoseInputForStep(curStep, p);
        if (useEntry) input.entry = useEntry;
        applyStudentPose(solver, input);

        const curQ: Record<string, THREE.Quaternion> = {};
        const curP: Record<string, THREE.Vector3> = {};
        for (const b of armBones) {
          curQ[b] = solver.worldQuaternion(b).clone();
          curP[b] = solver.worldPosition(b, new THREE.Vector3());
        }
        if (prevQ && prevP) {
          for (const b of armBones) {
            const angDeg = THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(prevQ[b].dot(curQ[b])))));
            const dist = prevP[b].distanceTo(curP[b]);
            expect(angDeg, `${fromIdx}->${toIdx} p=${p.toFixed(2)} ${b} rot`).toBeLessThan(20);
            expect(dist, `${fromIdx}->${toIdx} p=${p.toFixed(2)} ${b} dist`).toBeLessThan(0.05);
          }
        }
        prevQ = curQ;
        prevP = curP;
      }
    }
  });

  it('keeps Kicho Sam Bu Jumbi, Back Stance, and Horseback Riding Stance transitions completely free of arm glitches', () => {
    const steps = FORMS_CATALOG.find((f) => f.id === 'kicho-3')!.steps;
    const armBones = ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand'];

    for (const [fromIdx, toIdx] of [
      [0, 1],
      [5, 6],
      [6, 7],
      [7, 8],
      [13, 14],
      [14, 15],
      [15, 16],
    ] as const) {
      const prevStep = steps[fromIdx];
      const curStep = steps[toIdx];
      const prevPos = new THREE.Vector3(prevStep.floorPosition[0] * 0.75, 0, prevStep.floorPosition[1] * 0.75);
      const targetPos = new THREE.Vector3(curStep.floorPosition[0] * 0.75, 0, curStep.floorPosition[1] * 0.75);
      const prevRotY = THREE.MathUtils.degToRad(prevStep.bodyRotationY);
      const curRotY = THREE.MathUtils.degToRad(curStep.bodyRotationY);
      let dRot = curRotY - prevRotY;
      while (dRot > Math.PI) dRot -= 2 * Math.PI;
      while (dRot < -Math.PI) dRot += 2 * Math.PI;

      rig.root.position.copy(prevPos);
      rig.root.rotation.y = prevRotY;
      rig.root.updateMatrixWorld(true);
      const prevInput = studentPoseInputForStep(prevStep, 1);
      applyStudentPose(solver, prevInput);
      const prevAnkleWorld = {
        left: solver.worldPosition('LeftFoot', new THREE.Vector3()),
        right: solver.worldPosition('RightFoot', new THREE.Vector3()),
      };
      const prevToeDirWorld = {
        left: solver.worldPosition('LeftToeBase', new THREE.Vector3()).sub(prevAnkleWorld.left).normalize(),
        right: solver.worldPosition('RightToeBase', new THREE.Vector3()).sub(prevAnkleWorld.right).normalize(),
      };
      const prevFinish = finishStanceState(prevInput, 1);
      const entry = {
        prevAnkleWorld,
        prevToeDirWorld,
        prevPelvisDrop: prevFinish.pelvisDrop,
        prevTorsoYawDeg: prevFinish.torsoYawDeg,
        prevArms: armTargetsAt(prevInput, 1),
        window: ENTRY_WINDOW,
        footTravel: footTravelForStep(prevStep, curStep),
        targetRoot: new THREE.Matrix4().makeRotationY(curRotY).setPosition(targetPos),
        prevRootPos: prevPos,
        prevRootRotY: prevRotY,
        turnDeltaRad: dRot,
      };

      let prevQ: Record<string, THREE.Quaternion> | null = null;
      let prevP: Record<string, THREE.Vector3> | null = null;
      for (let i = 0; i <= 100; i++) {
        const p = i / 100;
        const useEntry = p < ENTRY_WINDOW ? entry : undefined;
        if (useEntry) {
          const u = Math.min(1, p / ENTRY_WINDOW);
          const su = u * u * (3 - 2 * u);
          rig.root.position.lerpVectors(prevPos, targetPos, su);
          rig.root.rotation.y = prevRotY + dRot * su;
        } else {
          rig.root.position.copy(targetPos);
          rig.root.rotation.y = curRotY;
        }
        rig.root.updateMatrixWorld(true);

        const input = studentPoseInputForStep(curStep, p);
        if (useEntry) input.entry = useEntry;
        applyStudentPose(solver, input);

        const curQ: Record<string, THREE.Quaternion> = {};
        const curP: Record<string, THREE.Vector3> = {};
        for (const b of armBones) {
          curQ[b] = solver.worldQuaternion(b).clone();
          curP[b] = solver.worldPosition(b, new THREE.Vector3());
        }
        if (prevQ && prevP) {
          for (const b of armBones) {
            const angDeg = THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(prevQ[b].dot(curQ[b])))));
            const dist = prevP[b].distanceTo(curP[b]);
            expect(angDeg, `kicho-3 ${fromIdx}->${toIdx} p=${p.toFixed(2)} ${b} rot`).toBeLessThan(20);
            expect(dist, `kicho-3 ${fromIdx}->${toIdx} p=${p.toFixed(2)} ${b} dist`).toBeLessThan(0.1);
          }
        }
        prevQ = curQ;
        prevP = curP;
      }
    }
  });
});
