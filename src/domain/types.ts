/**
 * UMA Core Domain Specification — Versioned Movement and Martial Arts Model.
 * 
 * Rules:
 * 1. Pure serialized data: no Three.js classes (no THREE.Vector3, THREE.Quaternion).
 * 2. Units: Distances in meters, time in seconds, angles in degrees (or radians where specified).
 * 3. Quaternion format: standard 4-tuple [x, y, z, w].
 * 4. Coordinate system: +Y up, +Z forward (character heading 0°), +X lateral right.
 * 5. Explicit typing: Stance lead foot and acting limb side are decoupled and strongly typed.
 */

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number]; // [x, y, z, w]

export type LimbSide = 'left' | 'right' | 'neutral';
export type ActingLimb = 'left_arm' | 'right_arm' | 'left_leg' | 'right_leg' | 'both_arms' | 'none';
export type TargetLevel = 'arae' | 'momtong' | 'olgul'; // Low, Middle, High
export type ReviewStatus = 'draft' | 'needsReview' | 'approved';
export type TurnDirection = 'clockwise' | 'counter_clockwise' | 'shortest';

export interface HandShape {
  id: string;
  version: number;
  name: string;
  koreanName: string;
  description: string;
  // Local finger rotation Euler offsets [rotX, rotY, rotZ] in radians per joint
  fingerJointRotations: Record<string, Vec3>;
}

export interface Stance {
  id: string;
  version: number;
  name: string;
  koreanName: string;
  leadFoot: LimbSide;
  footSpacingMeters: {
    lateral: number;
    forward: number;
  };
  footOrientationDeg: {
    left: number;
    right: number;
  };
  weightDistributionRatio: {
    lead: number;
    rear: number;
  };
  pelvisHeightOffsetMeters: number;
  expectedSupportContacts: {
    leftFoot: boolean;
    rightFoot: boolean;
  };
}

export interface Technique {
  id: string;
  version: number;
  name: string;
  koreanName: string;
  category: 'strike' | 'block' | 'kick' | 'chamber' | 'ready';
  actingLimb: ActingLimb;
  targetLevel: TargetLevel;
  description: string;
}

export interface Pose {
  id: string;
  version: number;
  rigVersion: string;
  stanceId: string;
  techniqueId: string;
  techniqueSide: LimbSide;
  stanceLead: LimbSide;
  leftHandShapeId: string;
  rightHandShapeId: string;
  pelvisPosition: Vec3;
  // Resolved bone rotations: boneName -> quaternion [x, y, z, w]
  boneRotations: Record<string, Quat>;
  // Optional movement-specific geometric overrides
  overrides?: Record<string, Quat>;
  reviewStatus: ReviewStatus;
  reviewerNotes?: string;
}

export interface TransitionPhase {
  name: string;
  normalizedStart: number; // 0.0 to 1.0
  normalizedEnd: number;   // 0.0 to 1.0
  description?: string;
}

export interface Transition {
  id: string;
  version: number;
  startPoseId: string;
  endPoseId: string;
  durationSeconds: number;
  phases: TransitionPhase[];
  footContacts: {
    leftFootSupport: [number, number];  // [normalizedStart, normalizedEnd]
    rightFootSupport: [number, number]; // [normalizedStart, normalizedEnd]
  };
  rootPath: {
    start: Vec3;
    end: Vec3;
    headingStartDeg: number;
    headingEndDeg: number;
    turnDirection: TurnDirection;
  };
  // Calibrated intermediate keyframes for non-linear chamber/execution/recovery
  keyframes?: Array<{
    normalizedTime: number; // 0.0 to 1.0
    boneRotations: Record<string, Quat>;
    pelvisPosition?: Vec3;
  }>;
}

export interface Movement {
  id: string;
  orderIndex: number;
  displayTitle: string;
  koreanTitle: string;
  techniqueSide: LimbSide;
  stanceLead: LimbSide;
  startPoseId: string;
  endPoseId: string;
  transitionId: string;
  keyTeachingCues: string[];
  reviewStatus: ReviewStatus;
  reviewedBy?: string;
  reviewDate?: string;
}

export interface Form {
  id: string;
  schemaVersion: string;
  name: string;
  koreanName: string;
  trigram: string;
  beltLevel: string;
  authoritativeSource: string;
  reviewStatus: ReviewStatus;
  movements: Movement[];
}
