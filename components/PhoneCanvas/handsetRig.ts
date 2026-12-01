import * as THREE from 'three';
import { PHONE_ROTATION_Y } from './sceneConstants';

/** How the handset comes off the cradle. Lengths in metres, angles in radians, in world space. */
export const LIFT = {
  /** The whole handset rises this far, so it clears the cradle. */
  rise: 0.015,
  /** And comes this far towards the camera, as if picked up by someone sitting at the desk. */
  towardCamera: 0.025,
  /** The far end tips up about the cord end, which keeps the cord nearly joined to the handset. */
  tip: 0.18,
  /** The handset rolls its face a little towards the camera. */
  roll: 0.15,
  /** The cradle plungers spring up this far when the weight comes off them. */
  hookRise: 0.005,
  /** Time to come up, and the same to settle back. */
  seconds: 0.35,
} as const;

export type HandsetRig = {
  handset: THREE.Object3D;
  hooks: THREE.Object3D[];
  /** The handset's world transform on the cradle. */
  rest: THREE.Matrix4;
  hookRest: THREE.Vector3[];
  /** Where the cord meets the handset, in world space. The tip turns about this point. */
  pivot: THREE.Vector3;
};

const UP = new THREE.Vector3(0, 1, 0);
const TOWARD_CAMERA = new THREE.Vector3(0, 0, 1);

function named(root: THREE.Object3D, name: string): THREE.Object3D {
  const found = root.getObjectByName(name);
  // A rename in the model would otherwise leave the handset on the cradle without a word.
  if (!found) throw new Error(`we500.glb has no ${name} node. Re-run pnpm optimize-assets.`);
  return found;
}

/**
 * Finds the handset and the cradle plungers in the placed phone, and remembers where they rest.
 * The plug at the handset end of the cord is moved under the handset, so it comes up with it.
 */
export function rigHandset(phone: THREE.Object3D): HandsetRig {
  phone.updateMatrixWorld(true);
  const handset = named(phone, 'Handset');
  const plug = named(phone, 'Plug_Handset');
  const hooks = [named(phone, 'Switch_Hook_L'), named(phone, 'Switch_Hook_R')];
  const pivot = new THREE.Box3().setFromObject(plug).getCenter(new THREE.Vector3());
  handset.attach(plug);
  return {
    handset,
    hooks,
    rest: handset.matrixWorld.clone(),
    hookRest: hooks.map((hook) => hook.position.clone()),
    pivot,
  };
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** The lift's full turn: the far end up about the cord end, then the face towards the camera. */
function liftTurn(): THREE.Quaternion {
  const along = new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, PHONE_ROTATION_Y);
  const across = new THREE.Vector3().crossVectors(along, UP).normalize();
  const tip = new THREE.Quaternion().setFromAxisAngle(across, LIFT.tip);
  const roll = new THREE.Quaternion().setFromAxisAngle(along, LIFT.roll);
  return roll.multiply(tip);
}
const FULL_TURN = liftTurn();

const scratch = {
  turn: new THREE.Quaternion(),
  move: new THREE.Matrix4(),
  world: new THREE.Matrix4(),
  parent: new THREE.Matrix4(),
  point: new THREE.Vector3(),
};

/** Puts the handset `amount` of the way off the cradle, 0 resting and 1 fully lifted. */
export function poseHandset(rig: HandsetRig, amount: number): void {
  const a = smooth(Math.min(1, Math.max(0, amount)));
  const { turn, move, world, parent, point } = scratch;
  turn.identity().slerp(FULL_TURN, a);
  const offset = point
    .copy(UP)
    .multiplyScalar(LIFT.rise * a)
    .addScaledVector(TOWARD_CAMERA, LIFT.towardCamera * a);
  // Turn about the pivot, then move: T(pivot + offset) R T(-pivot), applied to the rest pose.
  world
    .makeTranslation(-rig.pivot.x, -rig.pivot.y, -rig.pivot.z)
    .premultiply(move.makeRotationFromQuaternion(turn));
  world
    .premultiply(
      move.makeTranslation(rig.pivot.x + offset.x, rig.pivot.y + offset.y, rig.pivot.z + offset.z),
    )
    .multiply(rig.rest);
  const { handset } = rig;
  handset.parent?.updateWorldMatrix(true, false);
  parent.copy(handset.parent?.matrixWorld ?? new THREE.Matrix4()).invert();
  world.premultiply(parent).decompose(handset.position, handset.quaternion, handset.scale);

  rig.hooks.forEach((hook, i) => {
    const rest = rig.hookRest[i];
    if (!rest) return;
    hook.position.copy(rest);
    if (a === 0 || !hook.parent) return;
    hook.parent.updateWorldMatrix(true, false);
    // The rise is upwards in the world, whatever the model's own axes are.
    const at = hook.parent.localToWorld(point.copy(rest));
    at.y += LIFT.hookRise * a;
    hook.position.copy(hook.parent.worldToLocal(at));
  });
}

/**
 * The next lift amount after `delta` seconds: towards 1 while off the hook, towards 0 on it. With
 * reduced motion the handset is simply where it should be.
 */
export function stepLift(
  amount: number,
  offHook: boolean,
  delta: number,
  reducedMotion: boolean,
): number {
  const target = offHook ? 1 : 0;
  if (reducedMotion) return target;
  const step = delta / LIFT.seconds;
  return offHook ? Math.min(target, amount + step) : Math.max(target, amount - step);
}
