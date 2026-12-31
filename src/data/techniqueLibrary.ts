import type { HandShape, PoomsaeStep, Side, StanceId, StanceOverride, TargetArea, TechniqueId } from '../types';

/**
 * Single Source of Truth for Taekwondo Stances and Techniques.
 *
 * Every form (Kicho 1–3, Taegeuk 1–8, and Black Belt forms like Koryo) builds
 * its steps by referencing a `StanceId` and a `TechniqueId` here rather than
 * duplicating stance names, weight splits, hand shapes, terminology, or cues.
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
  closed: {
    id: 'closed',
    sided: false,
    englishName: 'Closed Stance',
    koreanName: '모아 서기',
    koreanRomanized: 'Moa Seogi',
    weightDistribution: { frontPercent: 50, rearPercent: 50 },
    postureNote: 'feet brought closely together, knees straight, posture centered and calm',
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
    postureNote: 'compact stance with 90% weight coiled over the bent rear leg and front foot light on the ball',
  },
  cross: {
    id: 'cross',
    sided: true,
    englishName: 'Cross Stance',
    koreanName: '꼬아서기',
    koreanRomanized: 'Kkoa Seogi',
    weightDistribution: { frontPercent: 80, rearPercent: 20 },
    postureNote: 'weight settled over the front foot with the rear foot tucked closely behind',
  },
};

export interface TechniqueDefinition {
  id: TechniqueId;
  actionType: PoomsaeStep['actionType'];
  targetArea: TargetArea;
  handShape: HandShape;
  englishName: string;
  titleLabel: string;
  koreanName: string;
  koreanRomanized: string;
  reverseKoreanName?: string;
  reverseKoreanRomanized?: string;
  chamberCue: (side: Side, opposite: Side, isReverse: boolean) => string;
  executionBody: (side: Side, opposite: Side, isReverse: boolean) => string;
}

const cap = (s: Side): string => (s === 'left' ? 'Left' : 'Right');
const opp = (s: Side): Side => (s === 'left' ? 'right' : 'left');
const koSide = (s: Side): string => (s === 'left' ? '왼' : '오른');
const romSide = (s: Side): string => (s === 'left' ? 'Wen' : 'Oreun');

const isKickTechnique = (id: TechniqueId): boolean =>
  id === 'front_kick_middle_punch' ||
  id === 'front_kick_high_punch' ||
  id === 'front_kick_double_punch' ||
  id === 'front_kick_low_block_punch' ||
  id === 'front_kick_backfist' ||
  id === 'front_kick_middle_block' ||
  id === 'side_kick_guard' ||
  id === 'roundhouse_kick_punch';

export const TECHNIQUE_LIBRARY: Record<TechniqueId, TechniqueDefinition> = {
  ready: {
    id: 'ready',
    actionType: 'ready',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Ready Stance',
    titleLabel: 'Ready Stance (Jumbi)',
    koreanName: '기본준비',
    koreanRomanized: 'Jumbi',
    chamberCue: () =>
      'Stand facing forward, feet shoulder-width apart and parallel, legs straight, weight even on both feet.',
    executionBody: () =>
      'Hold both fists in front of the belt with backs of hands facing outward and elbows slightly bent.',
  },
  bo_jumeok_ready: {
    id: 'bo_jumeok_ready',
    actionType: 'ready',
    targetArea: 'middle',
    handShape: 'palm',
    englishName: 'Covered Fist / Pushing Hands Ready',
    titleLabel: 'Covered Fist Posture (Bo-Jumeok)',
    koreanName: '보주먹 준비',
    koreanRomanized: 'Bo-jumeok',
    chamberCue: () =>
      'Draw both hands smoothly up from the waist toward chest level with controlled breathing.',
    executionBody: () =>
      'hold both hands centered in front of the upper chest with shoulders relaxed and elbows lowered',
  },
  low_block: {
    id: 'low_block',
    actionType: 'block',
    targetArea: 'low',
    handShape: 'fist',
    englishName: 'Low Block',
    titleLabel: 'Low Block',
    koreanName: '아래막기',
    koreanRomanized: 'Arae-makgi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist at the ${opposite} ear/shoulder (knuckles facing out), ${opposite} fist extended forward in front of the hips.`,
    executionBody: (side, opposite) =>
      `sweep ${side} forearm downward to stop two fists above the knee while pulling the ${opposite} fist tightly to the ribs (palm up)`,
  },
  low_block_middle_punch: {
    id: 'low_block_middle_punch',
    actionType: 'block',
    targetArea: 'low',
    handShape: 'fist',
    englishName: 'Low Block, then Middle Reverse Punch',
    titleLabel: 'Low Block & Middle Punch',
    koreanName: '아래막기, 몸통지르기',
    koreanRomanized: 'Arae-makgi hu Momtong-jireugi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist at the ${opposite} ear/shoulder for a low block while preparing to fire an immediate ${opposite} reverse punch.`,
    executionBody: (side, opposite) =>
      `execute a crisp ${side} low block and immediately follow in stance with a ${opposite} middle reverse punch to solar plexus while pulling the ${side} fist tightly to the ribs`,
  },
  middle_outside_in_block: {
    id: 'middle_outside_in_block',
    actionType: 'block',
    targetArea: 'middle',
    handShape: 'fist',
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
    handShape: 'fist',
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
    handShape: 'fist',
    englishName: 'High Block',
    titleLabel: 'High Block',
    koreanName: '얼굴막기',
    koreanRomanized: 'Eolgul-makgi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist at solar-plexus height in front of the torso while ${opposite} arm prepares to pull tightly to the ribs.`,
    executionBody: (side, opposite) =>
      `drive ${side} forearm upward diagonally above the forehead (one fist clearance, knuckles facing out) while pulling the ${opposite} fist tightly to the ribs`,
  },
  high_outer_block: {
    id: 'high_outer_block',
    actionType: 'block',
    targetArea: 'high',
    handShape: 'fist',
    englishName: 'High Outer Forearm Block',
    titleLabel: 'High Outer Block',
    koreanName: '얼굴 바깥막기',
    koreanRomanized: 'Eolgul Bakkat-makgi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist low across the ${opposite} hip while preparing to pull the ${opposite} fist to the ribs.`,
    executionBody: (side, opposite) =>
      `sweep ${side} outer forearm inside-to-outside to temple height while pulling the ${opposite} fist tightly to the ribs`,
  },
  middle_punch: {
    id: 'middle_punch',
    actionType: 'punch',
    targetArea: 'middle',
    handShape: 'fist',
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
    handShape: 'fist',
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
    handShape: 'fist',
    englishName: 'Middle Side Punch',
    titleLabel: 'Middle Side Punch',
    koreanName: '몸통 옆지르기',
    koreanRomanized: 'Momtong Yeop-jireugi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist tightly at the ribs (palm up) with hips low and square sideways, ${opposite} arm ready to pull back.`,
    executionBody: (side, opposite) =>
      `drive a crisp ${side} Middle Side Punch straight down the attack line at solar plexus height while retracting the ${opposite} fist tightly to the ribs`,
  },
  double_middle_punch: {
    id: 'double_middle_punch',
    actionType: 'punch',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Double Middle Punch',
    titleLabel: 'Double Middle Punch',
    koreanName: '몸통 두번지르기',
    koreanRomanized: 'Momtong Dubeon-jireugi',
    chamberCue: (side, opposite) =>
      `Chamber both fists tightly at the ribs ready to fire ${opposite} then ${side} punches in rapid succession.`,
    executionBody: (side, opposite) =>
      `snap a rapid ${opposite} middle punch followed immediately by a decisive ${side} middle punch to solar plexus`,
  },
  double_upset_punch: {
    id: 'double_upset_punch',
    actionType: 'punch',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Double Upset Punch',
    titleLabel: 'Double Upset Punch',
    koreanName: '두주먹 젖혀지르기',
    koreanRomanized: 'Jechin Du-jumeok Jireugi',
    chamberCue: () =>
      'Chamber both fists tightly at the hips with palms facing downward.',
    executionBody: () =>
      'drive both fists forward and slightly upward simultaneously into the lower ribs with palms rotating upward',
  },
  uppercut_punch: {
    id: 'uppercut_punch',
    actionType: 'strike',
    targetArea: 'high',
    handShape: 'fist',
    englishName: 'Uppercut Punch',
    titleLabel: 'Uppercut Punch',
    koreanName: '당겨 턱지르기',
    koreanRomanized: 'Danggyeo Teok-jireugi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist low at the hip while extending the ${opposite} hand forward to grab and pull.`,
    executionBody: (side, opposite) =>
      `pull the ${opposite} fist back sharply while driving a powerful ${side} uppercut upward to chin height`,
  },
  knifehand_neck_strike: {
    id: 'knifehand_neck_strike',
    actionType: 'strike',
    targetArea: 'high',
    handShape: 'knifehand',
    englishName: 'Inward Knifehand Neck Strike',
    titleLabel: 'Knifehand Neck Strike',
    koreanName: '손날 안치기',
    koreanRomanized: 'Sonnal An-chigi',
    chamberCue: (side, opposite) =>
      `Chamber open ${side} knifehand outside at shoulder height (palm forward/inward), ${opposite} supporting hand extended forward at solar-plexus height.`,
    executionBody: (side, opposite) =>
      `whip the ${side} knifehand inward across to neck height (wrist straight, palm upward) while pulling the ${opposite} fist tightly to the ribs`,
  },
  knifehand_middle_block: {
    id: 'knifehand_middle_block',
    actionType: 'block',
    targetArea: 'middle',
    handShape: 'knifehand',
    englishName: 'Single Knifehand Middle Block',
    titleLabel: 'Knifehand Middle Block',
    koreanName: '한손날 바깥막기',
    koreanRomanized: 'Hansonnal Bakkat-makgi',
    chamberCue: (side, opposite) =>
      `Chamber open ${side} knifehand low across the ${opposite} hip, ${opposite} fist ready to retract to the ribs.`,
    executionBody: (side, opposite) =>
      `sweep the open ${side} knifehand inside-to-outside to shoulder height while pulling the ${opposite} fist tightly to the ribs`,
  },
  double_knifehand_middle_block: {
    id: 'double_knifehand_middle_block',
    actionType: 'block',
    targetArea: 'middle',
    handShape: 'knifehand',
    englishName: 'Double Knifehand Middle Block',
    titleLabel: 'Double Knifehand Block',
    koreanName: '손날 몸통막기',
    koreanRomanized: 'Sonnal Momtong-makgi',
    chamberCue: (_side, opposite) =>
      `Chamber both open knifehands beside the ${opposite} hip with elbows tucked.`,
    executionBody: (side, opposite) =>
      `sweep the ${side} knifehand upright to shoulder height while positioning the ${opposite} guarding knifehand cleanly in front of the solar plexus`,
  },
  double_knifehand_low_block: {
    id: 'double_knifehand_low_block',
    actionType: 'block',
    targetArea: 'low',
    handShape: 'knifehand',
    englishName: 'Double Knifehand Low Block',
    titleLabel: 'Double Knifehand Low Block',
    koreanName: '손날 아래막기',
    koreanRomanized: 'Sonnal Arae-makgi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} knifehand near the ${opposite} shoulder with ${opposite} knifehand below.`,
    executionBody: (side, opposite) =>
      `sweep the ${side} knifehand downward to block low while holding the ${opposite} guarding knifehand in front of the solar plexus`,
  },
  spearhand_thrust: {
    id: 'spearhand_thrust',
    actionType: 'strike',
    targetArea: 'middle',
    handShape: 'spearhand',
    englishName: 'Vertical Spearhand Thrust',
    titleLabel: 'Spearhand Thrust',
    koreanName: '편손끝 세워찌르기',
    koreanRomanized: 'Pyonsonkkeut Sewo-tzireugi',
    chamberCue: (side, opposite) =>
      `Chamber vertical ${side} spearhand tightly at the ribs while extending the ${opposite} open palm forward.`,
    executionBody: (side, opposite) =>
      `drive the vertical ${side} spearhand straight into the solar plexus while sliding the ${opposite} palm flat underneath the ${side} elbow`,
  },
  swallowform_neck_strike: {
    id: 'swallowform_neck_strike',
    actionType: 'strike',
    targetArea: 'high',
    handShape: 'knifehand',
    englishName: 'Swallowform Neck Strike',
    titleLabel: 'Swallowform Neck Strike',
    koreanName: '제비품 목치기',
    koreanRomanized: 'Jebipoom Mok-chigi',
    chamberCue: (side, opposite) =>
      `Chamber ${opposite} knifehand low to rise overhead and ${side} knifehand back beside the hip.`,
    executionBody: (side, opposite) =>
      `simultaneously raise a ${opposite} high knifehand block above the forehead while whipping a ${side} knifehand strike straight to neck height`,
  },
  backfist_strike: {
    id: 'backfist_strike',
    actionType: 'strike',
    targetArea: 'high',
    handShape: 'fist',
    englishName: 'Backfist Front Strike',
    titleLabel: 'Backfist Strike',
    koreanName: '등주먹 앞치기',
    koreanRomanized: 'Deungjumeok Ap-chigi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist folded tightly beside the ${opposite} shoulder/chest, ${opposite} fist ready to retract to the ribs.`,
    executionBody: (side, opposite) =>
      `snap the back of the ${side} fist sharply forward to philtrum/nose height while pulling the ${opposite} fist tightly to the ribs`,
  },
  hammerfist_downward: {
    id: 'hammerfist_downward',
    actionType: 'strike',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Downward Hammerfist Strike',
    titleLabel: 'Hammerfist Strike',
    koreanName: '메주먹 내려치기',
    koreanRomanized: 'Mejumeok Naeryeo-chigi',
    chamberCue: (side) =>
      `Raise ${side} hammerfist high beside the head with elbow bent and body coiled.`,
    executionBody: (side, opposite) =>
      `drive the ${side} hammerfist sharply downward to chest/midsection height while tucking the ${opposite} fist firmly at the ribs`,
  },
  elbow_strike: {
    id: 'elbow_strike',
    actionType: 'strike',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Turning Elbow Strike',
    titleLabel: 'Elbow Strike',
    koreanName: '팔굽 돌려치기',
    koreanRomanized: 'Palkup Dollyeo-chigi',
    chamberCue: (side, opposite) =>
      `Pull ${side} elbow wide and back while extending the ${opposite} open hand forward as a target.`,
    executionBody: (side, opposite) =>
      `drive the ${side} elbow powerfully across the centerline into target height while anchoring the ${opposite} hand cleanly`,
  },
  palm_block: {
    id: 'palm_block',
    actionType: 'block',
    targetArea: 'middle',
    handShape: 'palm',
    englishName: 'Palm Heel Inward Block',
    titleLabel: 'Palm Block',
    koreanName: '바탕손 몸통안막기',
    koreanRomanized: 'Batangson Momtong An-makgi',
    chamberCue: (side, opposite) =>
      `Chamber open ${side} palm outside at shoulder height, ${opposite} hand ready to guard/retract cleanly.`,
    executionBody: (side, opposite, isReverse) =>
      `press the ${isReverse ? `opposite ${side}` : side} palm heel inward to the centerline at solar-plexus height while retracting the ${opposite} hand`,
  },
  low_wedge_block: {
    id: 'low_wedge_block',
    actionType: 'block',
    targetArea: 'low',
    handShape: 'fist',
    englishName: 'Low Opening Wedge Block',
    titleLabel: 'Low Wedge Block',
    koreanName: '아래 헤쳐막기',
    koreanRomanized: 'Arae Hechyo-makgi',
    chamberCue: () =>
      'Cross both forearms cleanly in front of the chest with fists clenched.',
    executionBody: () =>
      'sweep both outer forearms symmetrically outward and downward in a controlled low opening wedge block',
  },
  middle_wedge_block: {
    id: 'middle_wedge_block',
    actionType: 'block',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Middle Opening Wedge Block',
    titleLabel: 'Middle Wedge Block',
    koreanName: '몸통 헤쳐막기',
    koreanRomanized: 'Momtong Hechyo-makgi',
    chamberCue: () =>
      'Cross both forearms in front of the lower chest with elbows tucked.',
    executionBody: () =>
      'drive both outer forearms symmetrically outward to shoulder height in a strong middle opening wedge block',
  },
  scissors_block: {
    id: 'scissors_block',
    actionType: 'block',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Scissors Block',
    titleLabel: 'Scissors Block',
    koreanName: '가위막기',
    koreanRomanized: 'Gawi-makgi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist at the ${opposite} ear for a low block and ${opposite} fist low across the torso for a middle outer block.`,
    executionBody: (side, opposite) =>
      `simultaneously execute a ${side} low block and an upright ${opposite} middle outer block in a crisp scissors action`,
  },
  low_x_block: {
    id: 'low_x_block',
    actionType: 'block',
    targetArea: 'low',
    handShape: 'fist',
    englishName: 'Low Crossed-Wrist X-Block',
    titleLabel: 'Low X-Block',
    koreanName: '아래 엇걸어막기',
    koreanRomanized: 'Eotgeoreo Arae-makgi',
    chamberCue: () =>
      'Chamber both fists at the hips/chest ready to drive downward together.',
    executionBody: () =>
      'drive both forearms sharply downward in front of the lower abdomen into a crossed-wrist low X-block',
  },
  assisted_outer_block: {
    id: 'assisted_outer_block',
    actionType: 'block',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Assisted Outer Middle Block',
    titleLabel: 'Assisted Outer Block',
    koreanName: '거들어 바깥막기',
    koreanRomanized: 'Geodeureo Bakkat-makgi',
    chamberCue: (side, opposite) =>
      `Chamber ${side} fist low across the ${opposite} hip with ${opposite} supporting fist poised behind it.`,
    executionBody: (side, opposite) =>
      `sweep the ${side} outer forearm upright to nose/shoulder height supported cleanly underneath by the ${opposite} fist`,
  },
  arc_hand_strike: {
    id: 'arc_hand_strike',
    actionType: 'strike',
    targetArea: 'high',
    handShape: 'palm',
    englishName: 'Arc-Hand Throat Strike',
    titleLabel: 'Arc-Hand Strike',
    koreanName: '아귀손 칼재비',
    koreanRomanized: 'Agwison Kaljaebi',
    chamberCue: (side, opposite) =>
      `Chamber open ${side} arc-hand at the ribs while extending the ${opposite} hand forward.`,
    executionBody: (side, opposite) =>
      `drive the open ${side} arc-hand straight forward to throat height while pulling the ${opposite} fist tightly to the ribs`,
  },
  front_kick_middle_punch: {
    id: 'front_kick_middle_punch',
    actionType: 'kick',
    targetArea: 'middle',
    handShape: 'fist',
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
    handShape: 'fist',
    englishName: 'Front Snap Kick, then High Punch',
    titleLabel: 'Front Kick & High Punch',
    koreanName: '앞차기, 얼굴지르기',
    koreanRomanized: 'Ap-chagi hu Eolgul-jireugi',
    chamberCue: (side) =>
      `Lift ${side} knee high to chest height with shin tucked vertically and guard hands up.`,
    executionBody: (side, opposite) =>
      `snap a crisp ${side} front kick forward, land forward into stance, and immediately drive a ${side} high punch to face height while pulling the ${opposite} fist to the ribs`,
  },
  front_kick_double_punch: {
    id: 'front_kick_double_punch',
    actionType: 'kick',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Front Snap Kick, then Double Punch',
    titleLabel: 'Front Kick & Double Punch',
    koreanName: '앞차기, 두번지르기',
    koreanRomanized: 'Ap-chagi hu Dubeon-jireugi',
    chamberCue: (side) =>
      `Lift ${side} knee high to chest height with guard up, ready to land into Forward Stance and explode into a rapid 1–2 double punch.`,
    executionBody: (side, opposite) =>
      `snap a crisp ${side} front kick forward, land into stance, and immediately fire a rapid ${side}-then-${opposite} double middle punch`,
  },
  front_kick_low_block_punch: {
    id: 'front_kick_low_block_punch',
    actionType: 'kick',
    targetArea: 'low',
    handShape: 'fist',
    englishName: 'Front Snap Kick, Low Block & Middle Reverse Punch',
    titleLabel: 'Front Kick, Low Block & Punch',
    koreanName: '앞차기, 아래막기, 몸통지르기',
    koreanRomanized: 'Ap-chagi, Arae-makgi, Momtong-jireugi',
    chamberCue: (side, opposite) =>
      `Lift ${side} knee high for a front snap kick; while re-chambering the leg, fold the ${side} fist to the ${opposite} shoulder to prepare the low block.`,
    executionBody: (side, opposite) =>
      `snap a crisp ${side} front kick forward, land into stance with a ${side} low block, and immediately drive a ${opposite} middle reverse punch to solar plexus`,
  },
  front_kick_backfist: {
    id: 'front_kick_backfist',
    actionType: 'kick',
    targetArea: 'high',
    handShape: 'fist',
    englishName: 'Front Snap Kick, then Backfist Strike',
    titleLabel: 'Front Kick & Backfist',
    koreanName: '앞차기, 등주먹 앞치기',
    koreanRomanized: 'Ap-chagi hu Deungjumeok',
    chamberCue: (side) =>
      `Lift ${side} knee high to chest height with ${side} fist cocked for a backfist strike upon landing.`,
    executionBody: (side, opposite) =>
      `snap a crisp ${side} front kick forward, land into stance, and snap a ${side} backfist strike to nose height while pulling the ${opposite} fist to the ribs`,
  },
  front_kick_middle_block: {
    id: 'front_kick_middle_block',
    actionType: 'kick',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Front Snap Kick, then Middle Block',
    titleLabel: 'Front Kick & Middle Block',
    koreanName: '앞차기, 몸통안막기',
    koreanRomanized: 'Ap-chagi hu Momtong-makgi',
    chamberCue: (side) =>
      `Lift ${side} knee high to chest height with guard hands up.`,
    executionBody: (side, opposite) =>
      `snap a crisp ${side} front kick forward, land back into stance, and execute a firm middle block while retracting the ${opposite} fist to the ribs`,
  },
  side_kick_guard: {
    id: 'side_kick_guard',
    actionType: 'kick',
    targetArea: 'middle',
    handShape: 'knifehand',
    englishName: 'Side Kick, then Guarding Block',
    titleLabel: 'Side Kick & Block',
    koreanName: '옆차기, 막기',
    koreanRomanized: 'Yeop-chagi',
    chamberCue: (side) =>
      `Chamber ${side} knee high across the centerline with foot blade cocked and guard up.`,
    executionBody: (side) =>
      `thrust a powerful ${side} side kick straight along the target line, recoil cleanly, and land balanced into stance with a crisp guarding finish`,
  },
  roundhouse_kick_punch: {
    id: 'roundhouse_kick_punch',
    actionType: 'kick',
    targetArea: 'high',
    handShape: 'fist',
    englishName: 'Roundhouse Kick, then Finish',
    titleLabel: 'Roundhouse Kick',
    koreanName: '돌려차기',
    koreanRomanized: 'Dollyo-chagi',
    chamberCue: (side) =>
      `Pivot on the support foot and chamber ${side} knee high with hip turned over and guard up.`,
    executionBody: (side) =>
      `whip a crisp ${side} roundhouse kick across at middle-to-high target height, re-chamber, and land balanced into stance`,
  },
  knee_strike: {
    id: 'knee_strike',
    actionType: 'strike',
    targetArea: 'middle',
    handShape: 'fist',
    englishName: 'Upward Knee Strike',
    titleLabel: 'Knee Strike',
    koreanName: '무릎 올려치기',
    koreanRomanized: 'Mureup Ollyeo-chigi',
    chamberCue: () =>
      'Reach both hands upward to grab the opponent’s shoulders while shifting weight onto the support leg.',
    executionBody: (side) =>
      `pull both hands sharply down to the hips while driving the ${side} knee explosively upward into the midsection`,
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
  /** True when executing a second technique in place without moving the feet. */
  inPlace?: boolean;
  kiahp?: boolean;
  startTime: number;
  endTime: number;
  floorPosition: [number, number];
  bodyRotationY: number;
  turnDeltaDeg?: number;
  stanceOverride?: StanceOverride;
  chamberCue?: string;
  executionCue?: string;
  englishTitle?: string;
}

