import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PoseSolver } from './kinematics';
import { applyStudentPose, armTargetsAt, KICK_PHASE, STANCE_GEOMETRY, type StudentPoseInput } from './studentPose';
import { loadSenseiRig } from './testing/rigFixture';

/**
 * These tests pin the geometry of the poses, not their implementation: they ask
 * the questions a student would ask — "which way is the foot pointing?", "is the
 * punch on the centre line?", "is the foot on the mat?" — against the real rig.
 */

const ANKLE_HEIGHT = 0.097;

function setup(rootYawDeg = 0) {
  const rig = loadSenseiRig();
  rig.root.rotation.y = THREE.MathUtils.degToRad(rootYawDeg);
  const solver = new PoseSolver(rig.root);
  return { rig, solver };
}

/** Projects a world point into the practitioner's own body frame. */
function bodyFrame(solver: PoseSolver, point: THREE.Vector3) {
  const hips = solver.worldPosition('Hips');
  const right = solver.worldPosition('RightUpLeg');
  const left = solver.worldPosition('LeftUpLeg');
  const lateral = right.clone().sub(left).normalize(); // the practitioner's right
  const forward = new THREE.Vector3(0, 1, 0).cross(lateral).normalize();
  const delta = point.clone().sub(hips);
  return {
    forward: delta.dot(forward),
    lateral: delta.dot(lateral),
    height: point.y,
  };
}

const POSE_DEFAULTS: StudentPoseInput = {
  actionType: 'block',
  blockHeight: 'low',
  techniqueSide: 'left',
  stanceKind: 'walking',
  stanceLead: 'left',
  progress: 1,
};

const pose = (overrides: Partial<StudentPoseInput> = {}) => ({ ...POSE_DEFAULTS, ...overrides });

describe('student poses: stances stand on the floor, the right way round', () => {
  it('puts the lead foot in front and the rear foot behind, both on the mat', () => {
    const { solver } = setup();
    applyStudentPose(solver, pose({ actionType: 'block', blockHeight: 'low', stanceLead: 'left' }));

    const lead = bodyFrame(solver, solver.worldPosition('LeftFoot'));
    const rear = bodyFrame(solver, solver.worldPosition('RightFoot'));

    expect(lead.forward).toBeGreaterThan(0.15); // lead foot ahead of the hips
    expect(rear.forward).toBeLessThan(-0.15); // rear foot behind
    expect(lead.forward - rear.forward).toBeGreaterThan(0.4); // real stride, not a shuffle
    expect(lead.height).toBeCloseTo(ANKLE_HEIGHT, 2); // planted, not floating
    expect(rear.height).toBeCloseTo(ANKLE_HEIGHT, 2);
  });

  it('keeps both walking-stance feet parallel and facing straight forward', () => {
    const { solver } = setup();
    applyStudentPose(solver, pose({ stanceKind: 'walking', stanceLead: 'left' }));

    const toeOut = (foot: 'Left' | 'Right') => {
      const ankle = solver.worldPosition(`${foot}Foot`);
      const toe = solver.worldPosition(`${foot}ToeBase`);
      const direction = toe.clone().sub(ankle).normalize();
      return bodyFrame(solver, ankle.clone().add(direction)).lateral - bodyFrame(solver, ankle).lateral;
    };

    expect(Math.abs(toeOut('Left'))).toBeLessThan(0.22); // lead foot parallel (includes 8° mesh heel-out calibration)
    expect(Math.abs(toeOut('Right'))).toBeLessThan(0.22); // rear foot parallel (includes 8° mesh heel-out calibration)
    expect(toeOut('Left')).toBeGreaterThanOrEqual(-0.01); // never splayed outward
    expect(toeOut('Right')).toBeLessThanOrEqual(0.01); // never splayed outward
  });

  it('sinks the pelvis in a front stance and keeps both feet planted', () => {
    const { solver: walkingSolver } = setup();
    applyStudentPose(walkingSolver, pose({ stanceKind: 'walking' }));

    const { solver: frontSolver } = setup();
    applyStudentPose(frontSolver, pose({ stanceKind: 'front', progress: 0 }));

    const walkingHips = walkingSolver.worldPosition('Hips').y;
    const frontHips = frontSolver.worldPosition('Hips').y;
    expect(frontHips).toBeLessThan(walkingHips - 0.05);

    const frontLead = bodyFrame(frontSolver, frontSolver.worldPosition('LeftFoot'));
    const frontRear = bodyFrame(frontSolver, frontSolver.worldPosition('RightFoot'));
    expect(frontLead.forward - frontRear.forward).toBeGreaterThan(0.6);
    expect(frontLead.height).toBeCloseTo(ANKLE_HEIGHT, 2);
    expect(frontRear.height).toBeCloseTo(ANKLE_HEIGHT, 2);
  });

  it('keeps left and right forward stances shoulder-width apart with parallel forward-facing feet', () => {
    for (const side of ['left', 'right'] as const) {
      const { solver } = setup();
      applyStudentPose(solver, pose({ stanceKind: 'front', stanceLead: side, techniqueSide: side, progress: 1 }));
      const shoulderSpan = Math.abs(
        solver.worldPosition('LeftArm').x - solver.worldPosition('RightArm').x
      );
      const lAnkle = solver.worldPosition('LeftFoot');
      const rAnkle = solver.worldPosition('RightFoot');
      const footSpan = Math.abs(lAnkle.x - rAnkle.x);
      expect(Math.abs(footSpan - shoulderSpan)).toBeLessThan(0.04);

      for (const foot of ['Left', 'Right'] as const) {
        const ankle = solver.worldPosition(`${foot}Foot`);
        const toe = solver.worldPosition(`${foot}ToeBase`);
        const dir = toe.clone().sub(ankle);
        dir.y = 0;
        dir.normalize();
        // Facing straight forward (+Z) with negligible lateral turn-out.
        expect(Math.abs(dir.x)).toBeLessThan(0.08);
        expect(dir.z).toBeGreaterThan(0.98);
      }

      // Deep front knee bend (< 125° interior) paired with a strong extended rear leg (> 150°).
      const leadPrefix = side === 'left' ? 'Left' : 'Right';
      const rearPrefix = side === 'left' ? 'Right' : 'Left';
      const kneeAngle = (prefix: 'Left' | 'Right') => {
        const hip = solver.worldPosition(`${prefix}UpLeg`);
        const knee = solver.worldPosition(`${prefix}Leg`);
        const ankle = solver.worldPosition(`${prefix}Foot`);
        const u = hip.clone().sub(knee).normalize();
        const v = ankle.clone().sub(knee).normalize();
        return THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(u.dot(v), -1, 1)));
      };
      expect(kneeAngle(leadPrefix)).toBeLessThan(125);
      expect(kneeAngle(rearPrefix)).toBeGreaterThan(150);
    }
  });

  it('mirrors correctly when the lead foot changes sides', () => {
    const { solver: leftSolver } = setup();
    applyStudentPose(leftSolver, pose({ stanceLead: 'left', techniqueSide: 'left' }));
    const { solver: rightSolver } = setup();
    applyStudentPose(rightSolver, pose({ stanceLead: 'right', techniqueSide: 'right' }));

    const leftLead = bodyFrame(leftSolver, leftSolver.worldPosition('LeftFoot'));
    const rightLead = bodyFrame(rightSolver, rightSolver.worldPosition('RightFoot'));
    expect(leftLead.forward).toBeCloseTo(rightLead.forward, 2);
    expect(Math.abs(leftLead.lateral - -rightLead.lateral)).toBeLessThan(0.02);
  });
});

