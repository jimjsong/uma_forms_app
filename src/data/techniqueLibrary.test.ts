import { describe, it, expect } from 'vitest';
import { FORMS_CATALOG, KICHO_IL_BU, KICHO_EE_BU, KICHO_SAM_BU, TAEGEUK_IL_JANG } from './poomsaeData';
import { STANCE_LIBRARY, TECHNIQUE_LIBRARY } from './techniqueLibrary';
import { studentPoseInputForStep } from '../animation/stepPose';
import { blockTargets } from '../animation/studentPose';

describe('shared stance & technique library (single source of truth)', () => {
  it('populates explicit stanceType, stanceLead, techniqueId, and techniqueSide on every active step', () => {
    const activeForms = FORMS_CATALOG.filter((f) => f.steps.length > 0);
    expect(activeForms.length).toBeGreaterThanOrEqual(4);

    for (const form of activeForms) {
      for (const step of form.steps) {
        expect(STANCE_LIBRARY[step.stanceType], `${form.id} step ${step.stepNumber} stance`).toBeDefined();
        expect(step.techniqueId, `${form.id} step ${step.stepNumber} techniqueId`).toBeDefined();
        expect(TECHNIQUE_LIBRARY[step.techniqueId!], `${form.id} step ${step.stepNumber} technique`).toBeDefined();
        expect(step.stanceLead, `${form.id} step ${step.stepNumber} stanceLead`).toBeDefined();
        expect(step.techniqueSide, `${form.id} step ${step.stepNumber} techniqueSide`).toBeDefined();
        expect(step.weightDistribution).toEqual(STANCE_LIBRARY[step.stanceType].weightDistribution);
      }
    }
  });

  it('uses identical stance terminology, weights, and technique guidance across Kicho and Taegeuk forms', () => {
    // Left Forward Stance + Left Low Block in Kicho 1 (Step 1) and Taegeuk 1 (Step 5)
    const kichoLow = KICHO_IL_BU.steps[1];
    const taegeukLow = TAEGEUK_IL_JANG.steps[5];
    expect(taegeukLow.stanceEnglish).toBe(kichoLow.stanceEnglish);
    expect(taegeukLow.stanceKorean).toBe(kichoLow.stanceKorean);
    expect(taegeukLow.weightDistribution).toEqual(kichoLow.weightDistribution);
    expect(taegeukLow.techniqueId).toBe(kichoLow.techniqueId);
    expect(taegeukLow.chamberCue).toBe(kichoLow.chamberCue);

    // High Block in Kicho 2 (Step 7) and Taegeuk 1 (Step 13) share the same technique definition
    const kichoHigh = KICHO_EE_BU.steps[7];
    const taegeukHigh = TAEGEUK_IL_JANG.steps[13];
    expect(taegeukHigh.techniqueId).toBe('high_block');
    expect(kichoHigh.techniqueId).toBe('high_block');
    expect(taegeukHigh.chamberCue).toBe(kichoHigh.chamberCue);
  });

  it('dispatches distinct middle blocks unambiguously by techniqueId without stance heuristics', () => {
    // Taegeuk 1 Step 7 uses outside-to-inside middle block; Kicho 3 Step 1 uses inside-to-outside middle block.
    const taegeukStep7 = studentPoseInputForStep(TAEGEUK_IL_JANG.steps[7], 1);
    const kicho3Step1 = studentPoseInputForStep(KICHO_SAM_BU.steps[1], 1);
    expect(taegeukStep7.techniqueId).toBe('middle_outside_in_block');
    expect(kicho3Step1.techniqueId).toBe('middle_inside_out_block');

    // Even at identical pelvisDrop, the two technique IDs produce their own distinct chamber & finish targets.
    const outIn = blockTargets('middle', 'left', 0.05, 'middle_outside_in_block');
    const inOut = blockTargets('middle', 'left', 0.05, 'middle_inside_out_block');
    expect(outIn.chamber.wrist[0]).toBeGreaterThan(0.3); // chambers outside on left (+X)
    expect(inOut.chamber.wrist[0]).toBeLessThan(0.05);   // chambers inside across torso
    expect(outIn.finish.wrist[0]).toBeLessThan(0.08);    // finishes on centerline
    expect(inOut.finish.wrist[0]).toBeGreaterThan(0.12); // finishes out in front of shoulder
  });
});
