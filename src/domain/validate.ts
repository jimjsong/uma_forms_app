import type { Form, Pose, Transition, Stance, HandShape } from './types';

export interface ValidationError {
  entity: string;
  id: string;
  field: string;
  message: string;
}

export interface ValidationContext {
  stances?: Map<string, Stance>;
  handShapes?: Map<string, HandShape>;
  poses?: Map<string, Pose>;
  transitions?: Map<string, Transition>;
  expectedRigVersion?: string;
}

/**
 * Validates a 4D Quaternion for finite numbers and approximate unit length.
 */
export function isValidQuaternion(q: unknown): boolean {
  if (!Array.isArray(q) || q.length !== 4) return false;
  const [x, y, z, w] = q;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(w)) {
    return false;
  }
  const lengthSq = x * x + y * y + z * z + w * w;
  // Allow small numerical tolerance around unit quaternion norm
  return Math.abs(lengthSq - 1.0) < 0.05;
}

/**
 * Validates a 3D Vector for finite numbers.
 */
export function isValidVec3(v: unknown): boolean {
  if (!Array.isArray(v) || v.length !== 3) return false;
  const [x, y, z] = v;
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);
}

/**
 * Validates a Pose definition and its referenced stances/hand shapes.
 */
export function validatePose(pose: Pose, context: ValidationContext = {}): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!pose.id || typeof pose.id !== 'string' || pose.id.trim() === '') {
    errors.push({ entity: 'Pose', id: pose.id || 'unknown', field: 'id', message: 'Pose ID cannot be empty' });
  }

  if (context.expectedRigVersion && pose.rigVersion !== context.expectedRigVersion) {
    errors.push({
      entity: 'Pose',
      id: pose.id,
      field: 'rigVersion',
      message: `Incompatible rig version: expected "${context.expectedRigVersion}", got "${pose.rigVersion}"`,
    });
  }

  if (!isValidVec3(pose.pelvisPosition)) {
    errors.push({
      entity: 'Pose',
      id: pose.id,
      field: 'pelvisPosition',
      message: 'Pelvis position must be a finite 3-tuple [x, y, z]',
    });
  }

  // Check referenced stance
  if (context.stances && !context.stances.has(pose.stanceId)) {
    errors.push({
      entity: 'Pose',
      id: pose.id,
      field: 'stanceId',
      message: `Unresolved stance reference "${pose.stanceId}"`,
    });
  }

  // Check referenced hand shapes
  if (context.handShapes) {
    if (!context.handShapes.has(pose.leftHandShapeId)) {
      errors.push({
        entity: 'Pose',
        id: pose.id,
        field: 'leftHandShapeId',
        message: `Unresolved left hand shape reference "${pose.leftHandShapeId}"`,
      });
    }
    if (!context.handShapes.has(pose.rightHandShapeId)) {
      errors.push({
        entity: 'Pose',
        id: pose.id,
        field: 'rightHandShapeId',
        message: `Unresolved right hand shape reference "${pose.rightHandShapeId}"`,
      });
    }
  }

  // Check bone rotations
  for (const [boneName, quat] of Object.entries(pose.boneRotations || {})) {
    if (!isValidQuaternion(quat)) {
      errors.push({
        entity: 'Pose',
        id: pose.id,
        field: `boneRotations.${boneName}`,
        message: `Invalid or non-unit quaternion on bone "${boneName}"`,
      });
    }
  }

  // Check overrides
  for (const [boneName, quat] of Object.entries(pose.overrides || {})) {
    if (!isValidQuaternion(quat)) {
      errors.push({
        entity: 'Pose',
        id: pose.id,
        field: `overrides.${boneName}`,
        message: `Invalid or non-unit quaternion override on bone "${boneName}"`,
      });
    }
  }

  return errors;
}

/**
 * Validates a Transition definition.
 */
