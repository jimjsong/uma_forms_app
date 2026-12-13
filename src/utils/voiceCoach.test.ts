import { describe, it, expect } from 'vitest';
import { KICHO_IL_BU } from '../data/poomsaeData';
import { buildStepNarration } from './voiceCoach';
import { usePlayerStore } from '../store/usePlayerStore';

describe('voiceCoach', () => {
  it('defaults to off in the player store and toggles cleanly', () => {
    expect(usePlayerStore.getState().voiceCoachEnabled).toBe(false);
    usePlayerStore.getState().toggleVoiceCoach();
    expect(usePlayerStore.getState().voiceCoachEnabled).toBe(true);
    usePlayerStore.getState().toggleVoiceCoach();
    expect(usePlayerStore.getState().voiceCoachEnabled).toBe(false);
  });

  it('introduces the form overview and ready stance on step 0', () => {
    const text = buildStepNarration(KICHO_IL_BU, KICHO_IL_BU.steps[0]);
    expect(text).toContain('Kicho Il Bu');
    expect(text).toContain('White Belt');
    expect(text).toContain('Ready Stance');
  });

  it('speaks position, stance weight, degrees, and Kihap naturally on movement steps', () => {
    const step1 = buildStepNarration(KICHO_IL_BU, KICHO_IL_BU.steps[1]);
    expect(step1).toContain('Position 1.');
    expect(step1).toContain('Left Forward Stance');
    expect(step1).toContain('70 percent front, 30 percent rear');
    expect(step1).toContain('90 degrees');
    expect(step1).not.toContain('°');

    const step8 = buildStepNarration(KICHO_IL_BU, KICHO_IL_BU.steps[8]);
    expect(step8).toContain('Kihap');
    expect(step8).not.toContain('KI-HAP');
  });
});
