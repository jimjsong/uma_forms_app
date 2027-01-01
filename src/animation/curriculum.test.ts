import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PoseSolver } from './kinematics';
import { applyStudentPose } from './studentPose';
import { studentPoseInputForStep, stanceKindForStep } from './stepPose';
import { loadSenseiRig } from './testing/rigFixture';
import { FORMS_CATALOG } from '../data/poomsaeData';
import type { PoomsaeStep } from '../types';

/**
 * Drives every step of every form in the curriculum through the real rig.
 *
 * The unit tests in studentPose.test.ts pin individual techniques; this one
 * answers the question the student actually asks — "does the whole form look
 * broken anywhere?" — by checking every frame of every step for the failure
 * modes that were reported: limbs pointing the wrong way, feet off the mat, a
 * pose that collapses to NaNs.
 */

const ANKLE_HEIGHT = 0.097;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

function setup() {
  const rig = loadSenseiRig();
  const solver = new PoseSolver(rig.root);
  return { rig, solver };
}

const allSteps: PoomsaeStep[] = FORMS_CATALOG.flatMap((form) => form.steps);

function jointsOfInterest(solver: PoseSolver): Record<string, THREE.Vector3> {
  return {
    Hips: solver.worldPosition('Hips'),
    Head: solver.worldPosition('Head'),
    LeftHand: solver.worldPosition('LeftHand'),
    RightHand: solver.worldPosition('RightHand'),
    LeftFoot: solver.worldPosition('LeftFoot'),
    RightFoot: solver.worldPosition('RightFoot'),
    LeftLeg: solver.worldPosition('LeftLeg'),
    RightLeg: solver.worldPosition('RightLeg'),
  };
}

/** The practitioner's own frame: +forward is where the chest faces. */
function bodyFrame(solver: PoseSolver, point: THREE.Vector3) {
  const hips = solver.worldPosition('Hips');
  const lateral = solver
    .worldPosition('RightUpLeg')
    .sub(solver.worldPosition('LeftUpLeg'))
    .normalize();
  const forward = new THREE.Vector3(0, 1, 0).cross(lateral).normalize();
  const delta = point.clone().sub(hips);
  return { forward: delta.dot(forward), lateral: delta.dot(lateral), height: point.y };
}