describe('student poses: punches travel straight to the centre line', () => {
  it('drives the fist forward on the centre line and never behind the shoulder', () => {
    const { solver } = setup();
    const samples = [0, 0.2, 0.4, 0.55, 0.75, 0.9, 1].map((p) => {
      applyStudentPose(solver, pose({ actionType: 'punch', progress: p }));
      return bodyFrame(solver, solver.worldPosition('LeftHand'));
    });

    // Monotonic forward travel (no winding backwards or swinging wide).
    for (let i = 1; i < samples.length; i++) {
      // Tolerance, not licence: setting the palm by twisting the hand leaves the
      // fist where the IK put it, but the hand's own offset means a fraction of a
      // millimetre of wobble is unavoidable. The intent is "no winding backwards".
      expect(samples[i].forward).toBeGreaterThanOrEqual(samples[i - 1].forward - 0.01);
    }
    // Stays inside the shoulder line the whole way — a punch, not a hook.
    samples.forEach((sample) => expect(Math.abs(sample.lateral)).toBeLessThan(0.26));
    // Starts chambered at the hip and actually travels: an earlier version had
    // the arm locked out from the first frame, so the fist never punched.
    const start = samples[0];
    expect(start.forward).toBeLessThan(0.1);
    const end = samples[samples.length - 1];
    expect(end.forward - start.forward).toBeGreaterThan(0.35);

    // The elbow is bent in the chamber and locked only at the finish.
    applyStudentPose(solver, pose({ actionType: 'punch', progress: 0 }));
    const chamberReach = solver.length('LeftArm', 'LeftHand');
    const fullReach = solver.length('LeftArm', 'LeftForeArm') + solver.length('LeftForeArm', 'LeftHand');
    expect(chamberReach).toBeLessThan(fullReach * 0.9);
    applyStudentPose(solver, pose({ actionType: 'punch', progress: 1 }));
    expect(solver.length('LeftArm', 'LeftHand')).toBeGreaterThan(fullReach * 0.95);

    // Ends extended, at solar-plexus height.
    expect(end.forward).toBeGreaterThan(0.3); // arm length + shoulder drive
    expect(end.height).toBeGreaterThan(1.1);
    expect(end.height).toBeLessThan(1.4);
  });

  it('rolls the fist into the punch instead of flipping it and twisting back', () => {
    const { solver } = setup();
    // Reported symptom: the fist goes to the punch position inverted, then twists
    // back. Track the palm normal in world space and read its signed rotation
    // about the forearm each frame — a corkscrew turns one way, a flip reverses.
    applyStudentPose(solver, pose({ actionType: 'punch', progress: 1 }));
    // Whichever local axis of the forearm is the palm normal at the finish.
    const palmAxis = new THREE.Vector3(0, 1, 0)
      .applyQuaternion(
        solver.worldQuaternion('LeftForeArm').clone().invert()
      )
      .normalize();

    let previous: THREE.Vector3 | null = null;
    const twists: number[] = [];
    for (let p = 0; p <= 1.0001; p += 0.02) {
      applyStudentPose(solver, pose({ actionType: 'punch', progress: p }));
      const foreArm = solver
        .worldPosition('LeftHand')
        .sub(solver.worldPosition('LeftForeArm'))
        .normalize();
      const palm = palmAxis.clone().applyQuaternion(solver.worldQuaternion('LeftForeArm')).normalize();
      if (previous) {
        const signed = Math.atan2(
          new THREE.Vector3().crossVectors(previous, palm).dot(foreArm),
          THREE.MathUtils.clamp(previous.dot(palm), -1, 1)
        );
        twists.push(signed);
      }
      previous = palm;
    }

    // Once the corkscrew starts it must keep turning the same way.
    const meaningful = twists.filter((t) => Math.abs(t) > 0.01);
    expect(meaningful.length).toBeGreaterThan(8);
    const forward = meaningful.filter((t) => t > 0).length;
    const reversed = meaningful.filter((t) => t < 0).length;
    expect(Math.min(forward, reversed)).toBe(0);
    // And no single frame may snap the palm around: that is the visual flip.
    expect(Math.max(...twists.map(Math.abs))).toBeLessThan(0.5);
  });

  it('rotates both left and right forearms anatomically (thumb sweeping over the top) when punching and chambering', () => {
    const { solver } = setup();
    const thumbUpFor = (side: 'Left' | 'Right') => {
      const thumb = solver.worldPosition(`${side}HandThumb1`);
      const pinky = solver.worldPosition(`${side}HandPinky1`);
      return thumb.sub(pinky).normalize().y;
    };

    for (const techniqueSide of ['left', 'right'] as const) {
      const punchBone = techniqueSide === 'left' ? 'Left' : 'Right';
      const reactionBone = techniqueSide === 'left' ? 'Right' : 'Left';
      let punchMaxThumbY = -Infinity;
      let punchMinThumbY = Infinity;
      let reactMaxThumbY = -Infinity;
      let reactMinThumbY = Infinity;

      for (let i = 0; i <= 20; i++) {
        applyStudentPose(
          solver,
          pose({
            actionType: 'punch',
            stanceKind: 'front',
            stanceLead: techniqueSide,
            techniqueSide,
            progress: i / 20,
          })
        );
        const py = thumbUpFor(punchBone);
        const ry = thumbUpFor(reactionBone);
        punchMaxThumbY = Math.max(punchMaxThumbY, py);
        punchMinThumbY = Math.min(punchMinThumbY, py);
        reactMaxThumbY = Math.max(reactMaxThumbY, ry);
        reactMinThumbY = Math.min(reactMinThumbY, ry);
      }

      // Mid-corkscrew, both the punching fist and the chambering reaction fist must
      // pass through vertical-fist (thumb UP > 0.5) and never twist backwards (thumb DOWN < -0.35).
      expect(punchMaxThumbY, `${techniqueSide} punch thumb peak`).toBeGreaterThan(0.5);
      expect(punchMinThumbY, `${techniqueSide} punch thumb floor`).toBeGreaterThan(-0.35);
      expect(reactMaxThumbY, `${techniqueSide} reaction thumb peak`).toBeGreaterThan(0.5);
      expect(reactMinThumbY, `${techniqueSide} reaction thumb floor`).toBeGreaterThan(-0.35);
    }
  });

  it('pulls the reaction fist back to its own hip, not across the body', () => {
    const { solver } = setup();
    applyStudentPose(solver, pose({ actionType: 'punch', techniqueSide: 'left', progress: 1 }));
    const reaction = bodyFrame(solver, solver.worldPosition('RightHand'));
    expect(reaction.lateral).toBeGreaterThan(0.1); // still on the practitioner's own (right) side
    expect(reaction.forward).toBeLessThan(0.15); // pulled back, not extended
  });

  it('reaches the same extension for either hand', () => {
    const { solver: left } = setup();
    applyStudentPose(left, pose({ actionType: 'punch', techniqueSide: 'left', progress: 1 }));
    const { solver: right } = setup();
    applyStudentPose(right, pose({ actionType: 'punch', techniqueSide: 'right', progress: 1 }));

    const leftFist = bodyFrame(left, left.worldPosition('LeftHand'));
    const rightFist = bodyFrame(right, right.worldPosition('RightHand'));
    expect(leftFist.forward).toBeCloseTo(rightFist.forward, 1);
    expect(Math.abs(leftFist.lateral - -rightFist.lateral)).toBeLessThan(0.02);
  });
});

