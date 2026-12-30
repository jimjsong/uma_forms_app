import type { PoomsaeStep, Side, StanceId, StanceOverride, TargetArea, TechniqueId } from '../types';

/**
 * Single Source of Truth for Taekwondo Stances and Techniques.
 *
 * Every form (Kicho 1–3, Taegeuk 1–8, and Black Belt forms) builds its steps
 * by referencing a `StanceId` and a `TechniqueId` here rather than duplicating
 * stance names, weight splits, Korean/English terminology, or coaching cues.
 *
 * Updating a stance or technique definition here (and its matching 3D pose in
 * `src/animation/studentPose.ts`) automatically updates every form that uses it.
 */

export interface StanceDefinition {
  id: StanceId;
  /** Whether the stance has a left/right lead foot. */
  sided: boolean;
  englishName: string;
  koreanName: string;
  koreanRomanized: string;
  weightDistribution: {
    frontPercent: number;
    rearPercent: number;
  };
  /** Concise posture reminder used when assembling standardized execution cues. */
  postureNote: string;
}

export const STANCE_LIBRARY: Record<StanceId, StanceDefinition> = {
  ready: {
    id: 'ready',
    sided: false,
    englishName: 'Parallel Ready Stance',
    koreanName: '나란히 서기',
    koreanRomanized: 'Naranhi Seogi',
    weightDistribution: { frontPercent: 50, rearPercent: 50 },
    postureNote: 'feet shoulder-width apart and parallel, legs straight, weight even on both feet',
  },
  charyeot: {
    id: 'charyeot',
    sided: false,
    englishName: 'Attention Stance',
    koreanName: '차렷 서기',
    koreanRomanized: 'Charyeot Seogi',
    weightDistribution: { frontPercent: 50, rearPercent: 50 },
    postureNote: 'heels together, toes slightly open, spine upright',
  },
  walking: {
    id: 'walking',
    sided: true,
    englishName: 'Walking Stance',
    koreanName: '앞서기',
    koreanRomanized: 'Ap-seogi',
    weightDistribution: { frontPercent: 50, rearPercent: 50 },
    postureNote: 'natural walking length, weight even 50/50',
  },
  front: {
    id: 'front',
    sided: true,
    englishName: 'Forward Stance',
    koreanName: '앞굽이 서기',
    koreanRomanized: 'Ap-kubi Seogi',
    weightDistribution: { frontPercent: 70, rearPercent: 30 },
    postureNote: 'shoulder-width, front knee deeply bent over the ankle, rear leg straight and locked',
  },
  back: {
    id: 'back',
    sided: true,
    englishName: 'Back Stance',
    koreanName: '뒷굽이 서기',
    koreanRomanized: 'Dwi-kubi Seogi',
    weightDistribution: { frontPercent: 30, rearPercent: 70 },
    postureNote: 'L-shaped heel alignment, 70% weight over the bent rear leg, shoulders angled sideways',
  },
  horse: {
    id: 'horse',
    sided: true,
    englishName: 'Horseback Riding Stance',
    koreanName: '기마자세',
    koreanRomanized: 'Kima Jase',
    weightDistribution: { frontPercent: 50, rearPercent: 50 },
    postureNote: 'feet parallel, knees deeply bent, 50/50 weight, head turned toward the attack line',
  },
  tiger: {
    id: 'tiger',
    sided: true,
    englishName: 'Tiger Stance',
    koreanName: '범서기',
    koreanRomanized: 'Beom Seogi',
    weightDistribution: { frontPercent: 10, rearPercent: 90 },
    postureNote: '90% weight on the bent rear leg with front heel lifted off the mat',
  },
};

export interface TechniqueDefinition {
  id: TechniqueId;
  actionType: PoomsaeStep['actionType'];
  targetArea: TargetArea;
  englishName: string;
  /** Short title label used in step headings (e.g. "Low Block", "Inside Block"). */
  titleLabel: string;
  koreanName: string;
  koreanRomanized: string;
  /** Korean name when executed as an opposite-arm (reverse) technique, if distinct. */
  reverseKoreanName?: string;
  reverseKoreanRomanized?: string;
  /** Standardized chamber (preparation) cue for this technique. */
  chamberCue: (side: Side, opposite: Side, isReverse: boolean) => string;
  /** Standardized execution cue describing the arm/leg strike or block mechanics. */
  executionBody: (side: Side, opposite: Side, isReverse: boolean) => string;
}

const cap = (s: Side): string => (s === 'left' ? 'Left' : 'Right');
const opp = (s: Side): Side => (s === 'left' ? 'right' : 'left');
const koSide = (s: Side): string => (s === 'left' ? '왼' : '오른');
const romSide = (s: Side): string => (s === 'left' ? 'Wen' : 'Oreun');

