/**
 * Store-level smoke test: editor store + pose IO roundtrip + renderer wiring
 * (no WebGL). Run via esbuild bundle (imports react-three deps for the
 * renderer-wiring checks only).
 */
import { useEditorStore, getCurrentKeyframe, setCurrentKeyframe } from '../../store/useEditorStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { exportFormsJson, importFormsJson, poseKey } from '../poseIO';
import { resolveStepPoses } from '../poseResolve';

let failures = 0;
const check = (name: string, cond: boolean, detail = '') => {
  if (!cond) {
    failures++;
    console.log(`FAIL: ${name} ${detail}`);
  } else {
    console.log(`ok: ${name}`);
  }
};

// ── 1. Override priority ──
const form = usePlayerStore.getState().currentForm;
const step1 = form.steps[0];

// Baseline: no overrides -> falls through to procedural bake
useEditorStore.setState({ overrides: {}, mode: 'edit' });
const baked = resolveStepPoses(form.id, step1);
check('procedural fallback when no overrides', !!baked.execution && Object.keys(baked.execution.bones).length > 0);

// Set an override -> resolveStepPoses must use it
useEditorStore.getState().setTarget('execution');
usePlayerStore.setState({ currentStepIndex: 0 });
useEditorStore.getState().setJoint('mixamorigLeftArm', 2, 0.5);
const withOverride = resolveStepPoses(form.id, step1);
check(
  'override wins over procedural',
  JSON.stringify(withOverride.execution?.bones) === JSON.stringify({ mixamorigLeftArm: [0, 0, 0.5] }),
  JSON.stringify(withOverride.execution?.bones)
);

// ── 2. Keyed storage ──
const key = poseKey(form.id, 1, 'execution');
check('override stored under form:step:target key', !!useEditorStore.getState().overrides[key]);

// ── 3. Export/import roundtrip ──
const json = exportFormsJson();
const reparsed = JSON.parse(json);
check('export has version 1', reparsed.version === 1);
check(
  'export ref format formId/stepN/target',
  !!reparsed.poses[`${form.id}/step1/execution`],
  JSON.stringify(Object.keys(reparsed.poses))
);

useEditorStore.setState({ overrides: {} });
const n = importFormsJson(json);
check('import restores key count', n === 1, `n=${n}`);
check(
  'imported value equals original',
  JSON.stringify(useEditorStore.getState().overrides[key]?.bones) === JSON.stringify({ mixamorigLeftArm: [0, 0, 0.5] })
);

// ── 4. getCurrentKeyframe / setCurrentKeyframe ──
setCurrentKeyframe({ bones: { mixamorigHead: [0.1, 0.2, 0.3] }, rootPosition: [0.2, 0, 0.1], rootRotationY: 0.5 });
const cur = getCurrentKeyframe();
check('setCurrentKeyframe roundtrips', JSON.stringify(cur.bones) === JSON.stringify({ mixamorigHead: [0.1, 0.2, 0.3] }));
check('root fields roundtrip', cur.rootPosition[0] === 0.2 && cur.rootRotationY === 0.5);
const resolvedRoot = resolveStepPoses(form.id, step1);
check('rootRotationY reaches resolved pose', resolvedRoot.execution?.rootRotationY === 0.5);

// ── 5. resetStep clears only current keyframe ──
useEditorStore.getState().setTarget('chamber');
useEditorStore.getState().setJoint('mixamorigNeck', 1, 0.3);
const chamberKey = poseKey(form.id, 1, 'chamber');
useEditorStore.getState().setTarget('execution');
useEditorStore.getState().resetStep();
check('resetStep clears target (execution)', !useEditorStore.getState().overrides[poseKey(form.id, 1, 'execution')]);
check('resetStep leaves chamber intact', !!useEditorStore.getState().overrides[chamberKey]);

// ── 6. Form switch resets step index ──
const other = usePlayerStore.getState().currentForm;
usePlayerStore.setState({ currentStepIndex: 5 });
usePlayerStore.getState().selectForm(other.id);
check('selectForm resets step index + pauses', usePlayerStore.getState().currentStepIndex === 0 && !usePlayerStore.getState().isPlaying);

if (failures === 0) {
  console.log('PASS: store smoke OK');
} else {
  console.log(`${failures} FAILURES`);
  process.exit(1);
}