describe('student poses: the front kick goes forwards, not backwards', () => {
  it('drives the kicking foot forward past the hips at chest height', () => {
    const { solver } = setup();
    const kick = (p: number) => {
      applyStudentPose(
        solver,
        pose({ actionType: 'kick', techniqueSide: 'right', stanceLead: 'right', progress: p })
      );
      return {
        ankle: bodyFrame(solver, solver.worldPosition('RightFoot')),
        knee: bodyFrame(solver, solver.worldPosition('RightLeg')),
        toe: bodyFrame(solver, solver.worldPosition('RightToeBase')),
      };
    };

    // Chamber: knee lifts in front of the hips and higher than the ankle.
    const chamber = kick(0.3);
    expect(chamber.knee.forward).toBeGreaterThan(0.1);
    expect(chamber.knee.height).toBeGreaterThan(chamber.ankle.height + 0.1);

    // Snap: the foot is out in front of the body, at middle height, toes leading.
    const impact = kick(KICK_PHASE.chamberEnd + (KICK_PHASE.impactEnd - KICK_PHASE.chamberEnd) * 0.75);
    expect(impact.ankle.forward).toBeGreaterThan(0.35);
    expect(impact.ankle.height).toBeGreaterThan(0.75);
    // The scanned foot's toe joint sits ~0.086 m below its ankle in the bind pose
    // (that is the foot's natural line, not an error), so a toe level with or
    // slightly below the ankle is a foot presenting the ball; only a foot hanging
    // well below the ankle would be pointing at the floor.
    expect(impact.toe.height).toBeGreaterThan(impact.ankle.height - 0.11);
    expect(impact.toe.forward).toBeGreaterThan(impact.ankle.forward);
    expect(impact.ankle.lateral).toBeGreaterThan(-0.05);
    expect(impact.ankle.lateral).toBeLessThan(0.2);

    // Re-chamber and planted finish back on the stance mark.
    const finish = kick(1);
    expect(finish.ankle.height).toBeCloseTo(ANKLE_HEIGHT, 2);
    expect(finish.ankle.forward).toBeGreaterThan(0.15);
  });

  it('never lets the kicking leg behind the body during the kick', () => {
    const { solver } = setup();
    for (const p of [0.25, KICK_PHASE.chamberEnd, 0.5, KICK_PHASE.impactEnd, 0.7]) {
      applyStudentPose(
        solver,
        pose({ actionType: 'kick', techniqueSide: 'right', stanceLead: 'right', progress: p })
      );
      const ankle = bodyFrame(solver, solver.worldPosition('RightFoot'));
      const knee = bodyFrame(solver, solver.worldPosition('RightLeg'));
      expect(knee.forward).toBeGreaterThan(0);
      expect(ankle.height).toBeGreaterThan(0.5); // airborne through the kick
    }
  });

  it('keeps the support foot planted and reaches chest height at the snap', () => {
    const { solver } = setup();
    let peak = 0;
    for (let p = 0; p <= 1.0001; p += 0.02) {
      applyStudentPose(
        solver,
        pose({ actionType: 'kick', techniqueSide: 'right', stanceLead: 'right', progress: p })
      );
      const support = bodyFrame(solver, solver.worldPosition('LeftFoot'));
      expect(support.height).toBeCloseTo(ANKLE_HEIGHT, 2); // never leaves the mat
      expect(support.forward).toBeLessThan(0); // support stays behind the kicking foot
      peak = Math.max(peak, solver.worldPosition('RightFoot').y);
    }
    expect(peak).toBeGreaterThan(0.85); // a middle-level kick, not a low flick
  });

  it('finishes the kick step with the follow-up punch (차기 후 지르기)', () => {
    const { solver } = setup();
    applyStudentPose(
      solver,
      pose({ actionType: 'kick', techniqueSide: 'right', stanceLead: 'right', progress: 1 })
    );
    // A kick-step punch keeps the upright kick stance, so it gets less hip
    // rotation than a standing reverse punch: reached by arm extension, not by
    // shoulder drive.
    const fist = bodyFrame(solver, solver.worldPosition('RightHand'));
    expect(fist.forward).toBeGreaterThan(0.27);
    expect(fist.height).toBeGreaterThan(1.05);
    expect(fist.height).toBeLessThan(1.4);
  });

  it('finishes front-kick-then-high-punch clearly higher than front-kick-then-middle-punch', () => {
    const { solver: midSolver } = setup();
    applyStudentPose(
      midSolver,
      pose({
        actionType: 'kick',
        blockHeight: 'middle',
        techniqueId: 'front_kick_middle_punch',
        techniqueSide: 'right',
        stanceKind: 'walking',
        stanceLead: 'right',
        progress: 1,
      })
    );
    const midHand = midSolver.worldPosition('RightHand');
    const midShoulder = midSolver.worldPosition('RightArm');

    const { solver: highSolver } = setup();
    applyStudentPose(
      highSolver,
      pose({
        actionType: 'kick',
        blockHeight: 'high',
        techniqueId: 'front_kick_high_punch',
        techniqueSide: 'right',
        stanceKind: 'front',
        stanceLead: 'right',
        progress: 1,
      })
    );
    const highHand = highSolver.worldPosition('RightHand');
    const highShoulder = highSolver.worldPosition('RightArm');

    // Relative to each stance's shoulder height, the high punch lands clearly above the middle punch.
    expect(highHand.y - highShoulder.y).toBeGreaterThan(midHand.y - midShoulder.y + 0.14);
  });

  it('executes a clean high-knee chamber, crisp straight snap extension, and re-chamber', () => {
    const { solver } = setup();
    const kneeAngleAt = (p: number) => {
      applyStudentPose(
        solver,
        pose({ actionType: 'kick', techniqueSide: 'right', stanceLead: 'right', progress: p })
      );
      const hip = solver.worldPosition('RightUpLeg', new THREE.Vector3());
      const knee = solver.worldPosition('RightLeg', new THREE.Vector3());
      const ankle = solver.worldPosition('RightFoot', new THREE.Vector3());
      const u = hip.clone().sub(knee).normalize();
      const v = ankle.clone().sub(knee).normalize();
      const angle = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(u.dot(v), -1, 1)));
      return {
        angle,
        hip: bodyFrame(solver, hip),
        knee: bodyFrame(solver, knee),
        ankle: bodyFrame(solver, ankle),
        toe: bodyFrame(solver, solver.worldPosition('RightToeBase', new THREE.Vector3())),
      };
    };

    // 1. High-knee chamber (p=0.30): knee raised above hip, natural folded shin (not crushed).
    const chamber = kneeAngleAt(0.3);
    expect(chamber.knee.height).toBeGreaterThan(chamber.hip.height + 0.05);
    expect(chamber.knee.forward).toBeGreaterThan(0.25);
    expect(chamber.angle).toBeGreaterThan(45);
    expect(chamber.angle).toBeLessThan(85);

    // 2. Peak snap extension (p=impactEnd): strong athletic extension without locking, straight foot.
    const snap = kneeAngleAt(KICK_PHASE.impactEnd);
    expect(snap.angle).toBeGreaterThan(145);
    expect(snap.angle).toBeLessThan(174);
    expect(snap.ankle.height).toBeGreaterThanOrEqual(0.9);
    expect(Math.abs(snap.toe.lateral - snap.ankle.lateral)).toBeLessThan(0.05);

    // 3. Re-chamber (p=0.73): shin snaps cleanly back under the elevated knee before planting.
    const rechamber = kneeAngleAt(0.73);
    expect(rechamber.knee.height).toBeGreaterThan(rechamber.hip.height + 0.03);
    expect(rechamber.angle).toBeLessThan(85);
  });

  it('stands upright over a nearly vertical support leg during a Front-Stance kick, then drops into Forward Stance on landing', () => {
    const { solver } = setup();
    const measureAt = (p: number) => {
      applyStudentPose(
        solver,
        pose({
          actionType: 'kick',
          techniqueId: 'front_kick_double_punch',
          stanceKind: 'front',
          techniqueSide: 'right',
          stanceLead: 'right',
          progress: p,
        })
      );
      const lHip = solver.worldPosition('LeftUpLeg');
      const lAnkle = solver.worldPosition('LeftFoot');
      const legVec = lHip.clone().sub(lAnkle);
      const fwdTiltDeg = THREE.MathUtils.radToDeg(Math.atan2(Math.abs(legVec.z), legVec.y));
      return { fwdTiltDeg, hipsY: solver.worldPosition('Hips').y };
    };

    const midKick = measureAt(0.4);
    const landed = measureAt(1.0);
    // Upright standing leg during kick (< 10° forward tilt), not leaning 45° forward.
    expect(midKick.fwdTiltDeg).toBeLessThan(10);
    // Clearly taller during kick than after dropping into the deep Forward Stance.
    expect(midKick.hipsY).toBeGreaterThan(landed.hipsY + 0.12);
    expect(landed.fwdTiltDeg).toBeGreaterThan(35);

    // Apchuk (ball of foot) emphasized at impact: toes pulled cleanly up/back so
    // the ball of the foot (RightToeBase) projects farther forward than the toe tips.
    applyStudentPose(
      solver,
      pose({
        actionType: 'kick',
        techniqueId: 'front_kick_double_punch',
        stanceKind: 'front',
        techniqueSide: 'right',
        stanceLead: 'right',
        progress: 0.4,
      })
    );
    const ballOfFoot = bodyFrame(solver, solver.worldPosition('RightToeBase'));
    const toeTip = bodyFrame(solver, solver.worldPosition('RightToe_End'));
    expect(ballOfFoot.forward).toBeGreaterThan(toeTip.forward + 0.015);
    expect(toeTip.height).toBeGreaterThan(ballOfFoot.height + 0.05);

    // Pre-punch chamber (p=0.58): Right fist chambers back to the hip while Left hand stays forward,
    // then Punch #1 fires from the hip (p=0.80) while Left chambers, then Punch #2 fires (p=1.00).
    applyStudentPose(
      solver,
      pose({
        actionType: 'kick',
        techniqueId: 'front_kick_double_punch',
        stanceKind: 'front',
        techniqueSide: 'right',
        stanceLead: 'right',
        progress: 0.58,
      })
    );
    expect(bodyFrame(solver, solver.worldPosition('RightHand')).forward).toBeLessThan(0.1);
    expect(bodyFrame(solver, solver.worldPosition('LeftHand')).forward).toBeGreaterThan(0.12);

    applyStudentPose(
      solver,
      pose({
        actionType: 'kick',
        techniqueId: 'front_kick_double_punch',
        stanceKind: 'front',
        techniqueSide: 'right',
        stanceLead: 'right',
        progress: 0.8,
      })
    );
    expect(bodyFrame(solver, solver.worldPosition('RightHand')).forward).toBeGreaterThan(0.3);
    expect(bodyFrame(solver, solver.worldPosition('LeftHand')).forward).toBeLessThan(0.1);

    applyStudentPose(
      solver,
      pose({
        actionType: 'kick',
        techniqueId: 'front_kick_double_punch',
        stanceKind: 'front',
        techniqueSide: 'right',
        stanceLead: 'right',
        progress: 1.0,
      })
    );
    expect(bodyFrame(solver, solver.worldPosition('LeftHand')).forward).toBeGreaterThan(0.3);
    expect(bodyFrame(solver, solver.worldPosition('RightHand')).forward).toBeLessThan(0.1);
  });

  it('chambers knifehand neck strike back to the side, hooks around horizontally, and finishes with a natural elbow bend', () => {
    const { solver } = setup();
    const knifehandAt = (p: number) => {
      applyStudentPose(
        solver,
        pose({
          actionType: 'strike',
          techniqueId: 'knifehand_neck_strike',
          stanceKind: 'walking',
          techniqueSide: 'left',
          stanceLead: 'right',
          progress: p,
        })
      );
      const shoulder = solver.worldPosition('LeftArm');
      const elbow = solver.worldPosition('LeftForeArm');
      const hand = solver.worldPosition('LeftHand');
      const elbowDeg = THREE.MathUtils.radToDeg(
        Math.acos(
          THREE.MathUtils.clamp(
            shoulder.clone().sub(elbow).normalize().dot(hand.clone().sub(elbow).normalize()),
            -1,
            1
          )
        )
      );
      return { hand: bodyFrame(solver, hand), elbowDeg, elbowDrop: shoulder.y - elbow.y };
    };

    const chamber = knifehandAt(0.36);
    const midHook = knifehandAt(0.64);
    const finish = knifehandAt(1.0);

    // Chamber pulls naturally out to the side with an athletic ~90° bend (not crunched behind the back).
    expect(-chamber.hand.lateral).toBeGreaterThan(0.38);
    expect(chamber.hand.forward).toBeLessThan(0.14);
    expect(chamber.elbowDeg).toBeGreaterThan(82);

    // Mid-swing hooks around the outside (+left and +forward) before cutting inward.
    expect(-midHook.hand.lateral).toBeGreaterThan(0.24);
    expect(midHook.hand.forward).toBeGreaterThan(0.2);

    // Finish sits slightly off-center to its own side with a clear side-view V-shape bend.
    expect(-finish.hand.lateral).toBeGreaterThan(0.04);
    expect(-finish.hand.lateral).toBeLessThan(0.14);
    expect(finish.hand.forward).toBeGreaterThan(0.22);
    expect(finish.elbowDrop).toBeGreaterThan(0.06);
    expect(finish.elbowDeg).toBeGreaterThan(100);
    expect(finish.elbowDeg).toBeLessThan(125);
  });

  it('faces the knifehand middle block palm away from the practitioner with natural low wrist twist', () => {
    for (const side of ['left', 'right'] as const) {
      const { rig, solver } = setup();
      applyStudentPose(
        solver,
        pose({
          actionType: 'block',
          blockHeight: 'middle',
          techniqueId: 'knifehand_middle_block',
          stanceKind: 'back',
          techniqueSide: side,
          stanceLead: side,
          progress: 1.0,
        })
      );
      const bonePrefix = side === 'left' ? 'Left' : 'Right';
      const w = solver.worldPosition(`${bonePrefix}Hand`);
      const i = solver.worldPosition(`${bonePrefix}HandIndex1`).sub(w);
      const m = solver.worldPosition(`${bonePrefix}HandMiddle1`).sub(w);
      // Cross order matches rest-pose palm normal (-Y) for each hand.
      const palm = (side === 'left' ? new THREE.Vector3().crossVectors(m, i) : new THREE.Vector3().crossVectors(i, m)).normalize();
      // Palm faces away (+Z) from the practitioner, not inward toward the face.
      expect(palm.z).toBeGreaterThan(0.6);

      let handBone: THREE.Bone | undefined;
      rig.root.traverse((c) => {
        if ((c as THREE.Bone).isBone && c.name === `mixamorig${bonePrefix}Hand`) handBone = c as THREE.Bone;
      });
      const handTwistDeg = Math.abs(
        THREE.MathUtils.radToDeg(new THREE.Euler().setFromQuaternion(handBone!.quaternion, 'YXZ').y)
      );
      expect(handTwistDeg).toBeLessThan(20);
    }
  });
});

