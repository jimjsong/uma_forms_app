import type { PoomsaeStep } from '../types';
import type { FootTravel, StudentPoseInput, StanceKind, TechniqueSide } from './studentPose';

/**
 * Translates a step of the curriculum into the body-space pose the student
 * avatar should be holding.
 *
 * The step data names a stance side and a technique, and they are not always the
 * same side — "Right Reverse Punch (In Stance)" is thrown from a left forward
 * long stance. So the stance lead is read from the stance name and the technique
 * side from the technique name, falling back to each other.
 */
function sideFromText(text: string): TechniqueSide | null {
  const lower = text.toLowerCase();
  if (/\b(left|왼)\b/.test(lower)) return 'left';
  if (/\b(right|오른)\b/.test(lower)) return 'right';
  return null;
}

export function stanceKindForStep(step: PoomsaeStep): StanceKind {
  switch (step.stanceType) {
    case 'front':
      return 'front';
    case 'back':
      return 'back';
    case 'horse':
      return 'horse';
    case 'ready':
    case 'charyeot':
      return 'parallel';
    // Tiger stance is not modelled yet; a walking stance is the
    // closest thing the avatar can hold without the feet leaving the mat.
    default:
      return 'walking';
  }
}

/**
 * How the feet travel into the next stance.
 *
 * A movement that turns on the spot (the turn-out from jumbi, or a cue that says
 * "pivot ... on <foot>") keeps both feet on the mat: the incoming lead foot
 * sweeps out with the ball skimming and the supporting foot pivots on its ball
 * without leaving its spot. A movement that travels takes a real lifted step.
 *
 * Only the turn out of the parallel/ready stance is wired up so far: the 180°
 * pivot movements (3, 9, 15) still carry travelling floor marks, so their feet
 * are left on the lifted-step path until those marks are recomputed from the
 * stance geometry (otherwise the "pivot" foot would skid 0.75 m across the mat).
 */
export function footTravelForStep(
  prevStep: PoomsaeStep,
  step: PoomsaeStep
): { left: FootTravel; right: FootTravel } {
  const lead: TechniqueSide =
    step.stanceLead && step.stanceLead !== 'neutral'
      ? step.stanceLead
      : sideFromText(step.stanceEnglish) ?? sideFromText(step.englishTitle) ?? 'left';
  const fromParallel = prevStep.stanceType === 'ready' || prevStep.stanceType === 'charyeot';
  if (fromParallel) {
    // The lead foot sweeps out into the turn; the support foot pivots on the mat.
    return lead === 'left' ? { left: 'sweep', right: 'pivot' } : { left: 'pivot', right: 'sweep' };
  }
  // Never lift both feet off the mat simultaneously: lead foot glides into the
  // new stance while the support foot pivots/anchors on the mat.
  return lead === 'left' ? { left: 'step', right: 'pivot' } : { left: 'pivot', right: 'step' };
}

export function studentPoseInputForStep(step: PoomsaeStep, progress: number): StudentPoseInput {
  const techniqueSide =
    step.techniqueSide ??
    sideFromText(step.techniqueEnglish) ??
    sideFromText(step.englishTitle) ??
    'left';
  const stanceLead =
    step.stanceLead ??
    sideFromText(step.stanceEnglish) ??
    sideFromText(step.englishTitle) ??
    techniqueSide;

  return {
    actionType: step.actionType,
    blockHeight: step.targetArea,
    techniqueId: step.techniqueId,
    techniqueSide,
    stanceKind: stanceKindForStep(step),
    stanceOverride: step.stanceOverride,
    stanceLead,
    progress,
  };
}