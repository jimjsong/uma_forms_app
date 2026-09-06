export type CameraPreset = 'front' | 'side-left' | 'side-right' | 'top' | 'free';

export type BeltColor = 'white' | 'yellow' | 'green' | 'blue' | 'red' | 'black';

export type TargetArea = 'low' | 'middle' | 'high';

export interface PoomsaeStep {
  stepNumber: number;
  koreanTitle: string;
  englishTitle: string;
  stanceKorean: string;
  stanceEnglish: string;
  weightDistribution: {
    frontPercent: number;
    rearPercent: number;
  };
  techniqueKorean: string;
  techniqueEnglish: string;
  targetArea: TargetArea;
  chamberCue: string;
  executionCue: string;
  kiahp: boolean;
  startTime: number;
  endTime: number;
  // Floor movement delta from previous step: [dx, dz] in meters, and rotation angle in degrees
  floorPosition: [number, number]; // [x, z] coordinates relative to starting mark
  bodyRotationY: number; // in radians or degrees
  stanceType: 'walking' | 'front' | 'back' | 'tiger' | 'ready' | 'charyeot';
  actionType: 'block' | 'punch' | 'kick' | 'strike' | 'ready';
}

export interface Poomsae {
  id: string;
  name: string;
  koreanName: string;
  meaning: string;
  beltLevel: string;
  trigram: string; // Trigram symbol e.g. ☰
  totalSteps: number;
  steps: PoomsaeStep[];
}
