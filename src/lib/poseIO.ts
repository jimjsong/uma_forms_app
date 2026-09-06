import { useEditorStore } from '../store/useEditorStore';
import { PoseKeyframe } from '../types';

export function poseKey(formId: string, stepNumber: number, target: 'chamber' | 'execution'): string {
  return `${formId}:${stepNumber}:${target}`;
}

export function overrideToKeyframe(
  formId: string,
  stepNumber: number,
  target: 'chamber' | 'execution'
): PoseKeyframe | undefined {
  const entry = useEditorStore.getState().overrides[poseKey(formId, stepNumber, target)];
  if (!entry) return undefined;
  const kf: PoseKeyframe = { bones: { ...entry.bones } };
  if (entry.rootPosition && (entry.rootPosition[0] || entry.rootPosition[1] || entry.rootPosition[2])) {
    kf.rootPosition = [...entry.rootPosition] as [number, number, number];
  }
  if (entry.rootRotationY) kf.rootRotationY = entry.rootRotationY;
  return kf;
}

export function exportFormsJson(): string {
  const { overrides } = useEditorStore.getState();
  const poses: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(overrides)) {
    const parts = key.split(':');
    const target = parts.pop()!;
    const formId = parts[0];
    const stepNumber = parseInt(parts[1], 10);
    const ref = `${formId}/step${stepNumber}/${target}`;
    const kf: Record<string, unknown> = { bones: entry.bones };
    if (entry.rootPosition && entry.rootPosition.some((v) => v !== 0)) kf.rootPosition = entry.rootPosition;
    if (entry.rootRotationY) kf.rootRotationY = entry.rootRotationY;
    poses[ref] = kf;
  }
  return JSON.stringify({ version: 1, poses }, null, 2);
}

export function importFormsJson(text: string): number {
  const data = JSON.parse(text);
  if (!data || data.version !== 1 || !data.poses) throw new Error('Expected { version: 1, poses: {...} }');
  const loaded: Record<string, { bones: Record<string, [number, number, number]>; rootPosition: [number, number, number]; rootRotationY: number }> = {};
  let count = 0;
  for (const [ref, kf] of Object.entries<Record<string, unknown>>(data.poses as Record<string, Record<string, unknown>>)) {
    const m = ref.match(/^(.+)\/step(\d+)\/(chamber|execution)$/);
    if (!m) continue;
    const key = `${m[1]}:${m[2]}:${m[3]}`;
    loaded[key] = {
      bones: (kf.bones as Record<string, [number, number, number]>) ?? {},
      rootPosition: (kf.rootPosition as [number, number, number]) ?? [0, 0, 0],
      rootRotationY: (kf.rootRotationY as number) ?? 0,
    };
    count++;
  }
  useEditorStore.setState({ overrides: loaded });
  return count;
}
