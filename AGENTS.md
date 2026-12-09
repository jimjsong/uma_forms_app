# UMA Forms App — OpenCode Workspace & Biomechanical QA Gate

## Project Overview
This is a **React 19 + Vite + Three.js (`@react-three/fiber`, `@react-three/drei`)** martial arts forms (Taekwondo Poomsae) 3D training web app with a **custom procedural kinematics, deterministic timeline, and capsule body-collision engine** in `src/animation/` and `src/domain/`.

- **Active branch:** `qwen4/biomechanics-qa` (branched cleanly from `codex/uma-work`)
- **Primary LLM backend:** `system76/Qwen4-35B-A3B` (`http://192.168.1.175:8080/v1`, 128K context)
- **Key existing architecture:**
  - `src/domain/` — Pure serializable movement schema, validator, and SLERP pose resolver
  - `src/animation/bodyVolume.ts` — 6-capsule live trunk/head solid collision volume + `bodyPenetration()` + `projectOutOfBody()`
  - `src/animation/kinematics.ts` — IK PoseSolver
  - `src/animation/stepPose.ts` & `src/animation/studentPose.ts` — Authored stances, blocks, punches, kicks, and transitions
  - `src/components/debug/CharacterAudit.tsx` — Visual character audit viewer (`?mode=audit`, `Shift+D`)
  - `src/components/editor/PoseEditor.tsx` — Interactive pose editor (`?mode=editor`, `Shift+E`)
  - `scripts/blender/inspect_mesh_and_rig.py` — Headless Blender topology/rig audit script

---

## Mandatory Continuous Quality Gate

**Every single code change MUST be validated by running:**

```bash
./scripts/qa-gate.sh
```

Which enforces:
1. **Biomechanical & Collision Unit Suite (`npm test` / Vitest — 69 tests across 12 files):**
   - `src/animation/physicalConstraints.test.ts` — Sweeps every step at 50 samples/step to verify zero elbow/wrist/fist penetration into trunk/head capsules (`bodyVolume.ts`).
   - `src/animation/naturalness.test.ts` — Sweeps every step for broken joints, sudden single-frame limb teleports/jumps, and planted feet tilting off the mat.
   - `src/animation/studentPose.test.ts` — Validates punch chambering (`start.forward < 0.1 m`) and straight centerline drive (`>= 0.35 m`).
   - `src/animation/transition.test.ts` — Ensures bounded per-sample foot/limb motion (`<= 0.25 m`) across step boundaries.
   - `src/animation/kinematics.test.ts`, `readyStance.test.ts`, `playback.test.ts`, `curriculum.test.ts`, `src/domain/domain.test.ts`.
2. **TypeScript & Production Bundle Verification (`npm run build`):**
   - Zero TypeScript errors (`tsc -b`) and clean Vite + PWA build.

---

## Current Verified Status (`qwen4/biomechanics-qa`)

- **`./scripts/qa-gate.sh`:** **ALL PASS** (`70 / 70` Vitest tests across 12 files, `KNOWN_INSIDE_BODY = {}` (0 remaining collisions), clean `tsc -b && vite build`).
- **Resolved defects:**
  1. `studentPose.ts`: Deferred shoulder-relative `reach` blending in `lerpArm`/`wristFor` (fixes punch starting locked out and kick arm snaps), removed double `toWorld()` transform on wrist blends (fixes boundary jumps), fixed `projectOutOfBody` arm reach clamp (`upper->lower + lower->hand` instead of upper arm only), and fixed front-kick `AIRBORNE_LEG_POLE` singularity + flat rest foot angle.
  2. `bodyVolume.ts` & `physicalConstraints.test.ts`: Eliminated all 13 `KNOWN_INSIDE_BODY` trunk/head overlaps across all 19 Taegeuk Il Jang steps (`0.000–0.004 m` worst case) and added continuous forearm-segment vs. trunk/head and left-vs-right forearm 3D collision tests.

## Next Milestones (Continue Improving Quality)
- Validate each Taegeuk Il Jang step against official Kukkiwon reference videos (frame/pose extraction via MediaPipe/GVHMR or visual comparison).
- Complete Phase 3 from `docs/IMPLEMENTATION_STATUS.md`: replace the non-manifold Tripo3D `sensei.glb` with a clean quad-topology Dobok rig exported from Blender (`scripts/blender/`).
