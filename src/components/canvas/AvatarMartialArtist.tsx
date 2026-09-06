import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { usePlayerStore } from '../../store/usePlayerStore';


// ══════════════════════════════════════════════════════════════════════════════
// OFFICIAL KUKKIWON FIST (바른 주먹 - Barun Jumeok)
// Anatomical rotation: All 4 fingers curled 240° into palm, thumb locked tight
// across 2nd phalanges of index and middle fingers, wrist aligned flat.
// ══════════════════════════════════════════════════════════════════════════════
function applyKukkiwonFists(bones: Map<string, THREE.Bone>) {
  ['Left', 'Right'].forEach((side) => {
    const isLeft = side === 'Left';

    // 1. Four fingers rolled tightly into the palm
    ['Index', 'Middle', 'Ring', 'Pinky'].forEach((finger) => {
      const b1 = bones.get(`mixamorig${side}Hand${finger}1`);
      const b2 = bones.get(`mixamorig${side}Hand${finger}2`);
      const b3 = bones.get(`mixamorig${side}Hand${finger}3`);
      // Local X axis is the knuckle hinge axis in Mixamo/glTF
      if (b1) b1.rotateX(1.35); // 77° proximal knuckle flex
      if (b2) b2.rotateX(1.52); // 87° PIP joint flex
      if (b3) b3.rotateX(1.26); // 72° DIP joint flex into palm
    });

    // 2. Thumb locked firmly across index and middle fingers
    const t1 = bones.get(`mixamorig${side}HandThumb1`);
    const t2 = bones.get(`mixamorig${side}HandThumb2`);
    const t3 = bones.get(`mixamorig${side}HandThumb3`);
    if (t1) {
      t1.rotateX(0.35);
      t1.rotateY(isLeft ? 0.52 : -0.52);
      t1.rotateZ(isLeft ? -1.05 : 1.05);
    }
    if (t2) t2.rotateX(0.52);
    if (t3) t3.rotateX(1.05);
  });
}

