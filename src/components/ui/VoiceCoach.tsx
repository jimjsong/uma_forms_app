import { useEffect, useRef } from 'react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { speakFormStep, stopVoiceCoach } from '../../utils/voiceCoach';

/**
 * Optional voice narrator that explains the form and each position whenever
 * the user enables the Voice Coach checkbox (off by default).
 */
export const VoiceCoach = () => {
  const voiceCoachEnabled = usePlayerStore((s) => s.voiceCoachEnabled);
  const currentForm = usePlayerStore((s) => s.currentForm);
  const currentStepIndex = usePlayerStore((s) => s.currentStepIndex);
  const playbackSpeed = usePlayerStore((s) => s.playbackSpeed);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const lastSpokenKeyRef = useRef<string | null>(null);
  const wasPlayingRef = useRef<boolean>(false);

  useEffect(() => {
    if (!voiceCoachEnabled) {
      lastSpokenKeyRef.current = null;
      wasPlayingRef.current = isPlaying;
      stopVoiceCoach();
      return;
    }

    const step = currentForm.steps[currentStepIndex];
    if (!step) return;

    const key = `${currentForm.id}:${step.stepNumber}`;
    const justStartedPlaying = isPlaying && !wasPlayingRef.current;
    wasPlayingRef.current = isPlaying;

    // Speak whenever the step changes, Voice is freshly enabled, or the user hits Play.
    if (lastSpokenKeyRef.current !== key || justStartedPlaying) {
      lastSpokenKeyRef.current = key;
      speakFormStep(currentForm, step, playbackSpeed);
    }
  }, [voiceCoachEnabled, currentForm, currentStepIndex, playbackSpeed, isPlaying]);

  useEffect(() => {
    return () => {
      stopVoiceCoach();
    };
  }, []);

  return null;
};