export function validateTransition(transition: Transition, context: ValidationContext = {}): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!transition.id || typeof transition.id !== 'string') {
    errors.push({ entity: 'Transition', id: transition.id || 'unknown', field: 'id', message: 'Transition ID is required' });
  }

  if (!Number.isFinite(transition.durationSeconds) || transition.durationSeconds <= 0) {
    errors.push({
      entity: 'Transition',
      id: transition.id,
      field: 'durationSeconds',
      message: `Duration must be a positive finite number in seconds, got ${transition.durationSeconds}`,
    });
  }

  // Validate referenced start and end poses
  if (context.poses) {
    if (!context.poses.has(transition.startPoseId)) {
      errors.push({
        entity: 'Transition',
        id: transition.id,
        field: 'startPoseId',
        message: `Unresolved start pose reference "${transition.startPoseId}"`,
      });
    }
    if (!context.poses.has(transition.endPoseId)) {
      errors.push({
        entity: 'Transition',
        id: transition.id,
        field: 'endPoseId',
        message: `Unresolved end pose reference "${transition.endPoseId}"`,
      });
    }
  }

  // Validate root path
  if (!isValidVec3(transition.rootPath.start)) {
    errors.push({
      entity: 'Transition',
      id: transition.id,
      field: 'rootPath.start',
      message: 'Root path start must be a finite [x, y, z] coordinate',
    });
  }
  if (!isValidVec3(transition.rootPath.end)) {
    errors.push({
      entity: 'Transition',
      id: transition.id,
      field: 'rootPath.end',
      message: 'Root path end must be a finite [x, y, z] coordinate',
    });
  }

  // Validate phases
  if (transition.phases && transition.phases.length > 0) {
    for (let i = 0; i < transition.phases.length; i++) {
      const phase = transition.phases[i];
      if (phase.normalizedStart < 0 || phase.normalizedEnd > 1.0 || phase.normalizedStart > phase.normalizedEnd) {
        errors.push({
          entity: 'Transition',
          id: transition.id,
          field: `phases[${i}]`,
          message: `Phase "${phase.name}" has invalid range [${phase.normalizedStart}, ${phase.normalizedEnd}]`,
        });
      }
    }
  }

  return errors;
}

/**
 * Validates a full Form, checking sequential continuity and empty availability.
 */
export function validateForm(form: Form, context: ValidationContext = {}): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!form.id || form.id.trim() === '') {
    errors.push({ entity: 'Form', id: form.id || 'unknown', field: 'id', message: 'Form ID cannot be empty' });
  }

  // Form availability marked ready with empty movements is forbidden
  if (form.reviewStatus === 'approved' && (!form.movements || form.movements.length === 0)) {
    errors.push({
      entity: 'Form',
      id: form.id,
      field: 'movements',
      message: 'Form cannot be marked approved/ready with empty movements list',
    });
  }

  const seenMovementIds = new Set<string>();
  let prevEndPoseId: string | null = null;

  for (let i = 0; i < (form.movements || []).length; i++) {
    const mov = form.movements[i];

    // Check duplicate movement IDs
    if (seenMovementIds.has(mov.id)) {
      errors.push({
        entity: 'Movement',
        id: mov.id,
        field: 'id',
        message: `Duplicate movement ID "${mov.id}" detected at step index ${i}`,
      });
    }
    seenMovementIds.add(mov.id);

    // Check pose references
    if (context.poses) {
      if (!context.poses.has(mov.startPoseId)) {
        errors.push({
          entity: 'Movement',
          id: mov.id,
          field: 'startPoseId',
          message: `Unresolved start pose "${mov.startPoseId}"`,
        });
      }
      if (!context.poses.has(mov.endPoseId)) {
        errors.push({
          entity: 'Movement',
          id: mov.id,
          field: 'endPoseId',
          message: `Unresolved end pose "${mov.endPoseId}"`,
        });
      }
    }

    // Check transition reference
    if (context.transitions && !context.transitions.has(mov.transitionId)) {
      errors.push({
        entity: 'Movement',
        id: mov.id,
        field: 'transitionId',
        message: `Unresolved transition "${mov.transitionId}"`,
      });
    }

    // Check cross-step continuity
    if (prevEndPoseId !== null && mov.startPoseId !== prevEndPoseId) {
      errors.push({
        entity: 'Movement',
        id: mov.id,
        field: 'startPoseId',
        message: `Discontinuous movement start: movement ${i} starts at "${mov.startPoseId}", but preceding movement ended at "${prevEndPoseId}"`,
      });
    }
    prevEndPoseId = mov.endPoseId;
  }

  return errors;
}
