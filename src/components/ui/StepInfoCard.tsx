import { useState } from 'react';
import { ChevronUp, ChevronDown, Shield, Sparkles, Volume2, Info } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';

export const StepInfoCard = () => {
  // Keep expanded on desktop, start compact on narrow/mobile viewports so the
  // card never obscures the 3D instructor's head and upper body.
  const [isExpanded, setIsExpanded] = useState(
    () => (typeof window === 'undefined' ? true : window.innerWidth >= 640)
  );
  const currentForm = usePlayerStore((s) => s.currentForm);
  const currentStepIndex = usePlayerStore((s) => s.currentStepIndex);
  const currentStep = currentForm.steps[currentStepIndex];

  if (!currentStep) return null;

  return (
    <div className="absolute top-16 left-4 sm:top-20 sm:left-6 z-20 w-[calc(100%-5.5rem)] sm:w-96 max-w-sm">
      <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800 rounded-2xl shadow-2xl shadow-black/60 overflow-hidden transition-all">
        {/* Header Bar */}
        <div
          onClick={() => setIsExpanded(!isExpanded)}
          className="p-3.5 flex items-center justify-between cursor-pointer hover:bg-slate-800/40 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-blue-600/30 border border-blue-500/40 text-blue-400 font-bold text-xs">
              {currentStep.stepNumber}
            </span>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight leading-tight">
                {currentStep.englishTitle}
              </h2>
              <p className="text-xs text-blue-300/80 font-medium">
                {currentStep.koreanTitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {currentStep.kiahp && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-red-500/20 text-red-400 border border-red-500/40 animate-pulse">
                <Volume2 className="w-3 h-3" />
                기합!
              </span>
            )}
            <button className="text-slate-400 hover:text-white p-1">
              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Expanded Educational Details */}
        {isExpanded && (
          <div className="px-3.5 pb-3.5 flex flex-col gap-3 border-t border-slate-800/80 text-xs">
            {/* Stance & Weight Distribution */}
            <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span className="flex items-center gap-1 text-slate-400">
                  <Shield className="w-3.5 h-3.5 text-blue-400" />
                  Stance:
                </span>
                <span className="text-slate-200">{currentStep.stanceEnglish}</span>
              </div>

              {/* Weight Distribution Meter */}
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                  <span>Front: {currentStep.weightDistribution.frontPercent}%</span>
                  <span>Rear: {currentStep.weightDistribution.rearPercent}%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden flex">
                  <div
                    style={{ width: `${currentStep.weightDistribution.frontPercent}%` }}
                    className="bg-blue-500 h-full"
                  />
                  <div
                    style={{ width: `${currentStep.weightDistribution.rearPercent}%` }}
                    className="bg-slate-600 h-full"
                  />
                </div>
              </div>
            </div>

            {/* Chambering & Preparation Cue */}
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-amber-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                Chamber (Preparation):
              </span>
              <p className="text-slate-300 leading-relaxed bg-slate-950/40 p-2 rounded-lg border border-slate-800/50">
                {currentStep.chamberCue}
              </p>
            </div>

            {/* Execution Cue */}
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1">
                <Info className="w-3 h-3" />
                Execution & Focus:
              </span>
              <p className="text-slate-300 leading-relaxed bg-slate-950/40 p-2 rounded-lg border border-slate-800/50">
                {currentStep.executionCue}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
