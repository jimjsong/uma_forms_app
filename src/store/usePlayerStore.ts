import { create } from 'zustand';
import { BeltColor, CameraPreset, Poomsae } from '../types';
import { FORMS_CATALOG, KICHO_IL_BU } from '../data/poomsaeData';

interface PlayerState {
  currentForm: Poomsae;
  currentStepIndex: number;
  isPlaying: boolean;
  progress: number; // 0 to 1 in current step
  playbackSpeed: number; // 0.25, 0.5, 0.75, 1.0
  isLoopingStep: boolean;
  cameraPreset: CameraPreset;
  isMirrorMode: boolean;
  beltColor: BeltColor;
  collarColor: 'white' | 'black';
  showFootwork: boolean;
  showStanceGuide: boolean;
  voiceCoachEnabled: boolean;

  // Actions
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (index: number) => void;
  setProgress: (progress: number) => void;
  setSpeed: (speed: number) => void;
  toggleLoop: () => void;
  setCameraPreset: (preset: CameraPreset) => void;
  toggleMirror: () => void;
  setBeltColor: (color: BeltColor) => void;
  setCollarColor: (color: 'white' | 'black') => void;
  toggleFootwork: () => void;
  toggleStanceGuide: () => void;
  toggleVoiceCoach: () => void;
  selectForm: (formId: string) => void;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentForm: KICHO_IL_BU,
  currentStepIndex: 0,
  isPlaying: false,
  progress: 0.0,
  playbackSpeed: 1.0,
  isLoopingStep: false,
  cameraPreset: 'front',
  isMirrorMode: false,
  beltColor: 'white',
  collarColor: 'white',
  showFootwork: true,
  showStanceGuide: true,
  voiceCoachEnabled: false,

  play: () => {
    const { currentForm, currentStepIndex, progress } = get();
    if (currentStepIndex >= currentForm.steps.length - 1 && progress >= 0.99) {
      set({ currentStepIndex: 0, progress: 0, isPlaying: true });
    } else {
      set({ isPlaying: true });
    }
  },
  pause: () => set({ isPlaying: false }),
  togglePlay: () => {
    const { isPlaying, currentForm, currentStepIndex, progress } = get();
    if (!isPlaying && currentStepIndex >= currentForm.steps.length - 1 && progress >= 0.99) {
      set({ currentStepIndex: 0, progress: 0, isPlaying: true });
    } else {
      set({ isPlaying: !isPlaying });
    }
  },

  nextStep: () => {
    const { currentForm, currentStepIndex } = get();
    if (currentStepIndex < currentForm.steps.length - 1) {
      set({ currentStepIndex: currentStepIndex + 1, progress: 0 });
    } else if (currentForm.steps.length > 0) {
      // Baro: wrap smoothly from the final stance back to Step 0 (Ready Stance / Jumbi).
      set({ currentStepIndex: 0, progress: 0 });
    }
  },

  prevStep: () => {
    const { currentStepIndex } = get();
    if (currentStepIndex > 0) {
      set({ currentStepIndex: currentStepIndex - 1, progress: 0 });
    }
  },

  goToStep: (index: number) => {
    const { currentForm } = get();
    if (index >= 0 && index < currentForm.steps.length) {
      set({ currentStepIndex: index, progress: 0 });
    }
  },

  setProgress: (progress: number) => set({ progress: Math.max(0, Math.min(1, progress)) }),

  setSpeed: (speed: number) => set({ playbackSpeed: speed }),

  toggleLoop: () => set((state) => ({ isLoopingStep: !state.isLoopingStep })),

  setCameraPreset: (preset: CameraPreset) => set({ cameraPreset: preset }),

  toggleMirror: () => set((state) => ({ isMirrorMode: !state.isMirrorMode })),

  setBeltColor: (color: BeltColor) => {
    set({
      beltColor: color,
      collarColor: color === 'black' ? 'black' : 'white'
    });
  },

  setCollarColor: (color: 'white' | 'black') => set({ collarColor: color }),

  toggleFootwork: () => set((state) => ({ showFootwork: !state.showFootwork })),

  toggleStanceGuide: () => set((state) => ({ showStanceGuide: !state.showStanceGuide })),

  toggleVoiceCoach: () => set((state) => ({ voiceCoachEnabled: !state.voiceCoachEnabled })),

  selectForm: (formId: string) => {
    const found = FORMS_CATALOG.find((f) => f.id === formId);
    if (found && found.steps.length > 0) {
      set({
        currentForm: found,
        currentStepIndex: 0,
        progress: 0,
        isPlaying: false
      });
    }
  }
}));
