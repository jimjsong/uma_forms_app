import type { Poomsae, PoomsaeStep } from '../types';

/** Normalize terms so speech synthesis pronounces them naturally. */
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

const ASSET_BASE = import.meta.env.BASE_URL || '/';

export const KIHAP_SFX_URL = `${ASSET_BASE}audio/sfx/kihap.mp3`;

/** Public URL for a pre-synthesized step MP3 clip (works in open-source Chromium, Safari, Chrome, iOS, Android). */
export function stepAudioUrl(formId: string, stepNumber: number): string {
  return `${ASSET_BASE}audio/${formId}/step-${stepNumber}.mp3`;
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

export type VoiceCoachStatus = 'idle' | 'speaking' | 'error';

type StatusListener = (status: VoiceCoachStatus, detail?: string) => void;
const statusListeners = new Set<StatusListener>();
let currentStatus: VoiceCoachStatus = 'idle';
let currentStatusDetail: string | undefined;

function emitStatus(status: VoiceCoachStatus, detail?: string): void {
  currentStatus = status;
  currentStatusDetail = detail;
  statusListeners.forEach((fn) => fn(status, detail));
}

export function subscribeVoiceStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  listener(currentStatus, currentStatusDetail);
  return () => {
    statusListeners.delete(listener);
  };
}

/**
 * Returns true while the current position's narration is actively playing (or
 * still starting up within the initial load grace window), so continuous
 * playback can hold the finished stance until the explanation ends.
 */
export function isVoiceCoachSpeaking(): boolean {
  if (currentStatus === 'speaking') {
    if (sharedAudio && sharedAudio.ended) {
      emitStatus('idle');
      return false;
    }
    return true;
  }
  if (pendingSpeechTimer !== null || activeUtterance !== null) {
    return true;
  }
  // Brief grace window while HTMLAudioElement starts loading/buffering a newly triggered clip.
  if (activeSpokenKey !== null && Date.now() - activeSpokenAt < 800) {
    return true;
  }
  return false;
}

// Shared HTMLAudioElement so toggling Voice or hitting Play unlocks autoplay in
// the user gesture and subsequent step changes play reliably without overlap.
let sharedAudio: HTMLAudioElement | null = null;
let kihapAudio: HTMLAudioElement | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let pendingSpeechTimer: number | null = null;
let activeSpokenKey: string | null = null;
let activeSpokenAt = 0;

/**
 * Plays the standalone Kihap! shout sound effect at the punch apex of Kihap
 * steps (independent of the optional Voice Coach narration toggle).
 */
export function playKihapSfx(): void {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
  if (!kihapAudio) {
    kihapAudio = new Audio(`${KIHAP_SFX_URL}?v=2`);
    kihapAudio.preload = 'auto';
  }
  kihapAudio.pause();
  kihapAudio.currentTime = 0;
  kihapAudio.volume = 1.0;
  kihapAudio.muted = false;
  const playPromise = kihapAudio.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {
      // Autoplay blocked before user interaction; silently ignore.
    });
  }
}

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = 'auto';
  }
  return sharedAudio;
}

export function stopVoiceCoach(): void {
  activeSpokenKey = null;
  if (pendingSpeechTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(pendingSpeechTimer);
    pendingSpeechTimer = null;
  }
  if (sharedAudio) {
    sharedAudio.pause();
    sharedAudio.currentTime = 0;
  }
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
  activeUtterance = null;
  emitStatus('idle');
}

function speakWithWebSpeech(text: string, rate: number): void {
  if (!isSpeechSynthesisSupported()) {
    emitStatus('error', 'Audio playback unavailable in this browser');
    return;
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  if (synth.paused) synth.resume();

  // Defer slightly after cancel() to avoid Chromium/macOS silently dropping utterances.
  pendingSpeechTimer = window.setTimeout(() => {
    pendingSpeechTimer = null;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = rate;
    utterance.pitch = 1.0;
    const voice = selectPreferredVoice(synth.getVoices());
    if (voice) utterance.voice = voice;
    activeUtterance = utterance;
    utterance.onstart = () => emitStatus('speaking');
    utterance.onend = () => {
      if (activeUtterance === utterance) {
        activeUtterance = null;
        emitStatus('idle');
      }
    };
    utterance.onerror = (e) => {
      emitStatus('error', e.error || 'Speech synthesis failed');
    };
    synth.speak(utterance);
  }, 60);
}

/**
 * Plays the pre-synthesized M4A narration clip for this step, falling back to
 * Web Speech synthesis if no pre-rendered audio file exists for the form.
 */
export function speakFormStep(form: Poomsae, step: PoomsaeStep, playbackSpeed: number): void {
  const key = `${form.id}:${step.stepNumber}`;
  const now = Date.now();
  // Avoid double-trigger stutter when both the click handler (for autoplay unlock)
  // and the reactive useEffect fire on the same tick for the same step.
  if (activeSpokenKey === key && now - activeSpokenAt < 300) {
    return;
  }

  stopVoiceCoach();
  activeSpokenKey = key;
  activeSpokenAt = now;
  const rate = Math.min(1.15, Math.max(0.85, 0.9 + playbackSpeed * 0.15));
  const audio = getSharedAudio();
  const text = buildStepNarration(form, step);

  if (!audio) {
    speakWithWebSpeech(text, rate);
    return;
  }

  audio.src = stepAudioUrl(form.id, step.stepNumber);
  audio.volume = 1.0;
  audio.muted = false;
  audio.playbackRate = rate;
  audio.onplaying = () => emitStatus('speaking');
  audio.onended = () => {
    activeSpokenKey = null;
    emitStatus('idle');
  };
  audio.onerror = () => {
    activeSpokenKey = null;
    emitStatus('error', 'Audio clip decode error');
    speakWithWebSpeech(text, rate);
  };
  audio.load();
  const playPromise = audio.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('VoiceCoach audio.play() blocked or unsupported, falling back to Web Speech:', err);
      emitStatus('error', msg);
      speakWithWebSpeech(text, rate);
    });
  }
}