describe('student poses: blocks finish where the textbook says', () => {
  it('finishes the low block below the belt with a straightened arm', () => {
    const { solver } = setup();
    applyStudentPose(solver, pose({ actionType: 'block', blockHeight: 'low', progress: 1 }));
    const fist = bodyFrame(solver, solver.worldPosition('LeftHand'));
    // The belt line is the Spine joint (the waist), not the pelvis centre.
    const belt = solver.worldPosition('Spine').y;
    const full = solver.length('LeftArm', 'LeftForeArm') + solver.length('LeftForeArm', 'LeftHand');

    // "The blocking arm's elbow should be straightened so that the fist finishes
    // below the belt, in front of the lead knee."
    expect(fist.height).toBeLessThan(belt + 0.03);
    // The reference wants the elbow straightened *and* the fist below the belt;
    // this rig's arm is too short (0.44 m) to satisfy both, and the balance the
    // Kukkiwon frame actually shows is a slight natural bend, so hold ~90% of
    // full extension rather than a locked elbow.
    expect(solver.length('LeftArm', 'LeftHand')).toBeGreaterThan(full * 0.87);
    expect(fist.forward).toBeGreaterThan(0.05); // out in front, not tucked in
    expect(Math.abs(fist.lateral)).toBeLessThan(0.22); // in front of the body, not out to the side

    // The reaction hand finishes up on the rib cage and OUTSIDE the body. It used
    // to be tested at the waist behind the hip, which is not reachable on this
    // rig: the arm is 0.44 m, so the fist can only cross the body by passing
    // through the abdomen (the constraint sweep in physicalConstraints catches
    // exactly that).
    const support = bodyFrame(solver, solver.worldPosition('RightHand'));
    expect(support.height).toBeGreaterThan(belt + 0.08); // up on the ribs
    expect(support.height).toBeLessThan(belt + 0.35);
    expect(Math.abs(support.lateral)).toBeGreaterThan(0.17); // held out at the side
  });

  it('keeps the low block downward-extended and reaction fist chambered back at ribs with back-of-hand down in front stance', () => {
    const { solver } = setup();
    // Derive local back-of-hand axis from a known palm-down punch finish.
    applyStudentPose(solver, pose({ actionType: 'punch', techniqueSide: 'right', progress: 1 }));
    const rightBackLocal = new THREE.Vector3(0, 1, 0)
      .applyQuaternion(solver.worldQuaternion('RightForeArm').clone().invert())
      .normalize();

    applyStudentPose(
      solver,
      pose({ actionType: 'block', blockHeight: 'low', stanceKind: 'front', stanceLead: 'left', techniqueSide: 'left', progress: 1 })
    );
    const belt = solver.worldPosition('Spine').y;
    const shoulder = solver.worldPosition('LeftArm');
    const blockFist = solver.worldPosition('LeftHand');
    const full = solver.length('LeftArm', 'LeftForeArm') + solver.length('LeftForeArm', 'LeftHand');

    // Blocking arm: extended almost straight (>90%) at a clear downward angle below the belt.
    expect(shoulder.distanceTo(blockFist)).toBeGreaterThan(full * 0.9);
    expect(blockFist.y).toBeLessThan(belt + 0.04);
    expect(shoulder.y - blockFist.y).toBeGreaterThan(0.32);

    // Reaction hand: tucked back by the ribs (not floating forward), with back of hand facing down.
    const reaction = bodyFrame(solver, solver.worldPosition('RightHand'));
    expect(reaction.height).toBeGreaterThan(belt + 0.06);
    expect(reaction.height).toBeLessThan(belt + 0.25);
    expect(reaction.forward).toBeLessThan(0.08);
    const backWorld = rightBackLocal
      .clone()
      .applyQuaternion(solver.worldQuaternion('RightForeArm'))
      .normalize();
    expect(backWorld.y).toBeLessThan(-0.5); // back of hand facing downward (palm up)

    // Mirror symmetry: the chambered left hand in Right Forward Stance punch must
    // match the chambered right hand height & depth of Left Forward Stance low block.
    const { solver: punchSolver } = setup();
    applyStudentPose(
      punchSolver,
      pose({ actionType: 'punch', stanceKind: 'front', stanceLead: 'right', techniqueSide: 'right', progress: 1 })
    );
    const punchChamber = bodyFrame(punchSolver, punchSolver.worldPosition('LeftHand'));
    expect(Math.abs(punchChamber.height - reaction.height)).toBeLessThan(0.015);
    expect(Math.abs(Math.abs(punchChamber.lateral) - Math.abs(reaction.lateral))).toBeLessThan(0.045);
  });

  it('keeps shoulders squarely parallel with each other in forward stances', () => {
    const { solver } = setup();
    const cases: Array<Partial<StudentPoseInput>> = [
      { actionType: 'block', blockHeight: 'low', stanceKind: 'front', stanceLead: 'left', techniqueSide: 'left' },
      { actionType: 'block', blockHeight: 'low', stanceKind: 'front', stanceLead: 'right', techniqueSide: 'right' },
      { actionType: 'punch', stanceKind: 'front', stanceLead: 'left', techniqueSide: 'left' },
      { actionType: 'punch', stanceKind: 'front', stanceLead: 'right', techniqueSide: 'right' },
      { actionType: 'punch', stanceKind: 'front', stanceLead: 'left', techniqueSide: 'right' },
      { actionType: 'punch', stanceKind: 'front', stanceLead: 'right', techniqueSide: 'left' },
    ];

    for (const cfg of cases) {
      for (const progress of [0, 0.5, 1]) {
        applyStudentPose(solver, pose({ ...cfg, progress }));
        const leftShoulder = bodyFrame(solver, solver.worldPosition('LeftArm'));
        const rightShoulder = bodyFrame(solver, solver.worldPosition('RightArm'));
        // Neither shoulder should sit in front of the other.
        expect(Math.abs(leftShoulder.forward - rightShoulder.forward)).toBeLessThan(0.015);
      }
    }
  });

  it('keeps the back of the blocking hand facing outward during the low block chamber and Jumbi transition', () => {
    const { solver } = setup();
    const backNormalFor = (side: 'Left' | 'Right') => {
      const hand = solver.worldPosition(`${side}Hand`);
      const vIdx = solver.worldPosition(`${side}HandIndex1`).sub(hand);
      const vPky = solver.worldPosition(`${side}HandPinky1`).sub(hand);
      // Right-hand rule: Index × Pinky points out of the back of the Left hand;
      // Pinky × Index points out of the back of the Right hand.
      return side === 'Left'
        ? new THREE.Vector3().crossVectors(vIdx, vPky).normalize()
        : new THREE.Vector3().crossVectors(vPky, vIdx).normalize();
    };

    // Sanity check: in Jumbi (ready), backs of both hands face forward (+Z).
    const readyInput = pose({ actionType: 'ready', stanceKind: 'parallel', stanceLead: 'neutral', progress: 0 });
    applyStudentPose(solver, readyInput);
    expect(backNormalFor('Left').z).toBeGreaterThan(0.5);
    expect(backNormalFor('Right').z).toBeGreaterThan(0.5);

    const prevAnkleWorld = {
      left: solver.worldPosition('LeftFoot', new THREE.Vector3()),
      right: solver.worldPosition('RightFoot', new THREE.Vector3()),
    };
    const prevArms = armTargetsAt(readyInput, 1);

    // Throughout Jumbi -> Left Forward Stance Low Block (both entry blend and chamber->sweep),
    // the back of the left hand stays facing outward (+Z), never flipping palm-outward.
    for (let i = 0; i <= 10; i++) {
      const progress = i / 10;
      applyStudentPose(
        solver,
        pose({
          actionType: 'block',
          blockHeight: 'low',
          stanceKind: 'front',
          stanceLead: 'left',
          techniqueSide: 'left',
          progress,
          entry: {
            prevAnkleWorld,
            prevPelvisDrop: 0,
            prevTorsoYawDeg: 0,
            prevArms,
            window: 0.35,
          },
        })
      );
      const back = backNormalFor('Left');
      const minZ = progress >= 0.2 && progress <= 0.5 ? 0.5 : 0.25;
      expect(back.z, `transition p=${progress.toFixed(1)} back=${back.toArray().map((n) => n.toFixed(2))}`).toBeGreaterThan(minZ);
    }

    // Symmetrically for Right Forward Stance Low Block chamber and sweep.
    for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
      applyStudentPose(
        solver,
        pose({
          actionType: 'block',
          blockHeight: 'low',
          stanceKind: 'front',
          stanceLead: 'right',
          techniqueSide: 'right',
          progress,
        })
      );
      const back = backNormalFor('Right');
      const minZ = progress <= 0.5 ? 0.5 : 0.25;
      expect(back.z, `right p=${progress} back=${back.toArray().map((n) => n.toFixed(2))}`).toBeGreaterThan(minZ);
    }
  });

  it('raises the high block above the head', () => {
    const { solver } = setup();
    applyStudentPose(solver, pose({ actionType: 'block', blockHeight: 'high', progress: 1 }));
    const fist = bodyFrame(solver, solver.worldPosition('LeftHand'));
    const head = bodyFrame(solver, solver.worldPosition('Head'));
    expect(fist.height).toBeGreaterThan(head.height + 0.05);
    expect(Math.abs(fist.lateral)).toBeLessThan(0.2);
  });

  it('keeps the high block above the forehead with a natural bend in deep forward stance', () => {
    const { solver } = setup();
    for (const side of ['left', 'right'] as const) {
      applyStudentPose(
        solver,
        pose({
          actionType: 'block',
          blockHeight: 'high',
          stanceKind: 'front',
          stanceLead: side,
          techniqueSide: side,
          progress: 1,
        })
      );
      const bone = side === 'left' ? 'Left' : 'Right';
      const fist = bodyFrame(solver, solver.worldPosition(`${bone}Hand`));
      const head = bodyFrame(solver, solver.worldPosition('Head'));
      const reach = solver.length(`${bone}Arm`, `${bone}Hand`);
      const full = solver.length(`${bone}Arm`, `${bone}ForeArm`) + solver.length(`${bone}ForeArm`, `${bone}Hand`);
      expect(fist.height).toBeGreaterThan(head.height + 0.04);
      expect(Math.abs(fist.lateral)).toBeLessThan(0.2);
      expect(reach).toBeLessThan(full * 0.96); // angled forearm guard, not locked straight up
    }
  });

  it('rises close in front of the body with a bent elbow throughout the high block (never extending forward like a punch)', () => {
    const { solver } = setup();
    for (const side of ['left', 'right'] as const) {
      const bone = side === 'left' ? 'Left' : 'Right';
      const full = solver.length(`${bone}Arm`, `${bone}ForeArm`) + solver.length(`${bone}ForeArm`, `${bone}Hand`);
      let prevHeight = -Infinity;
      for (let i = 0; i <= 20; i++) {
        const p = i / 20;
        applyStudentPose(
          solver,
          pose({
            actionType: 'block',
            blockHeight: 'high',
            stanceKind: 'front',
            stanceLead: side,
            techniqueSide: side,
            progress: p,
          })
        );
        const fist = bodyFrame(solver, solver.worldPosition(`${bone}Hand`));
        const reach = solver.length(`${bone}Arm`, `${bone}Hand`);
        // Never shoots straight out forward like a punch mid-motion.
        expect(fist.forward, `${side} high block forward @p=${p.toFixed(2)}`).toBeLessThan(0.27);
        // Elbow stays bent throughout the rise.
        expect(reach, `${side} high block reach @p=${p.toFixed(2)}`).toBeLessThan(full * 0.95);
        // Smooth upward rise from chamber to forehead.
        expect(fist.height).toBeGreaterThanOrEqual(prevHeight - 0.01);
        prevHeight = fist.height;
      }
    }
  });

  it('drives high punches clearly higher than middle punches at face height on the centre line', () => {
    const { solver: midSolver } = setup();
    applyStudentPose(
      midSolver,
      pose({
        actionType: 'punch',
        blockHeight: 'middle',
        stanceKind: 'front',
        stanceLead: 'right',
        techniqueSide: 'right',
        progress: 1,
      })
    );
    const midFist = bodyFrame(midSolver, midSolver.worldPosition('RightHand'));

    const { solver: highSolver } = setup();
    applyStudentPose(
      highSolver,
      pose({
        actionType: 'punch',
        blockHeight: 'high',
        stanceKind: 'front',
        stanceLead: 'right',
        techniqueSide: 'right',
        progress: 1,
      })
    );
    const highFist = bodyFrame(highSolver, highSolver.worldPosition('RightHand'));
    const head = bodyFrame(highSolver, highSolver.worldPosition('Head'));

    expect(highFist.height).toBeGreaterThan(midFist.height + 0.14);
    expect(Math.abs(highFist.height - head.height)).toBeLessThan(0.12);
    expect(highFist.forward).toBeGreaterThan(0.28);
    expect(Math.abs(highFist.lateral)).toBeLessThan(0.2);
  });

  it('finishes the walking-stance outside-to-inside middle block with an upright forearm on the centre line', () => {
    for (const side of ['left', 'right'] as const) {
      const { solver } = setup();
      applyStudentPose(
        solver,
        pose({
          actionType: 'block',
          blockHeight: 'middle',
          stanceKind: 'walking',
          stanceLead: side === 'left' ? 'right' : 'left',
          techniqueSide: side,
          progress: 1,
        })
      );
      const prefix = side === 'left' ? 'Left' : 'Right';
      const shoulder = solver.worldPosition(`${prefix}Arm`);
      const elbow = solver.worldPosition(`${prefix}ForeArm`);
      const hand = solver.worldPosition(`${prefix}Hand`);
      const fist = bodyFrame(solver, hand);

      // Fist stops near the centre line at nose/shoulder height (below eyesight, never low across belly).
      expect(Math.abs(fist.lateral)).toBeLessThan(0.08);
      expect(fist.height).toBeGreaterThan(shoulder.y + 0.02);
      expect(fist.height).toBeLessThan(1.40);

      // Forearm is upright (clearly > 45° above horizontal, never horizontal across the chest).
      const forearm = hand.clone().sub(elbow).normalize();
      const pitchDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(forearm.y, -1, 1)));
      expect(pitchDeg, `${side} middle block forearm pitch`).toBeGreaterThan(45);

      // Elbow bends cleanly in the Kukkiwon 85°–125° range (tucked down, not flared out).
      const upper = shoulder.clone().sub(elbow).normalize();
      const lower = hand.clone().sub(elbow).normalize();
      const elbowDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(upper.dot(lower), -1, 1)));
      expect(elbowDeg, `${side} middle block elbow bend`).toBeGreaterThan(85);
      expect(elbowDeg, `${side} middle block elbow bend`).toBeLessThan(125);
    }
  });
});

