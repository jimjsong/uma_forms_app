import type { Poomsae, PoomsaeStep } from '../types';

/** Normalize terms so browser speech synthesis pronounces them naturally. */
function normalizeForSpeech(text: string): string {
  return text
    .replace(/KI-?(?:AH|HA)P!?/gi, 'Kihap')
    .replace(/(\d+)\s*°/g, '$1 degrees')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Builds clear, concise spoken instruction for a form position.
 * On Step 0 (Ready Stance / Jumbi), introduces the form itself as well as the
 * opening stance; on movement steps, announces the position, stance weight,
 * and execution cue.
 */
export function buildStepNarration(form: Poomsae, step: PoomsaeStep): string {
  if (step.stepNumber === 0 || step.actionType === 'ready') {
    return normalizeForSpeech(
      `${form.name}, ${form.beltLevel}. ${form.meaning} ${step.englishTitle}. ${step.chamberCue} ${step.executionCue}`
    );
  }

  const cleanTitle = step.englishTitle.replace(/\s*\(KI-?(?:AH|HA)P!?\)/gi, '').trim();
  const weightNote = `${step.weightDistribution.frontPercent} percent front, ${step.weightDistribution.rearPercent} percent rear`;
  const parts = [
    `Position ${step.stepNumber}. ${cleanTitle}.`,
    `${step.stanceEnglish}, ${weightNote}.`,
    step.executionCue,
  ];
  return normalizeForSpeech(parts.join(' '));
}

/** Picks a natural-sounding English voice when available in the browser. */
export function selectPreferredVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  const enUS = voices.filter((v) => v.lang.toLowerCase().startsWith('en-us'));
  const pool = enUS.length > 0 ? enUS : voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (pool.length === 0) return voices[0];
  return (
    pool.find((v) => /samantha|alex|daniel|ava|allison|google us english|natural/i.test(v.name)) ??
    pool.find((v) => v.localService) ??
    pool[0]
  );
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}