describe('curriculum: every step poses the real rig without breaking it', () => {
  it('has steps to check', () => {
    expect(allSteps.length).toBeGreaterThanOrEqual(18);
  });

  it('never produces a non-finite joint anywhere in any form', () => {
    const { solver } = setup();
    const bad: string[] = [];
    for (const step of allSteps) {
      for (let p = 0; p <= 1.0001; p += 0.05) {
        applyStudentPose(solver, studentPoseInputForStep(step, p));
        for (const [name, position] of Object.entries(jointsOfInterest(solver))) {
          if (!Number.isFinite(position.x + position.y + position.z)) {
            bad.push(`${step.stepNumber} ${name} @ ${p.toFixed(2)}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('keeps the pelvis upright and at standing height in every step', () => {
    const { solver } = setup();
    for (const step of allSteps) {
      for (let p = 0; p <= 1.0001; p += 0.1) {
        applyStudentPose(solver, studentPoseInputForStep(step, p));
        const hips = solver.worldPosition('Hips');
        // Drop comes from the stance; a pelvis through the floor or above the
        // character's own head height means the pose has collapsed.
        expect(hips.y).toBeGreaterThan(0.6);
        expect(hips.y).toBeLessThan(1.0);
        const head = solver.worldPosition('Head');
        expect(head.y).toBeGreaterThan(hips.y + 0.2);
      }
    }
  });

  it('never drives a joint below the mat', () => {
    const { solver } = setup();
    const offenders: string[] = [];
    for (const step of allSteps) {
      for (let p = 0; p <= 1.0001; p += 0.05) {
        applyStudentPose(solver, studentPoseInputForStep(step, p));
        const joints = jointsOfInterest(solver);
        // The ankle sits 0.097 above the floor in the bind pose; none of the
        // tracked joints may sink more than a couple of centimetres below it.
        for (const name of ['LeftFoot', 'RightFoot', 'LeftHand', 'RightHand']) {
          if (joints[name].y < ANKLE_HEIGHT - 0.02) {
            offenders.push(`${step.stepNumber} ${name} @ ${p.toFixed(2)} = ${joints[name].y.toFixed(3)}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('points the kicking leg forward at the moment of impact', () => {
    const kicks = allSteps.filter((step) => step.actionType === 'kick');
    expect(kicks.length).toBeGreaterThan(0);

    const { solver } = setup();
    for (const step of kicks) {
      const isCombo =
        step.techniqueId === 'front_kick_double_punch' ||
        step.techniqueId === 'front_kick_low_block_punch';
      const input = studentPoseInputForStep(step, isCombo ? 0.4 : 0.62); // snap peak
      applyStudentPose(solver, input);
      const kicking = input.techniqueSide === 'left' ? 'Left' : 'Right';
      const ankle = bodyFrame(solver, solver.worldPosition(`${kicking}Foot`));
      const knee = bodyFrame(solver, solver.worldPosition(`${kicking}Leg`));

      // Reported bug: the kicking foot pointed backwards. It must be well in
      // front of the hips, above waist height, and the knee must lead it —
      // never falling behind the hip.
      expect(ankle.forward).toBeGreaterThan(0.3);
      expect(ankle.height).toBeGreaterThan(0.8);
      expect(knee.forward).toBeGreaterThan(0);
      expect(knee.height).toBeGreaterThan(solver.worldPosition('Hips').y - 0.15);
      // The toes lead the kick forward, not down or backwards.
      const toe = bodyFrame(solver, solver.worldPosition(`${kicking}ToeBase`));
      expect(toe.forward).toBeGreaterThan(ankle.forward);
    }
  });

  it('points the punching fist forward, on the centre line, at every punch step', () => {
    const { solver } = setup();
    for (const step of allSteps.filter((s) => s.actionType === 'punch')) {
      applyStudentPose(solver, studentPoseInputForStep(step, 1));
      const input = studentPoseInputForStep(step, 1);
      const handWorld = solver.worldPosition(`${cap(input.techniqueSide)}Hand`);
      if (step.stanceType === 'horse') {
        // Horseback Riding Stance Side Punch drives straight along the travel/attack line (+Z).
        const hips = solver.worldPosition('Hips');
        expect(handWorld.z - hips.z).toBeGreaterThan(0.35);
        expect(Math.abs(handWorld.x - hips.x)).toBeLessThan(0.28);
        expect(handWorld.y).toBeGreaterThan(1.0);
        expect(handWorld.y).toBeLessThan(1.45);
      } else {
        const fist = bodyFrame(solver, handWorld);
        // Reported bug: the punch pointed sideways/backwards. It must finish out
        // in front of the body, inside the shoulder line, at torso height.
        expect(fist.forward).toBeGreaterThan(0.25);
        expect(Math.abs(fist.lateral)).toBeLessThan(0.28);
        expect(fist.height).toBeGreaterThan(1.0);
        expect(fist.height).toBeLessThan(1.45);
      }
    }
  });

  it('gathers the whole body behind a kick step, including the follow-up punch', () => {
    const { solver } = setup();
    for (const step of allSteps.filter((s) => s.actionType === 'kick')) {
      // End of the step: the kicking foot is back on the mat and the follow-up
      // punch has landed (for double-punch & low-block-punch combos, the final
      // strike lands with the opposite/reverse hand).
      applyStudentPose(solver, studentPoseInputForStep(step, 1));
      const input = studentPoseInputForStep(step, 1);
      expect(solver.worldPosition(`${cap(input.techniqueSide)}Foot`).y).toBeCloseTo(ANKLE_HEIGHT, 2);
      const finishesOpposite =
        step.techniqueId === 'front_kick_double_punch' ||
        step.techniqueId === 'front_kick_low_block_punch';
      const finishSide = finishesOpposite
        ? input.techniqueSide === 'left'
          ? 'right'
          : 'left'
        : input.techniqueSide;
      const fist = bodyFrame(solver, solver.worldPosition(`${cap(finishSide)}Hand`));
      expect(fist.forward, `${step.englishTitle} final ${finishSide} fist`).toBeGreaterThan(0.2);
    }
  });

  it('reads the lead foot and the technique side from the step data', () => {
    const taegeuk1 = FORMS_CATALOG.find((f) => f.id === 'taegeuk-1')!.steps;
    const kicho1 = FORMS_CATALOG.find((f) => f.id === 'kicho-1')!.steps;
    const byNumber = (steps: PoomsaeStep[], n: number) =>
      steps.find((s) => s.stepNumber === n && s.actionType !== undefined)!;

    // Taegeuk Il Jang (Official Kukkiwon 18 movements + Jumbi):
    // Walking stances on lateral bars (1–4, 7–10, 13–16), Front stances on center
    // spine (5–6, 11–12, 17–18), opposite-arm Inside Middle Blocks on 7 & 9 and
    // Reverse Punches on 6, 8, 10, 12, Front Kicks on 14 & 16, and Kihap on 18.
    expect(taegeuk1).toHaveLength(19);
    expect(
      taegeuk1.filter((s) => s.stanceType === 'walking').map((s) => s.stepNumber)
    ).toEqual([1, 2, 3, 4, 7, 8, 9, 10, 13, 14, 15, 16]);
    expect(
      taegeuk1.filter((s) => s.stanceType === 'front').map((s) => s.stepNumber)
    ).toEqual([5, 6, 11, 12, 17, 18]);
    expect(
      taegeuk1.filter((s) => s.actionType === 'kick').map((s) => s.stepNumber)
    ).toEqual([14, 16]);
    expect(taegeuk1.filter((s) => s.kiahp).map((s) => s.stepNumber)).toEqual([18]);

    // Step 6 & 12: reverse punches in front stance.
    const reverse = byNumber(taegeuk1, 6);
    expect(reverse.stanceEnglish).toMatch(/left/i);
    const reverseInput = studentPoseInputForStep(reverse, 1);
    expect(reverseInput.techniqueSide).toBe('right');
    expect(reverseInput.stanceLead).toBe('left');
    expect(reverseInput.stanceKind).toBe('front');

    const reverse12 = studentPoseInputForStep(byNumber(taegeuk1, 12), 1);
    expect(reverse12.stanceLead).toBe('right');
    expect(reverse12.techniqueSide).toBe('left');
    expect(reverse12.stanceKind).toBe('front');

    // Steps 7–10: opposite-arm Inside Middle Blocks and Reverse Middle Punches.
    const expectedMidBar: Array<[number, 'left' | 'right', 'left' | 'right', 'block' | 'punch']> = [
      [7, 'right', 'left', 'block'],
      [8, 'left', 'right', 'punch'],
      [9, 'left', 'right', 'block'],
      [10, 'right', 'left', 'punch'],
    ];
    for (const [stepNum, stanceLead, techniqueSide, actionType] of expectedMidBar) {
      const inp = studentPoseInputForStep(byNumber(taegeuk1, stepNum), 1);
      expect(inp.stanceKind, `taegeuk-1 step ${stepNum} stance`).toBe('walking');
      expect(inp.stanceLead, `taegeuk-1 step ${stepNum} stanceLead`).toBe(stanceLead);
      expect(inp.techniqueSide, `taegeuk-1 step ${stepNum} techniqueSide`).toBe(techniqueSide);
      expect(inp.actionType, `taegeuk-1 step ${stepNum} actionType`).toBe(actionType);
    }

    // Taegeuk Ee Jang (Official Kukkiwon 18 movements + Jumbi):
    const taegeuk2 = FORMS_CATALOG.find((f) => f.id === 'taegeuk-2')!.steps;
    expect(taegeuk2).toHaveLength(19);
    expect(
      taegeuk2.filter((s) => s.stanceType === 'front').map((s) => s.stepNumber)
    ).toEqual([2, 4, 8, 10]);
    expect(
      taegeuk2.filter((s) => s.stanceType === 'walking').map((s) => s.stepNumber)
    ).toEqual([1, 3, 5, 6, 7, 9, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect(
      taegeuk2.filter((s) => s.techniqueId === 'middle_outside_in_block').map((s) => s.stepNumber)
    ).toEqual([5, 6, 13, 14]);
    expect(
      taegeuk2.filter((s) => s.techniqueId === 'high_block').map((s) => s.stepNumber)
    ).toEqual([11, 12]);
    expect(
      taegeuk2.filter((s) => s.techniqueId === 'front_kick_high_punch').map((s) => s.stepNumber)
    ).toEqual([8, 10]);
    expect(
      taegeuk2.filter((s) => s.techniqueId === 'front_kick_middle_punch').map((s) => s.stepNumber)
    ).toEqual([16, 17, 18]);
    expect(taegeuk2.filter((s) => s.kiahp).map((s) => s.stepNumber)).toEqual([18]);
    expect(taegeuk2[13].turnDeltaDeg).toBe(270);
    // Opposite-arm outside-to-inside blocks on 5, 6, 13, 14:
    for (const [stepNum, stanceLead, techniqueSide] of [
      [5, 'left', 'right'],
      [6, 'right', 'left'],
      [13, 'left', 'right'],
      [14, 'right', 'left'],
    ] as const) {
      const inp = studentPoseInputForStep(byNumber(taegeuk2, stepNum), 1);
      expect(inp.stanceLead, `taegeuk-2 step ${stepNum} stanceLead`).toBe(stanceLead);
      expect(inp.techniqueSide, `taegeuk-2 step ${stepNum} techniqueSide`).toBe(techniqueSide);
    }

    // All 12 forms in the catalog (Kicho 1–3, Taegeuk 1–8, Koryo) are active and complete.
    expect(FORMS_CATALOG).toHaveLength(12);
    for (const form of FORMS_CATALOG) {
      expect(form.steps.length, `${form.id} step count`).toBe(form.totalSteps);
      expect(form.steps[0].stepNumber, `${form.id} starts at step 0`).toBe(0);
    }
    const kihapsOf = (id: string) =>
      FORMS_CATALOG.find((f) => f.id === id)!.steps.filter((s) => s.kiahp).map((s) => s.stepNumber);
    expect(kihapsOf('taegeuk-3')).toEqual([20]);

    // Taegeuk Sam Jang (Official Kukkiwon 20 movements + Jumbi):
    const taegeuk3 = FORMS_CATALOG.find((f) => f.id === 'taegeuk-3')!.steps;
    expect(taegeuk3).toHaveLength(21);
    expect(
      taegeuk3.filter((s) => s.techniqueId === 'front_kick_double_punch').map((s) => s.stepNumber)
    ).toEqual([2, 4, 14, 16]);
    expect(
      taegeuk3.filter((s) => s.techniqueId === 'knifehand_neck_strike').map((s) => s.stepNumber)
    ).toEqual([5, 6]);
    expect(
      taegeuk3.filter((s) => s.techniqueId === 'knifehand_middle_block').map((s) => s.stepNumber)
    ).toEqual([7, 9]);
    expect(
      taegeuk3.filter((s) => s.techniqueId === 'low_block_middle_punch').map((s) => s.stepNumber)
    ).toEqual([17, 18]);
    expect(
      taegeuk3.filter((s) => s.techniqueId === 'front_kick_low_block_punch').map((s) => s.stepNumber)
    ).toEqual([19, 20]);
    expect(kihapsOf('taegeuk-4')).toEqual([20]);
    expect(kihapsOf('taegeuk-5')).toEqual([20]);
    expect(kihapsOf('taegeuk-6')).toEqual([13]);
    expect(kihapsOf('taegeuk-7')).toEqual([25]);
    expect(kihapsOf('taegeuk-8')).toEqual([3, 20]);
    expect(kihapsOf('koryo')).toEqual([11, 30]);

    // Kicho Il Bu: Jumbi + 20 all-forward-stance movements, with Kihap on steps 8 & 16.
    expect(kicho1).toHaveLength(21);
    expect(kicho1.slice(1).every((s) => s.stanceType === 'front')).toBe(true);
    expect(kicho1.filter((s) => s.kiahp).map((s) => s.stepNumber)).toEqual([8, 16]);

    const lowBlock = byNumber(kicho1, 1);
    const lowInput = studentPoseInputForStep(lowBlock, 1);
    expect(lowInput.techniqueSide).toBe('left');
    expect(lowInput.stanceLead).toBe('left');
    expect(lowInput.blockHeight).toBe('low');
    expect(lowInput.stanceKind).toBe('front');

    // Kicho Ee Bu: Jumbi + 20 all-forward-stance movements with Center High Blocks
    // (6–8, 14–16), Side-bar High Punches (2, 4, 10, 12, 18, 20), Low Block turns,
    // and Kihap on steps 8 & 16.
    const kicho2 = FORMS_CATALOG.find((f) => f.id === 'kicho-2')!.steps;
    expect(kicho2).toHaveLength(21);
    expect(kicho2.slice(1).every((s) => s.stanceType === 'front')).toBe(true);
    expect(kicho2.filter((s) => s.kiahp).map((s) => s.stepNumber)).toEqual([8, 16]);
    expect(
      kicho2.filter((s) => s.actionType === 'block' && s.targetArea === 'high').map((s) => s.stepNumber)
    ).toEqual([6, 7, 8, 14, 15, 16]);
    expect(
      kicho2.filter((s) => s.actionType === 'punch' && s.targetArea === 'high').map((s) => s.stepNumber)
    ).toEqual([2, 4, 10, 12, 18, 20]);
    expect(
      kicho2.filter((s) => s.actionType === 'block' && s.targetArea === 'low').map((s) => s.stepNumber)
    ).toEqual([1, 3, 5, 9, 11, 13, 17, 19]);

    // Kicho Sam Bu: Jumbi + 20 steps with Back Stances on turns, Horseback Riding
    // Stances with Middle Side Punches on the center line (6–8, 14–16), and Forward
    // Stances on side-bar punches & center low blocks.
    const kicho3 = FORMS_CATALOG.find((f) => f.id === 'kicho-3')!.steps;
    expect(kicho3).toHaveLength(21);
    expect(kicho3.filter((s) => s.kiahp).map((s) => s.stepNumber)).toEqual([8, 16]);
    expect(
      kicho3.filter((s) => s.stanceType === 'back').map((s) => s.stepNumber)
    ).toEqual([1, 3, 9, 11, 17, 19]);
    expect(
      kicho3.filter((s) => s.stanceType === 'horse').map((s) => s.stepNumber)
    ).toEqual([6, 7, 8, 14, 15, 16]);
    expect(
      kicho3.filter((s) => s.stanceType === 'horse' && s.actionType === 'punch').map((s) => s.stepNumber)
    ).toEqual([6, 7, 8, 14, 15, 16]);
    expect(
      kicho3.filter((s) => s.stanceType === 'front').map((s) => s.stepNumber)
    ).toEqual([2, 4, 5, 10, 12, 13, 18, 20]);
  });
});

function cap(side: 'left' | 'right'): string {
  return side === 'left' ? 'Left' : 'Right';
}

describe('curriculum: poses survive the root group transform the app applies', () => {
  /**
   * AvatarMartialArtist positions the root group on the mat and yaws it to the
   * step's heading every frame, lerping between steps. The pose solver converts
   * body-space targets through that matrix, so a mistake there would show up as
   * feet floating or a kick firing sideways. Check a turned, moved root.
   */
  it('keeps feet planted and the kick facing the body heading from any mark', () => {
    const rig = loadSenseiRig();
    // Step 14's own floor mark and heading, plus a turn to make the heading
    // non-trivial (the same yaw the lerp produces a few frames after a turn).
    const kickStep = allSteps.find((s) => s.actionType === 'kick')!;
    rig.root.position.set(kickStep.floorPosition[0] * 0.75, 0, kickStep.floorPosition[1] * 0.75);
    rig.root.rotation.y = THREE.MathUtils.degToRad(kickStep.bodyRotationY) + 0.4;
    const solver = new PoseSolver(rig.root);

    const input = studentPoseInputForStep(kickStep, 0);
    const kicking = cap(input.techniqueSide);

    // Both feet start on the mat, wherever the root group has moved to.
    applyStudentPose(solver, studentPoseInputForStep(kickStep, 0));
    expect(solver.worldPosition('LeftFoot').y).toBeCloseTo(ANKLE_HEIGHT, 2);
    expect(solver.worldPosition('RightFoot').y).toBeCloseTo(ANKLE_HEIGHT, 2);

    // At the snap the kicking foot is out in front of the body's own facing,
    // measured in world space against the turned root — not just in body space.
    applyStudentPose(solver, studentPoseInputForStep(kickStep, 0.62));
    const hips = solver.worldPosition('Hips');
    const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP_AXIS, rig.root.rotation.y);
    const ankle = solver.worldPosition(`${kicking}Foot`);
    expect(ankle.clone().sub(hips).dot(forward)).toBeGreaterThan(0.3);
    expect(ankle.y).toBeGreaterThan(0.8);
    expect(solver.worldPosition(cap(input.stanceLead === 'left' ? 'right' : 'left') + 'Foot').y).toBeCloseTo(
      ANKLE_HEIGHT,
      2
    );
  });
});

describe('curriculum: stance mapping', () => {
  it('maps every stance kind the data uses to something holdable', () => {
    const kinds = new Set(allSteps.map((step) => stanceKindForStep(step)));
    expect(
      [...kinds].every((k) =>
        ['walking', 'front', 'back', 'horse', 'tiger', 'closed', 'cross', 'parallel'].includes(k)
      )
    ).toBe(true);
  });
});