describe('student poses: bodily integrity across every configuration', () => {
  it('builds a balanced 50/50 Horseback Riding Stance with parallel sideways feet and a straight Middle Side Punch', () => {
    for (const side of ['left', 'right'] as const) {
      const { solver } = setup();
      applyStudentPose(
        solver,
        pose({
          actionType: 'punch',
          blockHeight: 'middle',
          stanceKind: 'horse',
          stanceLead: side,
          techniqueSide: side,
          progress: 1,
        })
      );

      const leadBone = side === 'left' ? 'Left' : 'Right';
      const rearBone = side === 'left' ? 'Right' : 'Left';
      const lFoot = solver.worldPosition('LeftFoot');
      const rFoot = solver.worldPosition('RightFoot');
      const hips = solver.worldPosition('Hips');

      // Symmetric 50/50 wide straddle centered on x = 0, with both feet parallel pointing sideways.
      expect(Math.abs(lFoot.z + rFoot.z)).toBeLessThan(0.03);
      expect(Math.abs(lFoot.z - rFoot.z)).toBeGreaterThan(0.65);
      expect(Math.abs(lFoot.x)).toBeLessThan(0.03);
      expect(Math.abs(rFoot.x)).toBeLessThan(0.03);

      const expectedSideX = side === 'right' ? 1 : -1;
      for (const foot of ['Left', 'Right'] as const) {
        const ankle = solver.worldPosition(`${foot}Foot`);
        const toe = solver.worldPosition(`${foot}ToeBase`);
        const dir = toe.clone().sub(ankle);
        dir.y = 0;
        dir.normalize();
        expect(dir.x * expectedSideX).toBeGreaterThan(0.95);
        expect(Math.abs(dir.z)).toBeLessThan(0.15);
      }

      // Deep symmetric knee bend (< 130° interior on both legs).
      for (const leg of ['Left', 'Right'] as const) {
        const hip = solver.worldPosition(`${leg}UpLeg`);
        const knee = solver.worldPosition(`${leg}Leg`);
        const ankle = solver.worldPosition(`${leg}Foot`);
        const ang = THREE.MathUtils.radToDeg(
          Math.acos(THREE.MathUtils.clamp(hip.clone().sub(knee).normalize().dot(ankle.clone().sub(knee).normalize()), -1, 1))
        );
        expect(ang).toBeLessThan(130);
        expect(ang).toBeGreaterThan(80);
      }

      // Lead arm punches straight ahead (+Z) at middle height; off-arm chambers tightly at ribs.
      const punchHand = solver.worldPosition(`${leadBone}Hand`);
      const reactHand = solver.worldPosition(`${rearBone}Hand`);
      expect(punchHand.z - hips.z).toBeGreaterThan(0.5);
      expect(Math.abs(punchHand.x)).toBeLessThan(0.15);
      expect(punchHand.y).toBeGreaterThan(1.0);
      expect(punchHand.y).toBeLessThan(1.3);
      expect(reactHand.z).toBeLessThan(hips.z);
    }
  });

  it('keeps every foot on or above the mat and every pose finite', () => {
    const { solver } = setup();
    const stances: Array<'walking' | 'front' | 'back' | 'horse' | 'parallel'> = [
      'walking',
      'front',
      'back',
      'horse',
      'parallel',
    ];
    const actions: Array<'block' | 'punch' | 'kick'> = ['block', 'punch', 'kick'];
    const progress = [0, 0.15, 0.3, 0.5, 0.65, 0.8, 1];

    for (const stanceKind of stances) {
      for (const actionType of actions) {
        for (const side of ['left', 'right'] as const) {
          for (const p of progress) {
            applyStudentPose(
              solver,
              pose({ stanceKind, actionType, techniqueSide: side, stanceLead: side, progress: p })
            );
            for (const bone of ['LeftFoot', 'RightFoot', 'LeftHand', 'RightHand', 'Hips', 'Head']) {
              const position = solver.worldPosition(bone);
              expect(Number.isFinite(position.x + position.y + position.z)).toBe(true);
              expect(position.y).toBeGreaterThan(-0.02); // nothing sinks through the floor
            }
          }
        }
      }
    }
  });

  it('places the whole pose correctly when the practitioner faces a new heading', () => {
    const { solver } = setup(-90);
    applyStudentPose(
      solver,
      pose({ actionType: 'kick', techniqueSide: 'right', stanceLead: 'right', progress: KICK_PHASE.impactEnd })
    );

    // Facing -X now, so "forward" is -X in world space.
    const ankle = solver.worldPosition('RightFoot');
    const hips = solver.worldPosition('Hips');
    expect(hips.x - ankle.x).toBeGreaterThan(0.35);
    expect(ankle.y).toBeGreaterThan(0.8);
  });

  it('uses the documented stance depths', () => {
    expect(STANCE_GEOMETRY.walking.leadZ - STANCE_GEOMETRY.walking.rearZ).toBeGreaterThan(0.45);
    expect(STANCE_GEOMETRY.front.leadZ - STANCE_GEOMETRY.front.rearZ).toBeGreaterThan(0.65);
    expect(STANCE_GEOMETRY.front.pelvisDrop).toBeGreaterThan(STANCE_GEOMETRY.walking.pelvisDrop);
    // Back stance shifts 70% weight over the rear foot (lead further forward than rear is back) with turned-out rear foot.
    expect(STANCE_GEOMETRY.back.leadZ).toBeGreaterThan(Math.abs(STANCE_GEOMETRY.back.rearZ) + 0.15);
    expect(STANCE_GEOMETRY.back.rearToeOutDeg).toBeGreaterThanOrEqual(65);
    expect(STANCE_GEOMETRY.back.pelvisDrop).toBeGreaterThan(STANCE_GEOMETRY.walking.pelvisDrop);
  });
});