export const AvatarMartialArtist = () => {
  const currentForm = usePlayerStore((s) => s.currentForm);
  const currentStepIndex = usePlayerStore((s) => s.currentStepIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const progress = usePlayerStore((s) => s.progress);
  const setProgress = usePlayerStore((s) => s.setProgress);
  const nextStep = usePlayerStore((s) => s.nextStep);
  const isLoopingStep = usePlayerStore((s) => s.isLoopingStep);
  const playbackSpeed = usePlayerStore((s) => s.playbackSpeed);
  const isMirrorMode = usePlayerStore((s) => s.isMirrorMode);


  const currentStep = currentForm.steps[currentStepIndex];

  // Load authentic martial artist sensei model
  const gltf = useGLTF('/models/sensei.glb');

  // Clone scene and cache rest poses
  const clonedScene = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.material) {
          const m = mesh.material as THREE.MeshStandardMaterial;
          m.transparent = false;
          m.opacity = 1.0;
          m.depthWrite = true;
          m.depthTest = true;
          m.side = THREE.FrontSide;
          m.roughness = 0.85;
          m.metalness = 0.02;
          m.needsUpdate = true;
        }
      }
    });
    return clone;
  }, [gltf.scene]);

  // Bone lookup cache & rest quaternions
  const bonesRef = useRef<Map<string, THREE.Bone>>(new Map());
  const restQuatsRef = useRef<Map<string, THREE.Quaternion>>(new Map());

  useEffect(() => {
    bonesRef.current.clear();
    restQuatsRef.current.clear();

    clonedScene.traverse((child) => {
      if ((child as THREE.Bone).isBone) {
        const bone = child as THREE.Bone;
        bonesRef.current.set(bone.name, bone);
        restQuatsRef.current.set(bone.name, bone.quaternion.clone());
      }
    });
  }, [clonedScene]);

  // Root reference
  const rootGroupRef = useRef<THREE.Group>(null);
  // Frame ticker: drive playback, stances, and authentic martial arts mechanics
  useFrame((_, delta) => {
    // 1. Playback progress ticker
    if (isPlaying && currentStep) {
      const stepDuration = Math.max(1.0, currentStep.endTime - currentStep.startTime);
      const newProgress = progress + (delta * playbackSpeed) / stepDuration;

      if (newProgress >= 1.0) {
        if (isLoopingStep) {
          setProgress(0);
        } else if (currentStepIndex < currentForm.steps.length - 1) {
          nextStep();
        } else {
          setProgress(1.0);
          usePlayerStore.getState().pause();
        }
      } else {
        setProgress(newProgress);
      }
    }

    if (!rootGroupRef.current || !currentStep) return;

    // 2. Floor positioning with smooth interpolation
    const [floorX, floorZ] = currentStep.floorPosition;
    const targetPos = new THREE.Vector3(floorX * 0.75, 0, floorZ * 0.75);
    rootGroupRef.current.position.lerp(targetPos, 0.15);

    // 3. Body Y rotation (heading orientation)
    const targetRotY = (currentStep.bodyRotationY * Math.PI) / 180;
    rootGroupRef.current.rotation.y = THREE.MathUtils.lerp(
      rootGroupRef.current.rotation.y,
      targetRotY,
      0.15
    );

    // ══════════════════════════════════════════════════════════════════════════
    // 5. KUKKIWON BIOMECHANICS & JOINT KINEMATICS ENGINE
    // ══════════════════════════════════════════════════════════════════════════
    const bones = bonesRef.current;
    const restQuats = restQuatsRef.current;
    if (bones.size === 0 || restQuats.size === 0) return;

    // A. Reset all bones to bind pose
    bones.forEach((bone, name) => {
      const restQ = restQuats.get(name);
      if (restQ) bone.quaternion.copy(restQ);
    });

    // B. Enforce authentic clenched martial arts fists (Barun Jumeok) on both hands
    applyKukkiwonFists(bones);

    // C. Non-linear snap curve: Preparation/Chamber (0 -> 0.55) then explosive snap (0.55 -> 1.0)
    const p = Math.min(1, Math.max(0, progress));
    // Taekwondo power curve: wind up smoothly, explode and lock at the finish
    const snap = p < 0.55
      ? 0.5 * Math.pow(p / 0.55, 1.8)
      : 0.5 + 0.5 * Math.pow((p - 0.55) / 0.45, 0.45);

    // Determine technique side: Left or Right
    const titleLower = (currentStep.englishTitle || '').toLowerCase();
    const isLeftTechnique = titleLower.includes('left');

    const actionType = currentStep.actionType;
    const isStanceForward = currentStep.stanceType === 'front';

    // Get key joints
    const spine1 = bones.get('mixamorigSpine1');
    const head = bones.get('mixamorigHead');

    const rArm = bones.get('mixamorigRightArm');
    const rForeArm = bones.get('mixamorigRightForeArm');
    const rHand = bones.get('mixamorigRightHand');

    const lArm = bones.get('mixamorigLeftArm');
    const lForeArm = bones.get('mixamorigLeftForeArm');
    const lHand = bones.get('mixamorigLeftHand');

    const lUpLeg = bones.get('mixamorigLeftUpLeg');
    const lLeg = bones.get('mixamorigLeftLeg');
    const rUpLeg = bones.get('mixamorigRightUpLeg');
    const rLeg = bones.get('mixamorigRightLeg');

    // ── STANCE KINEMATICS (앞서기 Ap-seogi / 앞굽이 Ap-kubi) ──
    if (actionType !== 'kick') {
      if (isStanceForward) {
        // Front Stance (Ap-kubi): deep 3-foot stride, lead knee bent 40°, rear leg straight
        if (isLeftTechnique) {
          if (lUpLeg) lUpLeg.rotateX(-0.55); // Left leg forward
          if (lLeg) lLeg.rotateX(0.7); // Left knee bent, shin vertical
          if (rUpLeg) rUpLeg.rotateX(0.25); // Right leg back
          if (rLeg) rLeg.rotateX(-0.05); // Right leg locked straight
        } else {
          if (rUpLeg) rUpLeg.rotateX(-0.55); // Right leg forward
          if (rLeg) rLeg.rotateX(0.7); // Right knee bent
          if (lUpLeg) lUpLeg.rotateX(0.25); // Left leg back
          if (lLeg) lLeg.rotateX(-0.05);
        }
      } else {
        // Walking Stance (Ap-seogi): natural 1.5-foot stride, slight knee softness
        if (isLeftTechnique) {
          if (lUpLeg) lUpLeg.rotateX(-0.35);
          if (lLeg) lLeg.rotateX(0.35);
          if (rUpLeg) rUpLeg.rotateX(0.18);
          if (rLeg) rLeg.rotateX(0.08);
        } else {
          if (rUpLeg) rUpLeg.rotateX(-0.35);
          if (rLeg) rLeg.rotateX(0.35);
          if (lUpLeg) lUpLeg.rotateX(0.18);
          if (lLeg) lLeg.rotateX(0.08);
        }
      }
    }

    // ── TECHNIQUES KINEMATICS ──
    if (actionType === 'punch') {
      // ══════════════════════════════════════════════════════════════════════
      // MOMTONG JIREUGI (몸통지르기 - Middle Punch)
      // Striking arm: straight centerline extension at chest level, 180° twist into palm down
      // Reaction arm (Dang-gineun Son): pulled back firmly to hip, palm up
      // ══════════════════════════════════════════════════════════════════════
      if (!isLeftTechnique) {
        // RIGHT PUNCH
        // Punching arm: Right arm
        if (rArm) {
          const az = THREE.MathUtils.lerp(0.5, -1.83, snap); // -105 deg forward
          const ax = THREE.MathUtils.lerp(1.4, 0.44, snap);  // 25 deg solar plexus height
          rArm.rotateZ(az);
          rArm.rotateX(ax);
        }
        if (rForeArm) {
          // Straight arm extension with slight protective natural flex
          rForeArm.rotateX(0.06);
        }
        if (rHand) {
          // Corkscrew twist: palm down, knuckles horizontal
          rHand.rotateY(-1.57);
        }

        // Reaction arm: Left arm (Dang-gineun Son)
        // Pulled back firmly against the hip/flank, palm UP
        if (lArm) {
          lArm.rotateX(1.4);
          lArm.rotateZ(-0.26);
        }
        if (lForeArm) {
          lForeArm.rotateZ(0.7);
          lForeArm.rotateX(0.26);
        }
        if (lHand) {
          // Palm facing UP at hip
          lHand.rotateY(-1.57);
        }

        // Hip & Torso rotation into the punch for power (Golban Hoejeon)
        if (spine1) spine1.rotateY(THREE.MathUtils.lerp(-0.15, 0.22, snap));
      } else {
        // LEFT PUNCH
        if (lArm) {
          const az = THREE.MathUtils.lerp(-0.5, 1.83, snap);
          const ax = THREE.MathUtils.lerp(1.4, 0.44, snap);
          lArm.rotateZ(az);
          lArm.rotateX(ax);
        }
        if (lForeArm) {
          lForeArm.rotateX(0.06);
        }
        if (lHand) {
          lHand.rotateY(1.57);
        }

        // Reaction arm: Right arm on hip, palm UP
        if (rArm) {
          rArm.rotateX(1.4);
          rArm.rotateZ(0.26);
        }
        if (rForeArm) {
          rForeArm.rotateZ(-0.7);
          rForeArm.rotateX(0.26);
        }
        if (rHand) {
          rHand.rotateY(1.57);
        }

        if (spine1) spine1.rotateY(THREE.MathUtils.lerp(0.15, -0.22, snap));
      }
    } else if (actionType === 'block') {
      const isHighBlock = titleLower.includes('high') || titleLower.includes('얼굴');
      const isInnerBlock = titleLower.includes('inner') || titleLower.includes('안막기');

      if (isHighBlock) {
        // ══════════════════════════════════════════════════════════════════════
        // EOLGOL MAKGI (얼굴막기 - High Block)
        // Blocking forearm held at 45° angle, 1 fist in front of forehead, knuckles out
        // Reaction hand pulled back tight against opposite hip, palm up
        // ══════════════════════════════════════════════════════════════════════
        if (isLeftTechnique) {
          if (lArm) {
            const aX = THREE.MathUtils.lerp(1.2, -1.0, snap);
            const aZ = THREE.MathUtils.lerp(0.3, 2.3, snap);
            lArm.rotateX(aX);
            lArm.rotateZ(aZ);
          }
          if (lForeArm) {
            lForeArm.rotateX(THREE.MathUtils.lerp(0.5, -0.85, snap));
          }
          if (lHand) {
            lHand.rotateY(-1.57);
          }

          // Reaction hand: Right arm on hip, palm UP
          if (rArm) { rArm.rotateX(1.4); rArm.rotateZ(0.26); }
          if (rForeArm) { rForeArm.rotateZ(-0.7); rForeArm.rotateX(0.26); }
          if (rHand) rHand.rotateY(1.57);
        } else {
          if (rArm) {
            const aX = THREE.MathUtils.lerp(1.2, -1.0, snap);
            const aZ = THREE.MathUtils.lerp(-0.3, -2.3, snap);
            rArm.rotateX(aX);
            rArm.rotateZ(aZ);
          }
          if (rForeArm) {
            rForeArm.rotateX(THREE.MathUtils.lerp(0.5, -0.85, snap));
          }
          if (rHand) {
            rHand.rotateY(1.57);
          }

          // Reaction hand: Left arm on hip, palm UP
          if (lArm) { lArm.rotateX(1.4); lArm.rotateZ(-0.26); }
          if (lForeArm) { lForeArm.rotateZ(0.7); lForeArm.rotateX(0.26); }
          if (lHand) lHand.rotateY(-1.57);
        }
      } else if (isInnerBlock) {
        // ══════════════════════════════════════════════════════════════════════
        // MOMTONG AN-MAKGI (몸통안막기 - Middle Inner Block)
        // Chamber: rear shoulder level -> inward sweep to chest centerline
        // Elbow bent 90°, fist at shoulder level, reaction hand on hip
        // ══════════════════════════════════════════════════════════════════════
        if (isLeftTechnique) {
          if (lArm) {
            const aX = THREE.MathUtils.lerp(0.2, 0.4, snap);
            const aZ = THREE.MathUtils.lerp(1.5, 0.85, snap);
            lArm.rotateX(aX);
            lArm.rotateZ(aZ);
          }
          if (lForeArm) {
            lForeArm.rotateZ(1.2);
            lForeArm.rotateX(0.7);
          }
          if (lHand) lHand.rotateY(1.57);

          if (rArm) { rArm.rotateX(1.4); rArm.rotateZ(0.26); }
          if (rForeArm) { rForeArm.rotateZ(-0.7); rForeArm.rotateX(0.26); }
          if (rHand) rHand.rotateY(1.57);
        } else {
          if (rArm) {
            const aX = THREE.MathUtils.lerp(0.2, 0.4, snap);
            const aZ = THREE.MathUtils.lerp(-1.5, -0.85, snap);
            rArm.rotateX(aX);
            rArm.rotateZ(aZ);
          }
          if (rForeArm) {
            rForeArm.rotateZ(-1.2);
            rForeArm.rotateX(0.7);
          }
          if (rHand) rHand.rotateY(-1.57);

          if (lArm) { lArm.rotateX(1.4); lArm.rotateZ(-0.26); }
          if (lForeArm) { lForeArm.rotateZ(0.7); lForeArm.rotateX(0.26); }
          if (lHand) lHand.rotateY(-1.57);
        }
      } else {
        // ══════════════════════════════════════════════════════════════════════
        // ARAE MAKGI (아래막기 - Low Block)
        // Chamber: Blocking arm crosses to opposite shoulder with knuckles facing OUT
        // Execution: Sweeps down diagonally, stopping 2 fists above lead knee, palm down
        // ══════════════════════════════════════════════════════════════════════
        if (isLeftTechnique) {
          if (lArm) {
            const aX = THREE.MathUtils.lerp(0.5, 1.15, snap);
            const aZ = THREE.MathUtils.lerp(0.8, 0.25, snap);
            lArm.rotateX(aX);
            lArm.rotateZ(aZ);
          }
          if (lForeArm) {
            const fX = THREE.MathUtils.lerp(1.5, 0.35, snap);
            lForeArm.rotateX(fX);
          }
          if (lHand) {
            lHand.rotateY(THREE.MathUtils.lerp(0.5, 1.2, snap));
          }

          // Reaction hand: Right arm at hip, palm UP
          if (rArm) {
            rArm.rotateX(THREE.MathUtils.lerp(1.1, 1.4, snap));
            rArm.rotateZ(THREE.MathUtils.lerp(0.1, 0.26, snap));
          }
          if (rForeArm) {
            rForeArm.rotateZ(-0.7);
            rForeArm.rotateX(0.26);
          }
          if (rHand) {
            rHand.rotateY(1.57);
          }
        } else {
          // Right Low Block
          if (rArm) {
            const aX = THREE.MathUtils.lerp(0.5, 1.15, snap);
            const aZ = THREE.MathUtils.lerp(-0.8, -0.25, snap);
            rArm.rotateX(aX);
            rArm.rotateZ(aZ);
          }
          if (rForeArm) {
            const fX = THREE.MathUtils.lerp(1.5, 0.35, snap);
            rForeArm.rotateX(fX);
          }
          if (rHand) {
            rHand.rotateY(THREE.MathUtils.lerp(-0.5, -1.2, snap));
          }

          // Reaction hand: Left arm at hip, palm UP
          if (lArm) {
            lArm.rotateX(THREE.MathUtils.lerp(1.1, 1.4, snap));
            lArm.rotateZ(THREE.MathUtils.lerp(-0.1, -0.26, snap));
          }
          if (lForeArm) {
            lForeArm.rotateZ(0.7);
            lForeArm.rotateX(0.26);
          }
          if (lHand) {
            lHand.rotateY(-1.57);
          }
        }
      }
    } else if (actionType === 'kick') {
      // ══════════════════════════════════════════════════════════════════════
      // ══════════════════════════════════════════════════════════════════════
      // AP CHAGI (앞차기 - Front Kick)
      // High knee chamber -> forward snap with ball of foot (Apchuk) -> re-chamber
      // Disciplined combat guard arms protecting torso & head straight
      // ══════════════════════════════════════════════════════════════════════
      let kickFlex = 0;
      let kneeSnap = 0;
      let footStrike = 0;

      if (p < 0.35) {
        // Phase 1: High Chamber (knee up to solar plexus, shin folded)
        const t = p / 0.35;
        kickFlex = t * 1.55;
        kneeSnap = t * 2.1;
      } else if (p < 0.70) {
        // Phase 2: Explosive snap forward striking with ball of foot (Apchuk)
        const t = (p - 0.35) / 0.35;
        kickFlex = 1.55;
        kneeSnap = THREE.MathUtils.lerp(2.1, 0.1, t);
        footStrike = t * 0.6;
      } else {
        // Phase 3: Fast re-chamber and plant into walking stance
        const t = (p - 0.70) / 0.30;
        kickFlex = THREE.MathUtils.lerp(1.55, 0.35, t);
        kneeSnap = THREE.MathUtils.lerp(0.1, 0.35, t);
      }

      if (!isLeftTechnique) {
        if (rUpLeg) rUpLeg.rotateX(-kickFlex);
        if (rLeg) rLeg.rotateX(kneeSnap);
        const rFoot = bones.get('mixamorigRightFoot');
        if (rFoot) rFoot.rotateX(-footStrike);

        // Left supporting leg rooted in balanced stance
        if (lUpLeg) lUpLeg.rotateX(0.15);
        if (lLeg) lLeg.rotateX(0.20);
      } else {
        if (lUpLeg) lUpLeg.rotateX(-kickFlex);
        if (lLeg) lLeg.rotateX(kneeSnap);
        const lFoot = bones.get('mixamorigLeftFoot');
        if (lFoot) lFoot.rotateX(-footStrike);

        // Right supporting leg
        if (rUpLeg) rUpLeg.rotateX(0.15);
        if (rLeg) rLeg.rotateX(0.20);
      }

      // Disciplined Taekwondo Combat Guard Arms:
      // Forearms angled upward protecting chest/solar plexus, clenched fists
      if (lArm) { lArm.rotateX(0.85); lArm.rotateZ(0.65); }
      if (lForeArm) { lForeArm.rotateZ(0.85); lForeArm.rotateX(0.65); }
      if (rArm) { rArm.rotateX(0.85); rArm.rotateZ(-0.65); }
      if (rForeArm) { rForeArm.rotateZ(-0.85); rForeArm.rotateX(0.65); }
    }

    // Keep head looking straight ahead at opponent
    if (head) {
      head.rotation.set(0, 0, 0);
    }
  });

  return (
    <group
      ref={rootGroupRef}
      scale={isMirrorMode ? [-1, 1, 1] : [1, 1, 1]}
      position={[0, 0, 0]}
    >
      {/* Authentic Martial Artist Model (Dobok, Dark Hair, Bare Feet, Native Black Belt) */}
      <primitive
        object={clonedScene}
        position={[0, 0, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[1.78, 1.78, 1.78]}
      />
    </group>
  );
};

// Preload sensei model
useGLTF.preload('/models/sensei.glb');
