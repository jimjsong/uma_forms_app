import { create } from 'zustand';
import { PoseKeyframe } from '../types';
import { usePlayerStore } from './usePlayerStore';

export type EditingTarget = 'chamber' | 'execution';

export interface OverrideEntry {
  bones: Record<string, [number, number, number]>;
  rootPosition: [number, number, number];
  rootRotationY: number;
}

const STORAGE_KEY = '***';

function loadPersisted(): Record<string, OverrideEntry> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function persist(overrides: Record<string, OverrideEntry>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    /* storage full/unavailable — edits stay in memory */
  }
}

interface EditorState {
  mode: 'train' | 'edit';
  target: EditingTarget; // which keyframe of the current step is being edited
  // Key = `${formId}:${stepNumber}:${target}`; the step is playerStore.currentStepIndex
  overrides: Record<string, OverrideEntry>;
  smoothTransitions: boolean; // smooth pose/root morphing between steps (vs instant snap)

  toggleMode: () => void;
  setMode: (mode: 'train' | 'edit') => void;
  setTarget: (target: EditingTarget) => void;
  setJoint: (bone: string, axis: 0 | 1 | 2, value: number) => void;
  resetJoint: (bone: string) => void;
  resetStep: () => void;
  setRoot: (patch: Partial<Pick<PoseKeyframe, 'rootPosition' | 'rootRotationY'>>) => void;
  toggleSmooth: () => void;
  /** Write a full keyframe over the one being edited (seeds + persists). */
  setKeyframe: (entry: OverrideEntry) => void;
}

const emptyEntry = (): OverrideEntry => ({
  bones: {},
  rootPosition: [0, 0, 0],
  rootRotationY: 0,
});

const currentKey = (target: EditingTarget): string | null => {
  const st = usePlayerStore.getState();
  const step = st.currentForm.steps[st.currentStepIndex];
  if (!step) return null;
  return `${st.currentForm.id}:${step.stepNumber}:${target}`;
};

export const useEditorStore = create<EditorState>((set, get) => ({
  mode: 'train',
  target: 'execution',
  overrides: loadPersisted(),
  smoothTransitions: true,

  toggleMode: () => set((s) => ({ mode: s.mode === 'train' ? 'edit' : 'train' })),
  setMode: (mode) => set({ mode }),
  setTarget: (target) => set({ target }),

  setJoint: (bone, axis, value) => {
    const key = currentKey(get().target);
    if (!key) return;
    set((s) => {
      const entry = s.overrides[key] ?? emptyEntry();
      const arr: [number, number, number] = entry.bones[bone]
        ? [...(entry.bones[bone] as [number, number, number])]
        : [0, 0, 0];
      arr[axis] = value;
      const next = { ...s.overrides, [key]: { ...entry, bones: { ...entry.bones, [bone]: arr } } };
      persist(next);
      return { overrides: next };
    });
  },

  resetJoint: (bone) => {
    const key = currentKey(get().target);
    if (!key) return;
    set((s) => {
      const entry = s.overrides[key];
      if (!entry || !entry.bones[bone]) return {};
      const bones = { ...entry.bones };
      delete bones[bone];
      const next = { ...s.overrides, [key]: { ...entry, bones } };
      persist(next);
      return { overrides: next };
    });
  },

  resetStep: () => {
    const key = currentKey(get().target);
    if (!key) return;
    set((s) => {
      const next = { ...s.overrides };
      delete next[key];
      persist(next);
      return { overrides: next };
    });
  },

  setRoot: (patch) => {
    const key = currentKey(get().target);
    if (!key) return;
    set((s) => {
      const entry = s.overrides[key] ?? emptyEntry();
      const next = {
        ...s.overrides,
        [key]: {
          ...entry,
          rootPosition: patch.rootPosition ?? entry.rootPosition,
          rootRotationY: patch.rootRotationY ?? entry.rootRotationY,
        },
      };
      persist(next);
      return { overrides: next };
    });
  },

  toggleSmooth: () => set((s) => ({ smoothTransitions: !s.smoothTransitions })),

  setKeyframe: (entry) => {
    const key = currentKey(get().target);
    if (!key) return;
    const next = { ...get().overrides, [key]: entry };
    persist(next);
    set({ overrides: next });
  },
}));

/** Read the keyframe currently being edited (for copy/export). */
export function getCurrentKeyframe(): OverrideEntry {
  const s = useEditorStore.getState();
  const key = currentKey(s.target);
  const entry = key ? s.overrides[key] : undefined;
  return entry
    ? { bones: { ...entry.bones }, rootPosition: [...entry.rootPosition], rootRotationY: entry.rootRotationY }
    : emptyEntry();
}

/** Write a full keyframe over the one being edited. */
export function setCurrentKeyframe(entry: OverrideEntry) {
  const s = useEditorStore.getState();
  const key = currentKey(s.target);
  if (!key) return;
  const next = { ...s.overrides, [key]: entry };
  persist(next);
  useEditorStore.setState({ overrides: next });
}
