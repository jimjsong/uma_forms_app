import type { Form, Movement, Pose, Transition, Quat, Vec3, TurnDirection } from '../domain/types';
import { resolvePoseTransforms, interpolateResolvedPoses, lerpVec3 } from '../domain/resolvePose';

export interface EvaluatedMovementState {
  absoluteTime: number;
  totalDuration: number;
  movementIndex: number;
  movement: Movement;
  transition: Transition;
  localTime: number;
  normalizedProgress: number; // 0.0 to 1.0
  activePhaseName: string;
  rootPosition: Vec3;
  rootHeadingDeg: number;
  rootHeadingRad: number;
  boneRotations: Record<string, Quat>;
  pelvisPosition: Vec3;
  footContacts: {
    leftFootPlanted: boolean;
    rightFootPlanted: boolean;
  };
}

/**
 * Calculates continuous heading taking into account specified turn direction.
 */
export function interpolateHeading(
  startDeg: number,
  endDeg: number,
  turnDirection: TurnDirection,
  t: number
): number {
  const clampedT = Math.max(0, Math.min(1, t));

  if (turnDirection === 'shortest') {
    // Standard shortest-angle wrap
    let diff = (endDeg - startDeg) % 360;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    return startDeg + diff * clampedT;
  } else if (turnDirection === 'clockwise') {
    let diff = (endDeg - startDeg) % 360;
    if (diff < 0) diff += 360; // Force positive (clockwise)
    return startDeg + diff * clampedT;
  } else if (turnDirection === 'counter_clockwise') {
    let diff = (endDeg - startDeg) % 360;
    if (diff > 0) diff -= 360; // Force negative (counter-clockwise)
    return startDeg + diff * clampedT;
  }

  return startDeg + (endDeg - startDeg) * clampedT;
}

/**
 * Pure deterministic movement evaluator.
 * Time T -> exact anatomical pose, root trajectory, heading, and foot contacts.
 */
