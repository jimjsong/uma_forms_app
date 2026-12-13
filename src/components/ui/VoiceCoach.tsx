import { useEffect } from 'react';
import { usePlayerStore } from '../../store/usePlayerStore';
import {
  buildStepNarration,
  isSpeechSynthesisSupported,
  selectPreferredVoice,
} from '../../utils/voiceCoach';

/**
 * Optional Web Speech synthesis narrator that explains the form and each
 * position whenever the user enables the Voice Coach checkbox (off by default).
 */
export const VoiceCoach = () => {
  const voiceCoachEnabled = usePlayerStore((s) => s.voiceCoachEnabled);
  const currentForm = usePlayerStore((s) => s.currentForm);
  const currentStepIndex = usePlayerStore((s) => s.currentStepIndex);
  const playbackSpeed = usePlayerStore((s) => s.playbackSpeed);

  useEffect(() => {
    if (!isSpeechSynthesisSupported()) return;
    const synth = window.speechSynthesis;

    if (!voiceCoachEnabled) {
      synth.cancel();
      return;
    }

    const step = currentForm.steps[currentStepIndex];
    if (!step) return;

    synth.cancel();

    const text = buildStepNarration(currentForm, step);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = Math.min(1.15, Math.max(0.85, 0.9 + playbackSpeed * 0.15));
    utterance.pitch = 1.0;

    const voice = selectPreferredVoice(synth.getVoices());
    if (voice) {
      utterance.voice = voice;
    }

    synth.speak(utterance);

    return () => {
      synth.cancel();
    };
  }, [voiceCoachEnabled, currentForm, currentStepIndex, playbackSpeed]);

  return null;
};
