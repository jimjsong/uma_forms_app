import { describe, it, expect } from 'vitest';
import { validatePose, validateTransition, validateForm } from './validate';
import { resolvePoseTransforms, interpolateResolvedPoses } from './resolvePose';
import {
  CANONICAL_POSES,
  CANONICAL_TRANSITIONS,
  SAMPLE_PROTOTYPE_FORM,
  CANONICAL_STANCES,
  CANONICAL_HAND_SHAPES,
} from '../data/canonical/canonicalData';
import type { Pose, Transition, Form, Quat } from './types';

describe('UMA Domain Movement Model & Validation', () => {
  const stancesMap = new Map(CANONICAL_STANCES.map((s) => [s.id, s]));
  const handShapesMap = new Map(CANONICAL_HAND_SHAPES.map((h) => [h.id, h]));
  const posesMap = new Map(Object.values(CANONICAL_POSES).map((p) => [p.id, p]));
  const transitionsMap = new Map(Object.values(CANONICAL_TRANSITIONS).map((t) => [t.id, t]));

  const validContext = {
    stances: stancesMap,
    handShapes: handShapesMap,
    poses: posesMap,
    transitions: transitionsMap,
    expectedRigVersion: 'mixamo-v1',
  };

  it('validates canonical poses without errors', () => {
    for (const pose of Object.values(CANONICAL_POSES)) {
      const errors = validatePose(pose, validContext);
      expect(errors).toEqual([]);
    }
  });

  it('validates canonical transitions without errors', () => {
    for (const trans of Object.values(CANONICAL_TRANSITIONS)) {
      const errors = validateTransition(trans, validContext);
      expect(errors).toEqual([]);
    }
  });

  it('validates sample prototype form without errors', () => {
    const errors = validateForm(SAMPLE_PROTOTYPE_FORM, validContext);
    expect(errors).toEqual([]);
  });

  it('rejects dangling pose references in transitions', () => {
    const brokenTransition: Transition = {
      ...CANONICAL_TRANSITIONS.trans_arae_to_punch,
      id: 'trans_broken',
      startPoseId: 'non_existent_pose_id',
    };

    const errors = validateTransition(brokenTransition, validContext);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].field).toBe('startPoseId');
    expect(errors[0].message).toContain('Unresolved start pose reference');
  });

  it('rejects invalid or non-unit quaternions', () => {
    const invalidPose: Pose = {
      ...CANONICAL_POSES.pose_joonbi,
      id: 'pose_invalid_quat',
      boneRotations: {
        LeftArm: [NaN, 0, 0, 1], // Non-finite NaN
      },
    };

    const errors = validatePose(invalidPose, validContext);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].field).toBe('boneRotations.LeftArm');
  });

  it('rejects negative or non-finite transition duration', () => {
    const invalidTrans: Transition = {
      ...CANONICAL_TRANSITIONS.trans_joonbi_to_arae,
      id: 'trans_neg_duration',
      durationSeconds: -1.0,
    };

    const errors = validateTransition(invalidTrans, validContext);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].field).toBe('durationSeconds');
  });

  it('rejects ready/approved form with empty movements', () => {
    const emptyForm: Form = {
      ...SAMPLE_PROTOTYPE_FORM,
      id: 'empty_approved_form',
      reviewStatus: 'approved',
      movements: [],
    };

    const errors = validateForm(emptyForm, validContext);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].field).toBe('movements');
    expect(errors[0].message).toContain('empty movements list');
  });

  it('rejects cross-step movement discontinuities', () => {
    const discontinuousForm: Form = {
      ...SAMPLE_PROTOTYPE_FORM,
      id: 'discontinuous_form',
      movements: [
        SAMPLE_PROTOTYPE_FORM.movements[0], // ends at 'pose_left_arae_makgi'
        {
          ...SAMPLE_PROTOTYPE_FORM.movements[1],
          startPoseId: 'pose_joonbi', // Discontinuous jump from pose_left_arae_makgi!
        },
      ],
    };

    const errors = validateForm(discontinuousForm, validContext);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].field).toBe('startPoseId');
    expect(errors[0].message).toContain('Discontinuous movement start');
  });

  it('supports decoupled sides: right punch with left stance lead', () => {
    const pose = CANONICAL_POSES.pose_left_stance_right_punch;
    // Decoupled typed fields
    expect(pose.techniqueSide).toBe('right');
    expect(pose.stanceLead).toBe('left');
    // Title translation or renaming does NOT change technique execution side
    const movement = SAMPLE_PROTOTYPE_FORM.movements[1];
    expect(movement.techniqueSide).toBe('right');
    expect(movement.stanceLead).toBe('left');
  });

  it('applies override precedence correctly: base -> pose override -> movement override', () => {
    const basePose: Pose = {
      ...CANONICAL_POSES.pose_joonbi,
      boneRotations: {
        LeftArm: [0, 0, 0, 1],
        RightArm: [0, 0, 0, 1],
      },
      overrides: {
        LeftArm: [0.1, 0, 0, 0.99] as Quat, // Pose-level override
      },
    };

    // 1. Without contextual override, pose-level override wins over base
    const res1 = resolvePoseTransforms(basePose);
    expect(res1.boneRotations.LeftArm).toEqual([0.1, 0, 0, 0.99]);
    expect(res1.boneRotations.RightArm).toEqual([0, 0, 0, 1]);

    // 2. With movement-specific contextual override, movement override wins
    const movementOverride = {
      LeftArm: [0.2, 0, 0, 0.98] as Quat,
    };
    const res2 = resolvePoseTransforms(basePose, movementOverride);
    expect(res2.boneRotations.LeftArm).toEqual([0.2, 0, 0, 0.98]);
  });

  it('interpolates rotations and positions deterministically', () => {
    const poseA = CANONICAL_POSES.pose_joonbi;
    const poseB = CANONICAL_POSES.pose_left_arae_makgi;

    const resA = resolvePoseTransforms(poseA);
    const resB = resolvePoseTransforms(poseB);

    // At t = 0, equals A
    const at0 = interpolateResolvedPoses(resA.boneRotations, resA.pelvisPosition, resB.boneRotations, resB.pelvisPosition, 0.0);
    expect(at0.pelvisPosition).toEqual(resA.pelvisPosition);

    // At t = 1, equals B
    const at1 = interpolateResolvedPoses(resA.boneRotations, resA.pelvisPosition, resB.boneRotations, resB.pelvisPosition, 1.0);
    expect(at1.pelvisPosition).toEqual(resB.pelvisPosition);

    // At t = 0.5, midpoint is deterministic
    const atHalf1 = interpolateResolvedPoses(resA.boneRotations, resA.pelvisPosition, resB.boneRotations, resB.pelvisPosition, 0.5);
    const atHalf2 = interpolateResolvedPoses(resA.boneRotations, resA.pelvisPosition, resB.boneRotations, resB.pelvisPosition, 0.5);
    expect(atHalf1).toEqual(atHalf2);
  });
});