export const TECHNIQUE_LIBRARY: Record<TechniqueId, TechniqueDefinition> = {
  ready: {
    id: 'ready',
    actionType: 'ready',
    targetArea: 'middle',
    englishName: 'Ready Stance',
    titleLabel: 'Ready Stance (Jumbi)',
    koreanName: '기본준비',
    koreanRomanized: 'Jumbi',
    chamberCue: () =>
      'Stand facing forward, feet shoulder-width apart and parallel, legs straight, weight even on both feet.',
    executionBody: () =>
      'Hold both fists in front of the belt with backs of hands facing outward and elbows slightly bent.',
  },
  low_block: {
    id: 'low_block',
    actionType: 'block',
    targetArea: 'low',
    englishName: 'Low Block',
    titleLabel: 'Low Block',
    koreanName: '아래막기',
    koreanRomanized: 'Arae-makgi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist at the ${opposite} ear/shoulder (knuckles facing out), ${opposite} fist extended forward in front of the hips.`,
    executionBody: (side, opposite) =>
      `sweep ${side} forearm downward to stop two fists above the knee while pulling the ${opposite} fist tightly to the ribs (palm up)`,
  },
  middle_outside_in_block: {
    id: 'middle_outside_in_block',
    actionType: 'block',
    targetArea: 'middle',
    englishName: 'Outside-to-Inside Middle Block',
    titleLabel: 'Inside Block',
    koreanName: '몸통안막기',
    koreanRomanized: 'Momtong An-makgi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} arm outside at shoulder height with elbow dropped, ${opposite} fist ready to pull tightly to the ribs.`,
    executionBody: (side, opposite, isReverse) =>
      `sweep the ${isReverse ? `opposite ${side}` : side} forearm outside-to-inside across the chest, stopping upright on the centerline at nose level (below eyesight, palm inward, knuckles horizontal) while pulling the ${opposite} fist tightly to the ribs`,
  },
  middle_inside_out_block: {
    id: 'middle_inside_out_block',
    actionType: 'block',
    targetArea: 'middle',
    englishName: 'Middle Block',
    titleLabel: 'Middle Block',
    koreanName: '몸통 바깥막기',
    koreanRomanized: 'Momtong Bakkat-makgi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist low across the torso inside the ${opposite} side, ${opposite} hand ready to retract tightly to the ribs.`,
    executionBody: (side, opposite) =>
      `sweep ${side} forearm inside-to-outside into an upright block with elbow tucked (~90° bend) and knuckles horizontal at nose level while pulling the ${opposite} fist tightly to the ribs`,
  },
  high_block: {
    id: 'high_block',
    actionType: 'block',
    targetArea: 'high',
    englishName: 'High Block',
    titleLabel: 'High Block',
    koreanName: '얼굴막기',
    koreanRomanized: 'Eolgul-makgi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist at solar-plexus height in front of the torso while ${opposite} arm prepares to pull tightly to the ribs.`,
    executionBody: (side, opposite) =>
      `drive ${side} forearm upward diagonally above the forehead (one fist clearance, knuckles facing out) while pulling the ${opposite} fist tightly to the ribs`,
  },
  middle_punch: {
    id: 'middle_punch',
    actionType: 'punch',
    targetArea: 'middle',
    englishName: 'Middle Punch',
    titleLabel: 'Middle Punch',
    koreanName: '몸통지르기',
    koreanRomanized: 'Momtong-jireugi',
    reverseKoreanName: '몸통 바로지르기',
    reverseKoreanRomanized: 'Momtong Baro-jireugi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist tightly at the ribs (palm up) while preparing to pull the ${opposite} arm back.`,
    executionBody: (side, opposite, isReverse) =>
      `drive the ${isReverse ? `opposite ${side}` : side} fist straight along the centerline to solar plexus level (palm down) while pulling the ${opposite} fist tightly to the ribs`,
  },
  high_punch: {
    id: 'high_punch',
    actionType: 'punch',
    targetArea: 'high',
    englishName: 'High Punch',
    titleLabel: 'High Punch',
    koreanName: '얼굴지르기',
    koreanRomanized: 'Eolgul-jireugi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist tightly at the ribs (palm up) while preparing to retract the ${opposite} arm.`,
    executionBody: (side, opposite) =>
      `drive ${side} fist straight along the centerline to philtrum/face height (palm down) while pulling the ${opposite} fist tightly to the ribs`,
  },
  middle_side_punch: {
    id: 'middle_side_punch',
    actionType: 'punch',
    targetArea: 'middle',
    englishName: 'Middle Side Punch',
    titleLabel: 'Middle Side Punch',
    koreanName: '몸통 옆지르기',
    koreanRomanized: 'Momtong Yeop-jireugi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist tightly at the ribs (palm up) with hips low and square sideways, ${opposite} arm ready to pull back.`,
    executionBody: (side, opposite) =>
      `drive a crisp ${side} Middle Side Punch straight down the attack line at solar plexus height while retracting the ${opposite} fist tightly to the ribs`,
  },
  front_kick_middle_punch: {
    id: 'front_kick_middle_punch',
    actionType: 'kick',
    targetArea: 'middle',
    englishName: 'Front Snap Kick, then Middle Punch',
    titleLabel: 'Front Kick & Middle Punch',
    koreanName: '앞차기, 몸통지르기',
    koreanRomanized: 'Ap-chagi hu Momtong-jireugi',
    chamberCue: (side) =>
      `Lift ${side} knee high to chest height with shin tucked vertically and guard hands up.`,
    executionBody: (side, opposite) =>
      `snap a crisp ${side} front kick forward, land into stance, and immediately drive a ${side} middle punch to solar plexus while pulling the ${opposite} fist to the ribs`,
  },
  front_kick_high_punch: {
    id: 'front_kick_high_punch',
    actionType: 'kick',
    targetArea: 'high',
    englishName: 'Front Snap Kick, then High Punch',
    titleLabel: 'Front Kick & High Punch',
    koreanName: '앞차기, 얼굴지르기',
    koreanRomanized: 'Ap-chagi hu Eolgul-jireugi',
    chamberCue: (side) =>
      `Lift ${side} knee high to chest height with shin tucked vertically and guard hands up.`,
    executionBody: (side, opposite) =>
      `snap a crisp ${side} front kick forward, land forward into stance, and immediately drive a ${side} high punch to face height while pulling the ${opposite} fist to the ribs`,
  },
};