/**
 * Builds a complete `PoomsaeStep` from the canonical `STANCE_LIBRARY` and
 * `TECHNIQUE_LIBRARY`, guaranteeing identical stance geometry, weights, hand
 * shapes, Korean & English terminology, and baseline cues across every form.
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
  if (spec.technique === 'ready' || spec.technique === 'bo_jumeok_ready') {
    techniqueEnglish = techDef.englishName;
  } else if (isReverse) {
    techniqueEnglish = `${cap(techSide)} ${
      techDef.actionType === 'punch' ? `Reverse ${techDef.englishName}` : techDef.englishName
    }`;
  } else {
    techniqueEnglish = kiahp ? `${techDef.englishName} with KI-HAP Shout` : techDef.englishName;
  }

  let koreanTitle: string;
  if (spec.technique === 'ready' || spec.technique === 'bo_jumeok_ready') {
    koreanTitle = techDef.koreanName;
  } else if (isKickTechnique(spec.technique)) {
    koreanTitle = `${koSide(techSide)} ${techDef.koreanName}${kiahp ? ' (기합!)' : ''}`;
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
    if (spec.technique === 'ready' || spec.technique === 'bo_jumeok_ready') {
      englishTitle = techDef.titleLabel;
    } else if (spec.inPlace && isReverse && techDef.actionType === 'punch') {
      englishTitle = `${cap(techSide)} Reverse Punch (In Stance)`;
    } else if (isKickTechnique(spec.technique)) {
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
    } else if (isKickTechnique(spec.technique)) {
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
    handShape: techDef.handShape,
  };
}
