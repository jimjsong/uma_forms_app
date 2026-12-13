import { useEffect, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Repeat, Zap, Volume2, VolumeX } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import {
  speakFormStep,
  stopVoiceCoach,
  subscribeVoiceStatus,
  type VoiceCoachStatus,
} from '../../utils/voiceCoach';

const SPEEDS = [0.25, 0.5, 0.75, 1.0];

export const PlayerControls = () => {
  const currentForm = usePlayerStore((s) => s.currentForm);
  const currentStepIndex = usePlayerStore((s) => s.currentStepIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextStep = usePlayerStore((s) => s.nextStep);
  const prevStep = usePlayerStore((s) => s.prevStep);
  const progress = usePlayerStore((s) => s.progress);
  const setProgress = usePlayerStore((s) => s.setProgress);
  const playbackSpeed = usePlayerStore((s) => s.playbackSpeed);
  const setSpeed = usePlayerStore((s) => s.setSpeed);
  const isLoopingStep = usePlayerStore((s) => s.isLoopingStep);
  const toggleLoop = usePlayerStore((s) => s.toggleLoop);
  const voiceCoachEnabled = usePlayerStore((s) => s.voiceCoachEnabled);
  const toggleVoiceCoach = usePlayerStore((s) => s.toggleVoiceCoach);
  const goToStep = usePlayerStore((s) => s.goToStep);
  const [voiceStatus, setVoiceStatus] = useState<VoiceCoachStatus>('idle');
  const [voiceError, setVoiceError] = useState<string | undefined>(undefined);

  useEffect(() => {
    return subscribeVoiceStatus((status, detail) => {
      setVoiceStatus(status);
      setVoiceError(detail);
    });
  }, []);

  const totalSteps = currentForm.steps.length;

  return (
    <div className="w-full max-w-2xl mx-auto px-4 py-3 bg-slate-900/90 backdrop-blur-xl border border-slate-800 rounded-3xl shadow-2xl shadow-black/60 flex flex-col gap-3">
      {/* Top Row: Scrubber & Step Indicators */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs font-medium text-slate-400">
          <span className="flex items-center gap-1.5 text-blue-400 font-semibold">
            <Zap className="w-3.5 h-3.5" />
            Step {currentStepIndex + 1} of {totalSteps}
          </span>
          <span>{Math.round(progress * 100)}%</span>
        </div>

        {/* Interactive Scrub Bar */}
        <div className="relative flex items-center group">
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={progress}
            onChange={(e) => setProgress(parseFloat(e.target.value))}
            className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500 hover:accent-blue-400 focus:outline-none"
          />
        </div>

        {/* Step dots navigation */}
        <div className="flex items-center justify-between gap-1 overflow-x-auto py-1 no-scrollbar">
          {currentForm.steps.map((step, idx) => {
            const isCurrent = idx === currentStepIndex;
            const isPast = idx < currentStepIndex;
            return (
              <button
                key={step.stepNumber}
                onClick={() => goToStep(idx)}
                title={`Step ${idx + 1}: ${step.englishTitle}`}
                className={`h-1.5 rounded-full transition-all flex-1 min-w-[12px] ${
                  isCurrent
                    ? 'bg-blue-500 scale-y-125'
                    : isPast
                    ? 'bg-slate-600 hover:bg-slate-500'
                    : 'bg-slate-800 hover:bg-slate-700'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Main Controls Row */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
        {/* Left: Speed Selector */}
        <div className="flex items-center gap-1 bg-slate-950/60 p-1 rounded-xl border border-slate-800">
          {SPEEDS.map((spd) => (
            <button
              key={spd}
              onClick={() => setSpeed(spd)}
              className={`px-2 py-1 text-xs font-semibold rounded-lg transition-all ${
                playbackSpeed === spd
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>

        {/* Center: Play / Pause / Steps */}
        <div className="flex items-center gap-3">
          {/* Previous Step */}
          <button
            onClick={prevStep}
            disabled={currentStepIndex === 0}
            title="Previous Step (Left Arrow)"
            className="p-2.5 rounded-full bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:hover:bg-slate-800 text-slate-200 transition-all active:scale-95"
          >
            <SkipBack className="w-5 h-5" />
          </button>

          {/* Main Play/Pause Button */}
          <button
            onClick={togglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="p-3.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/40 transition-all active:scale-95"
          >
            {isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 translate-x-0.5" />}
          </button>

          {/* Next Step (wraps back to Jumbi / Baro on the final step) */}
          <button
            onClick={nextStep}
            title={
              currentStepIndex === totalSteps - 1
                ? 'Return to Ready Stance / Baro (Right Arrow)'
                : 'Next Step (Right Arrow)'
            }
            className="p-2.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 transition-all active:scale-95"
          >
            <SkipForward className="w-5 h-5" />
          </button>
        </div>

        {/* Right: Voice Coach Checkbox & Step Drill Loop Toggle */}
        <div className="flex items-center gap-2">
          <label
            title={
              voiceStatus === 'error' && voiceError
                ? `Voice Coach error: ${voiceError}`
                : 'Voice Coach: speak form & position cues (V)'
            }
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all select-none border cursor-pointer ${
              voiceCoachEnabled
                ? voiceStatus === 'error'
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-800/80 text-slate-300 border-slate-700/60 hover:bg-slate-700'
            }`}
          >
            <input
              type="checkbox"
              checked={voiceCoachEnabled}
              onChange={(e) => {
                const nextEnabled = !voiceCoachEnabled;
                toggleVoiceCoach();
                if (nextEnabled) {
                  const step = currentForm.steps[currentStepIndex];
                  if (step) speakFormStep(currentForm, step, playbackSpeed);
                } else {
                  stopVoiceCoach();
                }
                e.currentTarget.blur();
              }}
              className="w-3.5 h-3.5 rounded accent-emerald-500 cursor-pointer"
            />
            {voiceCoachEnabled ? (
              <Volume2
                className={`w-3.5 h-3.5 ${
                  voiceStatus === 'speaking'
                    ? 'text-emerald-300 animate-pulse'
                    : voiceStatus === 'error'
                    ? 'text-rose-400'
                    : 'text-emerald-400'
                }`}
              />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span className="hidden sm:inline">
              {voiceCoachEnabled && voiceStatus === 'speaking' ? 'Speaking' : 'Voice'}
            </span>
          </label>

          <button
            onClick={toggleLoop}
            title="Loop Current Step for Practice"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
              isLoopingStep
                ? 'bg-amber-500 text-slate-950 font-bold shadow-md shadow-amber-500/30'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Repeat className={`w-3.5 h-3.5 ${isLoopingStep ? 'animate-spin-slow' : ''}`} />
            <span>Loop</span>
          </button>
        </div>
      </div>
    </div>
  );
};