export interface FormStepSpec {
  stepNumber: number;
  stance: StanceId;
  stanceLead: Side | 'neutral';
  technique: TechniqueId;
  /** Defaults to `stanceLead` (or `'left'` for neutral ready stance). */
  techniqueSide?: Side;
  /** Movement/turn transition phrase prepended to the standardized technique cue (e.g. "Turn 90° left"). */
  movement?: string;
  /** True when executing a second technique in place without moving the feet (e.g. Taegeuk 1 steps 6 & 12). */
  inPlace?: boolean;
  kiahp?: boolean;
  startTime: number;
  endTime: number;
  floorPosition: [number, number];
  bodyRotationY: number;
  turnDeltaDeg?: number;
  stanceOverride?: StanceOverride;
  /** Optional per-step wording override when a specific form nuance is desired. */
  chamberCue?: string;
  executionCue?: string;
  englishTitle?: string;
}

/**
 * Builds a complete `PoomsaeStep` from the canonical `STANCE_LIBRARY` and
 * `TECHNIQUE_LIBRARY`, guaranteeing identical stance geometry, weights, Korean
 * & English terminology, and baseline technique cues across every form.
 */
export function buildFormStep(spec: FormStepSpec): PoomsaeStep {
  const stanceDef = STANCE_LIBRARY[spec.stance];
  const techDef = TECHNIQUE_LIBRARY[spec.technique];
  const techSide: Side = spec.techniqueSide ?? (spec.stanceLead === 'neutral' ? 'left' : spec.stanceLead);
  const oppositeSide = opp(techSide);
  const isReverse = spec.stanceLead !== 'neutral' && techSide !== spec.stanceLead;
  const kiahp = Boolean(spec.kiahp);

  const stanceEnglish =
    stanceDef.sided && spec.stanceLead !== 'neutral'
      ? `${cap(spec.stanceLead)} ${stanceDef.englishName}`
      : stanceDef.englishName;

  const stanceKorean =
    stanceDef.sided && spec.stanceLead !== 'neutral'
      ? `${koSide(spec.stanceLead)} ${stanceDef.koreanName} (${romSide(spec.stanceLead)} ${stanceDef.koreanRomanized})`
      : `${stanceDef.koreanName} (${stanceDef.koreanRomanized})`;

  const techKo = isReverse && techDef.reverseKoreanName ? techDef.reverseKoreanName : techDef.koreanName;
  const techRom =
    isReverse && techDef.reverseKoreanRomanized ? techDef.reverseKoreanRomanized : techDef.koreanRomanized;

  const techniqueKorean = kiahp ? `${techKo} 기합 (${techRom} KI-HAP)` : `${techKo} (${techRom})`;

  let techniqueEnglish: string;
  if (spec.technique === 'ready') {
    techniqueEnglish = techDef.englishName;
  } else if (isReverse) {
    techniqueEnglish = `${cap(techSide)} ${
      techDef.actionType === 'punch' ? `Reverse ${techDef.englishName}` : techDef.englishName
    }`;
  } else {
    techniqueEnglish = kiahp ? `${techDef.englishName} with KI-HAP Shout` : techDef.englishName;
  }

  let koreanTitle: string;
  if (spec.technique === 'ready') {
    koreanTitle = techDef.koreanName;
  } else if (spec.technique === 'front_kick_middle_punch' || spec.technique === 'front_kick_high_punch') {
    const punchKo = spec.technique === 'front_kick_high_punch' ? '얼굴지르기' : '몸통지르기';
    koreanTitle = `${koSide(techSide)} 앞차기, ${stanceDef.koreanName.replace(/ 서기$/, '')} ${punchKo}${kiahp ? ' (기합!)' : ''}`;
  } else {
    const stancePrefix =
      stanceDef.sided && spec.stanceLead !== 'neutral'
        ? `${koSide(spec.stanceLead)} ${stanceDef.koreanName.replace(/ 서기$/, '')}`
        : stanceDef.koreanName;
    const armTag = isReverse ? ` ${koSide(techSide)}` : '';
    koreanTitle = `${stancePrefix}${armTag} ${techDef.koreanName}${kiahp ? ' (기합!)' : ''}`;
  }

  let englishTitle = spec.englishTitle;
  if (!englishTitle) {
    if (spec.technique === 'ready') {
      englishTitle = techDef.titleLabel;
    } else if (spec.inPlace && isReverse && techDef.actionType === 'punch') {
      englishTitle = `${cap(techSide)} Reverse Punch (In Stance)`;
    } else if (spec.technique === 'front_kick_middle_punch' || spec.technique === 'front_kick_high_punch') {
      englishTitle = `${cap(techSide)} ${techDef.titleLabel}`;
    } else if (isReverse) {
      const actionLabel = techDef.actionType === 'punch' ? 'Reverse Punch' : techDef.titleLabel;
      englishTitle = `${stanceEnglish}, ${cap(techSide)} ${actionLabel}`;
    } else {
      englishTitle = `${stanceEnglish}, ${techDef.titleLabel}`;
    }
    if (kiahp && !englishTitle.includes('KI-HAP')) {
      englishTitle = `${englishTitle} (KI-HAP!)`;
    }
  }

  const chamberCue = spec.chamberCue ?? techDef.chamberCue(techSide, oppositeSide, isReverse);

  let executionCue = spec.executionCue;
  if (!executionCue) {
    const body = techDef.executionBody(techSide, oppositeSide, isReverse);
    if (spec.technique === 'ready') {
      executionCue = body;
    } else if (spec.inPlace) {
      executionCue = `Remain in ${stanceEnglish} without moving your feet; ${body}.${kiahp ? ' Shout "KI-HAP!"' : ''}`;
    } else if (spec.technique === 'front_kick_middle_punch' || spec.technique === 'front_kick_high_punch') {
      const prefix = spec.movement ? `${spec.movement}; ` : '';
      executionCue = `${prefix}${body.charAt(0).toUpperCase()}${body.slice(1)} in ${stanceEnglish}.${kiahp ? ' Shout "KI-HAP!"' : ''}`;
    } else {
      const movePhrase = spec.movement ? `${spec.movement} into ${stanceEnglish}` : `Move into ${stanceEnglish}`;
      executionCue = `${movePhrase}; ${body}.${kiahp ? ' Shout loudly: "KI-HAP!"' : ''}`;
    }
  }

  return {
    stepNumber: spec.stepNumber,
    koreanTitle,
    englishTitle,
    stanceKorean,
    stanceEnglish,
    weightDistribution: { ...stanceDef.weightDistribution },
    techniqueKorean,
    techniqueEnglish,
    targetArea: techDef.targetArea,
    chamberCue,
    executionCue,
    kiahp,
    startTime: spec.startTime,
    endTime: spec.endTime,
    floorPosition: spec.floorPosition,
    bodyRotationY: spec.bodyRotationY,
    ...(spec.turnDeltaDeg !== undefined ? { turnDeltaDeg: spec.turnDeltaDeg } : {}),
    stanceType: spec.stance,
    stanceLead: spec.stanceLead,
    ...(spec.stanceOverride ? { stanceOverride: spec.stanceOverride } : {}),
    actionType: techDef.actionType,
    techniqueId: spec.technique,
    techniqueSide: techSide,
  };
}
