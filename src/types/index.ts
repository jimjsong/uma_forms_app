export type CameraPreset = 'front' | 'side-left' | 'side-right' | 'top' | 'free';

export type BeltColor = 'white' | 'yellow' | 'green' | 'blue' | 'red' | 'black';

export type TargetArea = 'low' | 'middle' | 'high';

/**
 * One keyframe of a technique: a set of bone rotations (radians, local) that are
 * composed ON TOP of the glTF bind pose, plus optional root position/rotation.
 * A PoomsaeStep's motion is: rest pose -> chamber keyframe -> execution keyframe.
 */
export interface PoseKeyframe {
  // boneName -> [x, y, z] local euler rotations (radians), applied after resetting to bind pose
  bones: Record<string, [number, number, number]>;
  // Optional root overrides (relative to model root at floor level)
  rootPosition?: [number, number, number]; // meters
  rootRotationY?: number; // radians
}

export interface PoomsaeStep {
  stepNumber: number;
  koreanTitle: string;
  englishTitle: string;
  stanceKorean: string;
  stanceEnglish: string;
  weightDistribution: {
    frontPercent: number;
    rearPercent: number;
  };
  techniqueKorean: string;
  techniqueEnglish: string;
  targetArea: TargetArea;
  chamberCue: string;
  executionCue: string;
  kiahp: boolean;
  startTime: number;
  endTime: number;
  // Floor movement delta from previous step: [dx, dz] in meters, and rotation angle in degrees
  floorPosition: [number, number]; // [x, z] coordinates relative to starting mark
  bodyRotationY: number; // in radians or degrees
  stanceType: 'walking' | 'front' | 'back' | 'tiger' | 'ready' | 'charyeot';
  actionType: 'block' | 'punch' | 'kick' | 'strike' | 'ready';
  // Hand-authored pose keyframes (Editor Mode). When absent, procedural kinematics are used.
  chamberPose?: PoseKeyframe;
  executionPose?: PoseKeyframe;
}

export interface Poomsae {
  id: string;
  name: string;
  koreanName: string;
  meaning: string;
  beltLevel: string;
  trigram: string; // Trigram symbol e.g. ☰
  totalSteps: number;
  steps: PoomsaeStep[];
}
