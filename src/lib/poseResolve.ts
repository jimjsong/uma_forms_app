import { PoomsaeStep, PoseKeyframe } from '../types';
import { useEditorStore } from '../store/useEditorStore';
import { poseKey } from '../lib/poseIO';
import { extractStepPoses } from './extractPoses';

const bakeCache = new Map<string, { chamber?: PoseKeyframe; execution?: PoseKeyframe }>();

/** Procedural kinematics baked to static keyframes (computed once per step). */
function bakedForStep(formId: string, step: PoomsaeStep) {
  const key = `${formId}:${step.stepNumber}`;
  let baked = bakeCache.get(key);
  if (!baked) {
    baked = extractStepPoses(step);
    bakeCache.set(key, baked);
  }
  return baked;
}

function editorKeyframe(
  formId: string,
  step: PoomsaeStep,
  target: 'chamber' | 'execution'
): PoseKeyframe | undefined {
  const entry = useEditorStore.getState().overrides[poseKey(formId, step.stepNumber, target)];
  if (!entry || Object.keys(entry.bones).length === 0) return undefined;
  const bones: Record<string, [number, number, number]> = {};
  for (const [k, v] of Object.entries(entry.bones)) {
    bones[k.startsWith('mixamorig') ? k : `mixamorig${k}`] = v;
  }
  const kf: PoseKeyframe = { bones };
  if (entry.rootPosition?.some((v) => v !== 0)) kf.rootPosition = entry.rootPosition;
  if (entry.rootRotationY) kf.rootRotationY = entry.rootRotationY;
  return kf;
}

/**
 * Resolve the chamber/execution keyframes for a step.
 * Priority: Editor overrides (live working set) > step's baked chamberPose/
 * executionPose (imported poses.json) > procedural kinematics flattened once.
 */
export function resolveStepPoses(
  formId: string,
  step: PoomsaeStep
): { chamber?: PoseKeyframe; execution?: PoseKeyframe } {
  const chamber = editorKeyframe(formId, step, 'chamber');
  const execution = editorKeyframe(formId, step, 'execution');
  if (chamber || execution) return { chamber, execution };
  if (step.chamberPose || step.executionPose) {
    return { chamber: step.chamberPose, execution: step.executionPose };
  }
  return bakedForStep(formId, step);
}