export function evaluateMovementTimeline(
  form: Form,
  transitionsMap: Map<string, Transition>,
  posesMap: Map<string, Pose>,
  targetTimeSeconds: number
): EvaluatedMovementState {
  if (!form.movements || form.movements.length === 0) {
    throw new Error(`Form "${form.id}" has no movements to evaluate`);
  }

  // 1. Calculate total duration and build movement intervals
  const movementIntervals: Array<{
    movement: Movement;
    transition: Transition;
    startTime: number;
    duration: number;
    endTime: number;
  }> = [];

  let accumulatedTime = 0;
  for (const mov of form.movements) {
    const transition = transitionsMap.get(mov.transitionId);
    if (!transition) {
      throw new Error(`Unresolved transition "${mov.transitionId}" in movement "${mov.id}"`);
    }
    const duration = transition.durationSeconds;
    movementIntervals.push({
      movement: mov,
      transition,
      startTime: accumulatedTime,
      duration,
      endTime: accumulatedTime + duration,
    });
    accumulatedTime += duration;
  }

  const totalDuration = Math.max(0.001, accumulatedTime);
  // Clamp target time within [0, totalDuration]
  const clampedTime = Math.max(0, Math.min(totalDuration, targetTimeSeconds));

  // 2. Locate active movement interval
  let activeIndex = 0;
  for (let i = 0; i < movementIntervals.length; i++) {
    const interval = movementIntervals[i];
    // Use inclusive check for the last interval or exact endpoint
    if (clampedTime >= interval.startTime && (clampedTime < interval.endTime || i === movementIntervals.length - 1)) {
      activeIndex = i;
      break;
    }
  }

  const activeInterval = movementIntervals[activeIndex];
  const { movement, transition, startTime, duration } = activeInterval;
  const localTime = Math.max(0, clampedTime - startTime);
  const normalizedProgress = Math.max(0, Math.min(1.0, localTime / duration));

  // 3. Resolve start and end poses
  const startPose = posesMap.get(transition.startPoseId);
  const endPose = posesMap.get(transition.endPoseId);
  if (!startPose || !endPose) {
    throw new Error(
      `Poses for transition "${transition.id}" not found (start: "${transition.startPoseId}", end: "${transition.endPoseId}")`
    );
  }

  const resolvedStart = resolvePoseTransforms(startPose);
  const resolvedEnd = resolvePoseTransforms(endPose);

  // 4. Interpolate bone rotations and pelvis position
  // (If authored keyframes exist in transition, interpolate through intermediate keyframes)
  let interpolatedPose: { boneRotations: Record<string, Quat>; pelvisPosition: Vec3 };

  if (transition.keyframes && transition.keyframes.length > 0) {
    // Build ordered timeline of keyframes including 0.0 (start) and 1.0 (end)
    const sortedKeys = [
      { normalizedTime: 0.0, boneRotations: resolvedStart.boneRotations, pelvisPosition: resolvedStart.pelvisPosition },
      ...transition.keyframes.map((k) => ({
        normalizedTime: k.normalizedTime,
        boneRotations: k.boneRotations,
        pelvisPosition: k.pelvisPosition || resolvedStart.pelvisPosition,
      })),
      { normalizedTime: 1.0, boneRotations: resolvedEnd.boneRotations, pelvisPosition: resolvedEnd.pelvisPosition },
    ].sort((a, b) => a.normalizedTime - b.normalizedTime);

    // Find segment [kPrev, kNext] containing normalizedProgress
    let prevKey = sortedKeys[0];
    let nextKey = sortedKeys[sortedKeys.length - 1];
    for (let i = 0; i < sortedKeys.length - 1; i++) {
      if (normalizedProgress >= sortedKeys[i].normalizedTime && normalizedProgress <= sortedKeys[i + 1].normalizedTime) {
        prevKey = sortedKeys[i];
        nextKey = sortedKeys[i + 1];
        break;
      }
    }

    const segDuration = nextKey.normalizedTime - prevKey.normalizedTime;
    const segT = segDuration > 0.0001 ? (normalizedProgress - prevKey.normalizedTime) / segDuration : 1.0;

    interpolatedPose = interpolateResolvedPoses(
      prevKey.boneRotations,
      prevKey.pelvisPosition,
      nextKey.boneRotations,
      nextKey.pelvisPosition,
      segT
    );
  } else {
    // Standard direct interpolation between start and end
    interpolatedPose = interpolateResolvedPoses(
      resolvedStart.boneRotations,
      resolvedStart.pelvisPosition,
      resolvedEnd.boneRotations,
      resolvedEnd.pelvisPosition,
      normalizedProgress
    );
  }

  // 5. Root trajectory and heading
  const rootPosition = lerpVec3(transition.rootPath.start, transition.rootPath.end, normalizedProgress);
  const rootHeadingDeg = interpolateHeading(
    transition.rootPath.headingStartDeg,
    transition.rootPath.headingEndDeg,
    transition.rootPath.turnDirection,
    normalizedProgress
  );
  const rootHeadingRad = (rootHeadingDeg * Math.PI) / 180.0;

  // 6. Active phase identification
  let activePhaseName = 'execution';
  if (transition.phases && transition.phases.length > 0) {
    for (const phase of transition.phases) {
      if (normalizedProgress >= phase.normalizedStart && normalizedProgress <= phase.normalizedEnd) {
        activePhaseName = phase.name;
        break;
      }
    }
  }

  // 7. Foot contact state
  const leftContact = transition.footContacts.leftFootSupport;
  const rightContact = transition.footContacts.rightFootSupport;
  const leftFootPlanted = normalizedProgress >= leftContact[0] && normalizedProgress <= leftContact[1];
  const rightFootPlanted = normalizedProgress >= rightContact[0] && normalizedProgress <= rightContact[1];

  return {
    absoluteTime: clampedTime,
    totalDuration,
    movementIndex: activeIndex,
    movement,
    transition,
    localTime,
    normalizedProgress,
    activePhaseName,
    rootPosition,
    rootHeadingDeg,
    rootHeadingRad,
    boneRotations: interpolatedPose.boneRotations,
    pelvisPosition: interpolatedPose.pelvisPosition,
    footContacts: {
      leftFootPlanted,
      rightFootPlanted,
    },
  };
}
