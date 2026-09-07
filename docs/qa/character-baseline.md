# Character Baseline & Candidate Audit

**Date:** 2026-09-07  
**Context:** Phase 1 Diagnostic Inspection & Baseline Comparison  
**Evaluator:** Automated inspection via `src/animation/rigAdapter.ts` and `src/components/debug/CharacterAudit.tsx`.

---

## 1. Candidate Asset Inventory

| Property | `public/models/sensei.glb` | `public/models/avatar.glb` |
| :--- | :--- | :--- |
| **File Size** | 3.35 MB (3,346,456 bytes) | 1.84 MB (1,838,884 bytes) |
| **SHA-256** | `63f2c779580ed70cae328287433368f8be410baa2fa0dad52165906e8944a006` | `b69cec7a5cc7dc7e1c1f19c324024d090ae06e1315441a7bce4bf236112addc1` |
| **Meshes** | 1 monolithic skinned mesh | 10 modular meshes (`Wolf3D_Body`, `Wolf3D_Outfit_Top`, etc.) |
| **Triangles** | ~10,416 | ~15,000+ (distributed across 10 submeshes) |
| **Vertices** | 11,056 | Variable per submesh |
| **Joint Count** | 65 joints | 67 joints |
| **Joint Naming** | Mixamo convention (`mixamorigHips`, `mixamorigLeftArm`, etc.) | ReadyPlayerMe convention (`Hips`, `LeftArm`, `LeftEye`, etc.) |
| **Finger Rig** | Full 5-finger bones per hand | Full 5-finger bones per hand |
| **Embedded Clips** | 0 animation tracks | 0 animation tracks |
| **Materials** | 1 (`tripo_mat_c8c2eb3f`) | 9 (`Wolf3D_Eye`, `Wolf3D_Skin`, `Wolf3D_Outfit_Top`, etc.) |
| **Textures** | 1 base color texture map | 19 texture maps |
| **Provenance** | AI-generated via Tripo3D (indicated by `tripo_mat_*` identifier) | ReadyPlayerMe avatar generator |

---

## 2. Structural & Topological Findings

### A. Uniform Patchwork Artifacts (`sensei.glb`)
- **Root Cause**: Identified as baked texture seams inside `tripo_mat_c8c2eb3f`.
- **Clay Mode Validation**: When viewed in neutral clay mode (`applyMaterialMode('clay')`), the geometric surface is uniform and the dark seams vanish completely.
- **Limitation**: AI-generated UV unwrap has discontinuous island packing, causing visible seam bleeding under standard bilinear texture filtering.

### B. Wrist & Hand Deformation
- **Knuckle & Finger Bending**: Both hands feature full 3-segment finger hierarchies (`Thumb1-3`, `Index1-3`, `Middle1-3`, `Ring1-3`, `Pinky1-3`).
- **Deformation Flaws**:
  1. Under the procedural *Barun Jumeok* fist pose, finger volumes flatten and self-intersect due to rigid linear skinning weights without dual-quaternion blending or corrective blendshapes.
  2. The wrist collapses slightly when pronating (`rotateY`) during the middle punch and chamber.
- **Rest Pose Integrity**: In the un-animated rest pose, geometry is symmetric and manifold without non-finite (NaN) joint transforms.

### C. Clothing & Attire Comparison
- `sensei.glb` features a stylized martial arts uniform (Dobok) with black belt, although with AI texture artifacts.
- `avatar.glb` features casual streetwear (jeans, sneakers, hoodie) unsuitable for authentic Kukkiwon poomsae instruction without replacing the outfit geometry.

---

## 3. Diagnostic Tooling Implemented

The diagnostic suite is now built directly into the development app:
- **Module**: [src/components/debug/CharacterAudit.tsx](file:///Users/jsong/projects/uma_forms_app/src/components/debug/CharacterAudit.tsx)
- **Adapter**: [src/animation/rigAdapter.ts](file:///Users/jsong/projects/uma_forms_app/src/animation/rigAdapter.ts)
- **Entry Points**:
  - URL Query Parameter: `http://127.0.0.1:5173/?mode=audit`
  - Header Action: Top bar **Audit** button
  - Shortcut: Press `Shift + D` anytime to toggle between Student view and Diagnostic Audit
- **Capabilities**:
  - Live model switching (`sensei.glb` vs. `avatar.glb`).
  - Isolated material modes: **Original Texture**, **Neutral Clay**, **Wireframe**.
  - **Skeleton Helper** overlay toggling bone axes and joint links.
  - Presets for 6 diagnostic poses: Rest Pose, Fist Clench Check, Middle Punch, High Block, Low Block, and Front Kick Extension.
  - Camera Presets: Front, Back, Left, Right, Top, Free Orbit.
  - Anatomical Framing: Full Body (clean mat clearance, no foot clipping), Upper Body, Hands, Feet.
  - Real-time model statistics: triangle count, vertex count, bounding box dimensions, joint counts, and non-finite transform checks.

---

## 4. Camera Orbit & Transition Fix

- **Defect Identified**: `CameraController.tsx` initialized `isTransitioningRef.current = true` on mount and in `useEffect`, but never cleared it upon reaching preset destination. OrbitControls `onStart` checked `!isTransitioningRef.current`, permanently blocking user transition to `'free'` orbit mode.
- **Resolution**: Added distance-to-target convergence detection in `useFrame`. User interaction on canvas immediately releases lock and switches preset to `'free'` without fighting orbit drag.
