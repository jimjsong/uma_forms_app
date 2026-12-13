import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { FORMS_CATALOG, KICHO_IL_BU } from '../data/poomsaeData';
import { buildStepNarration, isVoiceCoachSpeaking, KIHAP_SFX_URL, stepAudioUrl, stopVoiceCoach } from './voiceCoach';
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

  it('has a pre-synthesized MP3 audio clip for every active form step', () => {
    for (const form of FORMS_CATALOG.filter((f) => f.steps.length > 0)) {
      for (const step of form.steps) {
        const rel = stepAudioUrl(form.id, step.stepNumber).replace(/^\//, '');
        const abs = path.resolve(process.cwd(), 'public', rel);
        expect(fs.existsSync(abs), `missing audio clip ${rel}`).toBe(true);
        expect(fs.statSync(abs).size, `empty audio clip ${rel}`).toBeGreaterThan(1000);
      }
    }
  });

  it('reports not speaking when stopped or idle', () => {
    stopVoiceCoach();
    expect(isVoiceCoachSpeaking()).toBe(false);
  });

  it('has a standalone Kihap sound effect MP3 file on disk', () => {
    const abs = path.resolve(process.cwd(), 'public', KIHAP_SFX_URL.replace(/^\//, ''));
    expect(fs.existsSync(abs)).toBe(true);
    expect(fs.statSync(abs).size).toBeGreaterThan(1000);
  });
});
