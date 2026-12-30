export type CameraPreset = 'front' | 'side-left' | 'side-right' | 'top' | 'free';

export type BeltColor = 'white' | 'yellow' | 'green' | 'blue' | 'red' | 'black';

export type TargetArea = 'low' | 'middle' | 'high';

export type Side = 'left' | 'right';

export type StanceId = 'walking' | 'front' | 'back' | 'horse' | 'tiger' | 'ready' | 'charyeot';

/**
 * Canonical technique identifiers shared across all forms (Kicho 1–3, Taegeuk 1–8,
 * and Black Belt forms). Every form step references one of these IDs so 3D pose
 * geometry, terminology, and coaching cues come from a single source of truth.
 */
export type TechniqueId =
  | 'ready'
  | 'low_block'
  | 'middle_outside_in_block'
  | 'middle_inside_out_block'
  | 'high_block'
  | 'middle_punch'
  | 'high_punch'
  | 'middle_side_punch'
  | 'front_kick_middle_punch'
  | 'front_kick_high_punch';

/**
 * Per-step override of the shared stance geometry (see STANCES in
 * `animation/studentPose.ts`). Used when one movement of the form holds a stance
 * a little differently from the others that share its kind — a separate stance
 * kind would duplicate every field that is the same.
 */
export interface StanceOverride {
  /** Ankle positions in body coordinates for the lead and rear foot. */
  leadZ?: number;
  rearZ?: number;
  leadX?: number;
  rearX?: number;
  /** How far the pelvis sinks, in metres. */
  pelvisDrop?: number;
  leadToeOutDeg?: number;
  rearToeOutDeg?: number;
  /** Shoulder line rotation into the technique (half-facing stance). */
  torsoYawDeg?: number;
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
  /**
   * Optional signed yaw delta in degrees when advancing sequentially into this
   * step (e.g. `270` for a 270° counter-clockwise spin over the left shoulder,
   * `-180` for a 180° clockwise turn). Defaults to shortest angular path.
   */
  turnDeltaDeg?: number;
  stanceType: StanceId;
  /** Canonical lead leg side (`'neutral'` for symmetric ready/attention stances). */
  stanceLead?: Side | 'neutral';
  /** Optional tweak of this step's stance geometry, merged over the shared kind. */
  stanceOverride?: StanceOverride;
  actionType: 'block' | 'punch' | 'kick' | 'strike' | 'ready';
  /** Canonical technique ID from `TECHNIQUE_LIBRARY` (single source of truth). */
  techniqueId?: TechniqueId;
  /** Canonical active limb side (independent of `stanceLead`, e.g. reverse punch or opposite-arm block). */
  techniqueSide?: Side;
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
