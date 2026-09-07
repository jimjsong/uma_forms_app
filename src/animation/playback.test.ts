import { describe, it, expect } from 'vitest';
import { evaluateMovementTimeline, interpolateHeading } from './evaluateMovement';
import { PlaybackClock } from './playbackClock';
import { mirrorQuaternion, getMirroredBoneName } from './applyPose';
import {
  CANONICAL_POSES,
  CANONICAL_TRANSITIONS,
  SAMPLE_PROTOTYPE_FORM,
} from '../data/canonical/canonicalData';
import type { Quat } from '../domain/types';

describe('Phase 5: Deterministic Playback Engine', () => {
  const posesMap = new Map(Object.values(CANONICAL_POSES).map((p) => [p.id, p]));
  const transitionsMap = new Map(Object.values(CANONICAL_TRANSITIONS).map((t) => [t.id, t]));

  it('evaluates timeline at time T deterministically regardless of history', () => {
    const timeTarget = 0.75; // Middle of first movement

    // First direct evaluation
    const stateA = evaluateMovementTimeline(SAMPLE_PROTOTYPE_FORM, transitionsMap, posesMap, timeTarget);

    // Second evaluation after evaluating other random times
    evaluateMovementTimeline(SAMPLE_PROTOTYPE_FORM, transitionsMap, posesMap, 0.1);
    evaluateMovementTimeline(SAMPLE_PROTOTYPE_FORM, transitionsMap, posesMap, 2.2);
    evaluateMovementTimeline(SAMPLE_PROTOTYPE_FORM, transitionsMap, posesMap, 1.4);

    const stateB = evaluateMovementTimeline(SAMPLE_PROTOTYPE_FORM, transitionsMap, posesMap, timeTarget);

    // Absolute equality
    expect(stateA.normalizedProgress).toBeCloseTo(stateB.normalizedProgress, 6);
    expect(stateA.rootPosition).toEqual(stateB.rootPosition);
    expect(stateA.rootHeadingDeg).toBeCloseTo(stateB.rootHeadingDeg, 6);
    expect(stateA.boneRotations).toEqual(stateB.boneRotations);
    expect(stateA.pelvisPosition).toEqual(stateB.pelvisPosition);
    expect(stateA.activePhaseName).toBe(stateB.activePhaseName);
  });

  it('preserves turn directions during heading interpolation', () => {
    // Clockwise: 350 to 10 deg clockwise is +20 deg turn, NOT -340 deg
    const cw = interpolateHeading(350, 10, 'clockwise', 0.5);
    expect(cw).toBe(360); // Midpoint of 350 -> 370 is 360

    // Counter-clockwise: 10 to 350 deg counter-clockwise is -20 deg turn
    const ccw = interpolateHeading(10, 350, 'counter_clockwise', 0.5);
    expect(ccw).toBe(0); // Midpoint of 10 -> -10 is 0

    // Shortest arc
    const shortest = interpolateHeading(350, 10, 'shortest', 0.5);
    expect(shortest).toBe(360);
  });

  it('tracks foot contact states across transition phases', () => {
    // At t = 0.1s (progress ~ 0.067), both feet are on ground (left support [0, 0.3])
    const startState = evaluateMovementTimeline(SAMPLE_PROTOTYPE_FORM, transitionsMap, posesMap, 0.1);
    expect(startState.footContacts.leftFootPlanted).toBe(true);
    expect(startState.footContacts.rightFootPlanted).toBe(true);

    // At t = 0.8s (progress ~ 0.53, mid-step), left foot is stepping (not planted)
    const midStepState = evaluateMovementTimeline(SAMPLE_PROTOTYPE_FORM, transitionsMap, posesMap, 0.8);
    expect(midStepState.footContacts.leftFootPlanted).toBe(false);
    expect(midStepState.footContacts.rightFootPlanted).toBe(true);
  });

  it('handles playback clock advance and carries overshoot across boundaries', () => {
    const clock = new PlaybackClock(SAMPLE_PROTOTYPE_FORM, transitionsMap, { speed: 1.0 });
    clock.play();

    // Movement 0 duration is 1.5s
    // Tick 1.0s -> within movement 0
    const tick1 = clock.tick(1.0);
    expect(tick1.movementIndex).toBe(0);
    expect(tick1.currentTime).toBeCloseTo(1.0, 5);

    // Tick another 0.8s -> 1.8s total (0.3s into movement 1)
    const tick2 = clock.tick(0.8);
    expect(tick2.movementIndex).toBe(1);
    expect(tick2.currentTime).toBeCloseTo(1.8, 5);
  });

  it('supports direct seek to inspection poses and movements', () => {
    const clock = new PlaybackClock(SAMPLE_PROTOTYPE_FORM, transitionsMap);

    // Step selection defaults to the reviewed ending pose
    clock.seekToMovement(0, true);
    expect(clock.currentTime).toBeCloseTo(1.4999, 3);
    const endState = evaluateMovementTimeline(SAMPLE_PROTOTYPE_FORM, transitionsMap, posesMap, clock.currentTime);
    expect(endState.movementIndex).toBe(0);
    expect(endState.normalizedProgress).toBeCloseTo(1.0, 3);

    // Starting at beginning of movement 1
    clock.seekToMovement(1, false);
    expect(clock.currentTime).toBeCloseTo(1.5, 3);
    const startState = evaluateMovementTimeline(SAMPLE_PROTOTYPE_FORM, transitionsMap, posesMap, clock.currentTime);
    expect(startState.movementIndex).toBe(1);
    expect(startState.normalizedProgress).toBeCloseTo(0.0, 3);
  });

  it('reflects bones and quaternions symmetrically in mirror mode', () => {
    expect(getMirroredBoneName('LeftArm')).toBe('RightArm');
    expect(getMirroredBoneName('RightUpLeg')).toBe('LeftUpLeg');
    expect(getMirroredBoneName('Spine1')).toBe('Spine1');

    const testQuat: Quat = [0.2, 0.4, -0.3, 0.8];
    const mirrored = mirrorQuaternion(testQuat);
    // Reflecting twice restores original
    const doubleMirrored = mirrorQuaternion(mirrored);
    expect(doubleMirrored).toEqual(testQuat);
  });
});
