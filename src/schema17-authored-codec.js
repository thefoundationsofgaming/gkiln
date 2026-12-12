/**
 * Schema 17 admission at the codec boundary only. Never imported by runtime.
 * Frozen XY validation must precede the one-time authored basis transport.
 * Keeping these pure copiers separate prevents new runtime XYZ requirements
 * from rejecting valid old saves. No live-state compatibility path exists.
 */
import { stringifyProjectData } from './project-json.js';
import { validVariableName } from './variables.js';
export const Z_ACTIONS = Object.freeze(['copyZStateToVariable', 'setZPosition', 'setZVelocity', 'setGroundHeight', 'clearGroundHeight']);
export const Z_READ_FIELDS = Object.freeze(['z', 'velocity', 'grounded', 'groundHeight']);

import { EASINGS } from './animation.js';
import { copySleep } from './sleep.js';
import { copyActionTarget } from './systems/action-targets.js';

export const MOVE_EASINGS = Object.freeze(['linear', 'ease-in', 'ease-out', 'smooth']);
const actionAxes = Object.freeze({ moveBy: ['dx', 'dy'], moveTo: ['x', 'y'],
  rotateBy: ['degrees'], rotateTo: ['degrees'], scaleTo: ['x', 'y'], scaleBy: ['x', 'y'] });

/** Frozen schema 17 copyBehavior validation; inputs are detached, never advanced. */
export function copyBehavior(data) {
  const { kind, vx, vy, vz, speed, turn, target, distance, amount } = data ?? {};
  // Collision owns impulses; movement alone integrates opted-in spin.
  if (kind === 'physics') {
    const { mass = 1, bounce = 0, friction = 0, gravityScale, sensor, oneWay, angularResponse, traction, rollingResistance, centerOfMass, spin, positionServo, sleep, rotationalSweep, groundHeight } = data;
    const servo = copyPositionServo(positionServo);
    const rest = copySleep(sleep);
    return (groundHeight === undefined || Number.isFinite(groundHeight))
      && (rotationalSweep === undefined || typeof rotationalSweep === 'boolean')
      && rest !== null && servo !== null && (centerOfMass === undefined || typeof centerOfMass === 'boolean')
      && (rollingResistance === undefined || rollingResistance === false
        || (Number.isFinite(rollingResistance) && rollingResistance > 0))
      && (traction === undefined || typeof traction === 'boolean')
      && (angularResponse === undefined || typeof angularResponse === 'boolean')
      && (spin === undefined || Number.isFinite(spin))
      && (oneWay === undefined || typeof oneWay === 'boolean')
      && (sensor === undefined || typeof sensor === 'boolean')
      && (gravityScale === undefined || Number.isFinite(gravityScale))
      && Number.isFinite(mass) && mass > 0
      && [bounce, friction].every(n => Number.isFinite(n) && n >= 0 && n <= 1)
      ? { kind, mass, bounce, friction, ...(gravityScale !== undefined && { gravityScale }),
        ...(sensor !== undefined && { sensor }),
        ...(groundHeight !== undefined && { groundHeight }),
        ...(rotationalSweep !== undefined && { rotationalSweep }),
        ...(angularResponse !== undefined && { angularResponse }),
        ...(centerOfMass !== undefined && { centerOfMass }),
        ...(traction !== undefined && { traction }),
        ...(rollingResistance !== undefined && { rollingResistance }),
        ...(positionServo !== undefined && { positionServo: servo }),
        ...(sleep !== undefined && { sleep: rest }),
        ...(spin !== undefined && { spin }),
        ...(oneWay !== undefined && { oneWay }) } : null;
  }
  const nonnegative = n => Number.isFinite(n) && n >= 0;
  if (kind === 'drift' || kind === 'bounce') {
    return [vx, vy].every(Number.isFinite) && (vz === undefined || Number.isFinite(vz))
      ? { kind, vx, vy, ...(vz !== undefined && { vz }) } : null;
  }
  if (!nonnegative(speed)) return null;
  if (kind === 'wander' && nonnegative(turn)) return { kind, speed, turn };
  if (kind === 'pulse' && nonnegative(amount) && amount < 1) return { kind, speed, amount };
  if (typeof target !== 'string') return null;
  if (kind === 'seek') return { kind, target, speed };
  if (kind === 'follow' && nonnegative(distance)) return { kind, target, speed, distance };
  return null;
}

/** Frozen schema 17 copyPositionServo validation; inputs are detached, never advanced. */
export function copyPositionServo(value) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object') return null;
  const { enabled = false, target, speed = 120, strength = 360, targetSpace, targetAnchor } = value;
  if ((targetAnchor !== undefined && !['origin','com'].includes(targetAnchor))
      || (targetSpace !== undefined && !['world','local'].includes(targetSpace))
      || typeof enabled !== 'boolean' || !target
      || ![target.x,target.y].every(Number.isFinite)
      || !Number.isFinite(speed) || speed <= 0
      || !Number.isFinite(strength) || strength <= 0) return null;
  return { enabled, target: { x:target.x,y:target.y }, speed, strength,
    ...(targetSpace !== undefined && {targetSpace}),
    ...(targetAnchor !== undefined && {targetAnchor}) };
}

/** Frozen schema 17 copyGravity validation; inputs are detached, never advanced. */
export function copyGravity(value) {
  if (value === undefined) return undefined;
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)
      || (value.z !== undefined && !Number.isFinite(value.z))) {
    throw new TypeError('Gravity requires finite X and Y.');
  }
  return { x:value.x, y:value.y, ...(value.z !== undefined && { z:value.z }) };
}

/** Frozen schema 17 scaleByError validation; inputs are detached, never advanced. */
export function scaleByError(data) {
  for (const axis of ['x', 'y']) {
    if (!Number.isFinite(data?.[axis]) || data[axis] <= 0) {
      return 'Scale by factor ' + axis.toUpperCase() + ' must be a finite positive number greater than zero; received ' + String(data?.[axis]) + '.';
    }
  }
  return null;
}

/** Frozen schema 17 queueActionError validation; inputs are detached, never advanced. */
export function queueActionError(action) {
  if (action.kind === 'cancelQueuedByLabel') return null;
  if (action.queued !== undefined && typeof action.queued !== 'boolean') return 'Queued must be a boolean.';
  if (action.label !== undefined && (!action.queued || typeof action.label !== 'string' || !action.label.trim())) {
    return 'A label requires a queued action and a nonblank string name.';
  }
  if (action.loop !== undefined && (!action.queued || typeof action.loop !== 'boolean')) {
    return 'Loop requires a queued action and a boolean flag.';
  }
  return null;
}

/** Frozen schema 17 copyMoveAction validation; inputs are detached, never advanced. */
export function copyMoveAction(data) {
  // Drop is an instantaneous position-queue command, not a transform segment.
  if (data?.kind === 'dropThroughOneWay') {
    if (queueActionError(data) || data.loop === true) return null;
    try {
      const target = copyActionTarget(data.target);
      return { kind:data.kind, ...(target !== undefined && {target}),
        ...(data.queued !== undefined && {queued:data.queued}),
        ...(data.label !== undefined && {label:data.label}) };
    } catch { return null; }
  }
  if (data?.kind === 'cancelQueuedByLabel') {
    if (typeof data.label !== 'string' || !data.label.trim()) return null;
    try {
      const target = copyActionTarget(data.target);
      return { kind: data.kind, label: data.label, ...(target !== undefined && { target }) };
    } catch { return null; }
  }
  const { kind, seconds, easing } = data ?? {};
  const axes = actionAxes[kind];
  if (!axes || !Number.isFinite(seconds) || seconds < 0
      || !MOVE_EASINGS.includes(easing) || !axes.every(key => Number.isFinite(data[key]))) return null;
  if (kind === 'scaleBy' && scaleByError(data)) return null;
  if (queueActionError(data)) return null;
  let target;
  try { target = copyActionTarget(data.target); } catch { return null; }
  return { ...Object.fromEntries([['kind', kind], ...axes.map(key => [key, data[key]]),
    ['seconds', seconds], ['easing', easing]]), ...(target !== undefined && { target }),
    ...(data.queued !== undefined && { queued: data.queued }),
    ...(data.label !== undefined && { label: data.label }),
    ...(data.loop !== undefined && { loop: data.loop }) };
}

/** Frozen schema 17 servo target admission, before basis transport. */
export function copyServoTargetAction(action) {
  if (action?.kind !== 'setServoTarget' || !action.target
      || ![action.target.x,action.target.y].every(Number.isFinite)) {
    throw new TypeError('Position servo target requires finite X and Y.');
  }
  if (action.on !== undefined && typeof action.on !== 'boolean') {
    throw new TypeError('Position servo action requires optional boolean on.');
  }
  if (action.targetSpace !== undefined && !['world','local'].includes(action.targetSpace)) {
    throw new TypeError('Position servo action requires world or local targetSpace.');
  }
  if (action.targetAnchor !== undefined && !['origin','com'].includes(action.targetAnchor)) {
    throw new TypeError('Position servo action requires origin or com targetAnchor.');
  }
  return {kind:'setServoTarget',target:{x:action.target.x,y:action.target.y},
    ...(action.on !== undefined && {on:action.on}),
    ...(action.targetSpace !== undefined && {targetSpace:action.targetSpace}),
    ...(action.targetAnchor !== undefined && {targetAnchor:action.targetAnchor})};
}

/** Frozen planar joint admission before one-time basis transport. */
const MAX_JOINTS = 64;
const finite = n => Number.isFinite(n) && n >= 0;
function endpoint(e) {
  if (!e || !Number.isFinite(e.x ?? 0) || !Number.isFinite(e.y ?? 0)
      || (e.nodeId !== undefined && (typeof e.nodeId !== 'string' || !e.nodeId))) {
    throw new TypeError('Joint endpoint requires finite coordinates and a node identity or world point.');
  }
  return { ...(e.nodeId !== undefined && {nodeId:e.nodeId}), x:e.x ?? 0, y:e.y ?? 0 };
}
export function copyJoints(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_JOINTS) throw new TypeError('At most 64 joints are allowed.');
  const names = new Set();
  return value.map(j => {
    if (!j || (j.name !== undefined && typeof j.name !== 'string') || (j.name?.trim() && names.has(j.name))
        || !['RIGID','SPRING','SLIDER','HINGE'].includes(j.kind) || (['RIGID','SPRING'].includes(j.kind) && !finite(j.distance))) {
      throw new TypeError('Joint requires a unique name, supported kind and finite nonnegative distance for distance links.');
    }
    if (j.name?.trim()) names.add(j.name);
    const a = endpoint(j.a), b = endpoint(j.b);
    if (!a.nodeId && !b.nodeId) throw new TypeError('A joint needs at least one node endpoint.');
    const stiffness = j.stiffness ?? 30, damping = j.damping ?? 6;
    if (!finite(stiffness) || !finite(damping)) throw new TypeError('Joint stiffness and damping must be finite and nonnegative.');
    if ((j.kind === 'HINGE' || j.kind === 'SLIDER') && j.limitBounce !== undefined
        && !(Number.isFinite(j.limitBounce) && j.limitBounce >= 0 && j.limitBounce <= 1)) {
      throw new TypeError('Joint limitBounce must be a finite fraction from 0 to 1.');
    }
    if (j.kind === 'HINGE') {
      const {minAngle,maxAngle,referenceAngle,motorEnabled,motorSpeed,motorStrength} = j;
      if ((motorEnabled !== undefined && typeof motorEnabled !== 'boolean')
          || (motorSpeed !== undefined && !Number.isFinite(motorSpeed))
          || (motorStrength !== undefined && !(Number.isFinite(motorStrength) && motorStrength > 0))) {
        throw new TypeError('Hinge motor needs boolean motorEnabled, finite motorSpeed and positive finite motorStrength.');
      }
      if ((j.mode !== undefined && j.mode !== 'RIGID')
          || [minAngle,maxAngle,referenceAngle].some(v=>v !== undefined && !Number.isFinite(v))
          || (minAngle !== undefined && maxAngle !== undefined && minAngle > maxAngle)) {
        throw new TypeError('Hinge requires RIGID mode and finite minAngle <= maxAngle.');
      }
      return {...(j.name !== undefined && {name:j.name}),kind:j.kind,a,b,
        ...(minAngle !== undefined && {minAngle}), ...(maxAngle !== undefined && {maxAngle}),
        ...(referenceAngle !== undefined && {referenceAngle}),
        ...(j.limitBounce !== undefined && {limitBounce:j.limitBounce}),
        ...(motorEnabled !== undefined && {motorEnabled}),
        ...(motorSpeed !== undefined && {motorSpeed}),
        ...(motorStrength !== undefined && {motorStrength})};
    }
    if (j.kind === 'SLIDER') {
      const axis = j.axis ?? {x:1,y:0}, mode = j.mode ?? 'RIGID';
      const size = Math.hypot(axis?.x,axis?.y);
      if (!['RIGID','SPRING'].includes(mode) || !Number.isFinite(axis?.x)
          || !Number.isFinite(axis?.y) || !Number.isFinite(size) || !(size > 0)) {
        throw new TypeError('Slider requires RIGID or SPRING mode and a finite nonzero axis.');
      }
      const {minTravel,maxTravel,motorEnabled,motorSpeed,motorStrength} = j;
      if ((motorEnabled !== undefined && typeof motorEnabled !== 'boolean')
          || (motorSpeed !== undefined && !Number.isFinite(motorSpeed))
          || (motorStrength !== undefined && !(Number.isFinite(motorStrength) && motorStrength > 0))) {
        throw new TypeError('Slider motor needs boolean motorEnabled, finite motorSpeed and positive finite motorStrength.');
      }
      if ((minTravel !== undefined && !Number.isFinite(minTravel))
          || (maxTravel !== undefined && !Number.isFinite(maxTravel))
          || (minTravel !== undefined && maxTravel !== undefined && minTravel > maxTravel)) {
        throw new TypeError('Slider travel limits must be finite, with minTravel <= maxTravel.');
      }
      return {...(j.name !== undefined && {name:j.name}),kind:j.kind,mode,a,b,axis:{x:axis.x,y:axis.y},
        ...(minTravel !== undefined && {minTravel}), ...(maxTravel !== undefined && {maxTravel}),
        ...(j.limitBounce !== undefined && {limitBounce:j.limitBounce}),
        ...(motorEnabled !== undefined && {motorEnabled}),
        ...(motorSpeed !== undefined && {motorSpeed}),
        ...(motorStrength !== undefined && {motorStrength}),
        ...(mode === 'SPRING' && {stiffness,damping})};
    }
    return {...(j.name !== undefined && {name:j.name}),kind:j.kind,a,b,distance:j.distance,
      ...(j.kind === 'SPRING' && {stiffness,damping})};
  });
}

/** Frozen animation admission keeps old property rejection honest at transport. */
const ANIMATION_PROPERTIES = Object.freeze(['x','y','rotation','scaleX','scaleY','frame','color']);
const ANIMATION_ACTIONS = Object.freeze(['playAnimation','stopAnimation','tween']);
const animationFinite = Number.isFinite;
const animationHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const animationValueOK = (property,value) => property === 'color' ? animationHex(value) : animationFinite(value) && (property !== 'frame' || Number.isInteger(value) && value >= 0);
export function copyClips(data = []) {
  if (!Array.isArray(data)) throw new TypeError('Invalid animation catalog.');
  const names = new Set();
  return data.map(clip => {
    if (!clip || typeof clip.name !== 'string' || !clip.name.trim() || names.has(clip.name)
        || typeof clip.loop !== 'boolean' || !Array.isArray(clip.tracks)) throw new TypeError('Invalid animation clip.');
    names.add(clip.name);
    const properties = new Set();
    return { name:clip.name, loop:clip.loop, tracks:clip.tracks.map(track => {
      if (!track || !ANIMATION_PROPERTIES.includes(track.property) || properties.has(track.property)
          || !Array.isArray(track.keys)) throw new TypeError('Invalid animation track.');
      properties.add(track.property);
      let previous = -1;
      return {property:track.property, keys:track.keys.map(key => {
        if (!key || !animationFinite(key.time) || key.time < 0 || key.time <= previous
            || !animationValueOK(track.property,key.value) || !Object.hasOwn(EASINGS,key.easing)) throw new TypeError('Invalid animation keyframe.');
        previous = key.time;
        return {time:key.time,value:key.value,easing:key.easing};
      })};
    })};
  });
}

export function copyAnimationAction(action) {
  if (!ANIMATION_ACTIONS.includes(action?.kind)) throw new TypeError('Invalid animation action.');
  const {kind}=action;
  if (kind === 'playAnimation') {
    if (typeof action.clip !== 'string' || !action.clip.trim()) throw new TypeError('Expected a clip name.');
    return {kind,clip:action.clip};
  }
  if (kind === 'stopAnimation') return {kind};
  const {property,value,duration,easing='linear'}=action;
  if (!ANIMATION_PROPERTIES.includes(property) || !animationValueOK(property,value) || !animationFinite(duration) || duration < 0 || !Object.hasOwn(EASINGS,easing)) throw new TypeError('Invalid tween.');
  return {kind,property,value,duration,easing};
}

/** Frozen camera admission. World XY is accepted only before basis transport.
 * Screen shake, zoom and elapsed-time scalars are positionless and stay unchanged.
 */
const MIN_PLAY_ZOOM = 0.25;
const MAX_PLAY_ZOOM = 4;
/** @param {number} value Finite zoom. @returns {number} Bounded multiplier. */
export function clampPlayZoom(value) {
  if (!Number.isFinite(value)) throw new Error('Play zoom must be finite.');
  return Math.max(MIN_PLAY_ZOOM, Math.min(MAX_PLAY_ZOOM, value));
}

/** Read detached project defaults, including projects predating play settings.
 * @param {object} root Project or scene. @returns {object} Normalized settings.
 */
export function readPlaySettings(root) {
  const { cameraSmoothing = 0, defaultPlayZoom = 1 } = root.playSettings ?? {};
  if (!Number.isFinite(cameraSmoothing) || cameraSmoothing < 0) {
    throw new Error('Camera catch-up must be a nonnegative number of seconds.');
  }
  return { cameraSmoothing, defaultPlayZoom: clampPlayZoom(defaultPlayZoom) };
}

/**
 * First-class authored camera contract. Coordinates and bounds are world-space
 * center coordinates, not viewport edges. Per-axis composed transforms locate
 * targets; camera zoom never participates in physics or node transforms.
 * Runtime integration belongs after rules, once per fixed simulation step.
 * @param {object} root Scene or project envelope. @returns {object} Detached config.
 */
export function readCameraConfig(root) {
  const legacy = readPlaySettings(root);
  const source = root.camera ?? { enabled: !!root.cameraTargetId || legacy.defaultPlayZoom !== 1,
    followTarget: root.cameraTargetId ?? null, smoothingX: legacy.cameraSmoothing,
    smoothingY: legacy.cameraSmoothing, zoom: legacy.defaultPlayZoom };
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new TypeError('Invalid camera configuration.');
  const c = { enabled: false, followTarget: null, smoothingX: 0, smoothingY: 0,
    offsetX: 0, offsetY: 0, zoom: 1, bounds: null,
    shake: { strength: 8, duration: 0.3, seed: 1 }, ...source };
  if (typeof c.enabled !== 'boolean' || !(c.followTarget === null
      || typeof c.followTarget === 'string' && c.followTarget.length > 0)) throw new TypeError('Invalid camera target.');
  for (const key of ['smoothingX','smoothingY','offsetX','offsetY','zoom']) {
    if (!Number.isFinite(c[key]) || (['smoothingX','smoothingY'].includes(key) && c[key] < 0)) throw new TypeError('Invalid camera '+key); 
  }
  if (c.zoom < MIN_PLAY_ZOOM || c.zoom > MAX_PLAY_ZOOM) throw new RangeError('Camera zoom must be between 0.25 and 4.');
  let bounds = null;
  if (c.bounds !== null) {
    if (!c.bounds || typeof c.bounds !== 'object' || Array.isArray(c.bounds)) throw new TypeError('Invalid camera bounds.');
    bounds = {};
    for (const k of ['minX','maxX','minY','maxY']) if (c.bounds[k] !== undefined) {
      if (!Number.isFinite(c.bounds[k])) throw new TypeError('Invalid camera bound.');
      bounds[k] = c.bounds[k];
    }
    if (bounds.minX > bounds.maxX || bounds.minY > bounds.maxY) throw new RangeError('Camera bounds must be ordered.');
  }
  const shake = { strength: 8, duration: 0.3, seed: 1, ...c.shake };
  if (!c.shake || typeof c.shake !== 'object' || Array.isArray(c.shake) || !Number.isFinite(shake.strength) || shake.strength < 0
      || !Number.isFinite(shake.duration) || shake.duration < 0 || !Number.isInteger(shake.seed)
      || shake.seed < 0 || shake.seed > 4294967295) throw new TypeError('Invalid camera shake settings.');
  return { enabled:c.enabled, followTarget:c.followTarget, smoothingX:c.smoothingX, smoothingY:c.smoothingY,
    offsetX:c.offsetX, offsetY:c.offsetY, zoom:c.zoom, bounds, shake };
}

export const CAMERA_ACTIONS = Object.freeze(['cameraFollow','cameraStopFollowing','cameraZoomTo',
  'cameraMoveTo','cameraShake','cameraSetOffset']);
export const CAMERA_EASINGS = Object.freeze(['linear','easeIn','easeOut','easeInOut']);
/** Validate and detach a rule action before accepting an editor/code write.
 * @param {object} action Camera leaf. @returns {object} Serializable leaf.
 */
export function copyCameraAction(action) {
  if (!action || !CAMERA_ACTIONS.includes(action.kind)) throw new TypeError('Invalid camera action.');
  const a={kind:action.kind};
  const number=(key,fallback) => {
    const n=action[key] ?? fallback;
    if (!Number.isFinite(n)) throw new TypeError('Invalid camera '+key);
    a[key]=n;
  };
  if (a.kind==='cameraFollow') {
    if (typeof action.nodeId!=='string' || !action.nodeId) throw new TypeError('Choose a camera target.');
    a.nodeId=action.nodeId;
  }
  if (['cameraZoomTo','cameraMoveTo'].includes(a.kind)) {
    number('duration',0);
    if (a.duration<0) throw new RangeError('Camera duration must be nonnegative.');
    a.easing=action.easing ?? 'linear';
    if (!CAMERA_EASINGS.includes(a.easing)) throw new TypeError('Invalid camera easing.');
  }
  if (a.kind==='cameraZoomTo') {
    number('zoom',1);
    if (a.zoom<MIN_PLAY_ZOOM || a.zoom>MAX_PLAY_ZOOM) throw new RangeError('Invalid camera zoom.');
  }
  if (['cameraMoveTo','cameraSetOffset'].includes(a.kind)) {number('x',0);number('y',0);}
  if (a.kind==='cameraShake') {
    // Omitted values use the authored settings at firing, not at editing time.
    for (const key of ['strength','duration']) if (action[key]!==undefined) {
      number(key,0); if(a[key]<0) throw new RangeError('Invalid camera shake.');
    }
  }
  return a;
}


/** Frozen old XY read admission. Canonical axis destinations are not old data. */
export function copyPositionReadAction(action) {
  if (action?.kind!=='copyPositionToVariables' || typeof action.nodeId!=='string' || !action.nodeId
      || !validVariableName(action.xVariable) || !validVariableName(action.yVariable) || action.xVariable===action.yVariable) {
    throw new TypeError('Copy position needs a node and two distinct numeric variable names.');
  }
  return {kind:action.kind,nodeId:action.nodeId,xVariable:action.xVariable,yVariable:action.yVariable};
}

/** Frozen old screen/world touch destinations, before basis transport. */
export function copyTouchAction(action) {
  if (action?.kind!=='copyTouchToVariables' || !['screen','world'].includes(action.space)
      || !validVariableName(action.xVariable) || !validVariableName(action.yVariable) || action.xVariable===action.yVariable) throw new TypeError('Choose a space and two distinct numeric variables.');
  return {kind:action.kind,space:action.space,xVariable:action.xVariable,yVariable:action.yVariable};
}

/** Frozen authored height extension admission, without invented floor data. */
export function copyZAction(action) {
  if (!action || !Z_ACTIONS.includes(action.kind)) throw new TypeError('Invalid Z action.');
  const { kind } = action;
  if (kind === 'copyZStateToVariable') {
    if (typeof action.nodeId !== 'string' || !action.nodeId || !Z_READ_FIELDS.includes(action.field)
        || !validVariableName(action.variable)) throw new TypeError('Z read needs a node, field and variable.');
    return { kind, nodeId:action.nodeId, field:action.field, variable:action.variable };
  }
  if (kind !== 'clearGroundHeight' && !Number.isFinite(action.value)) throw new TypeError('Z write needs a finite value.');
  const target = copyActionTarget(action.target);
  return { kind, ...(kind !== 'clearGroundHeight' && {value:action.value}), ...(target !== undefined && {target}) };
}


/** Frozen input edge kinds are authored identifiers, never sampled state. */
export const INPUT_TRIGGERS = Object.freeze(['gamepadButton','gamepadRelease','gamepadAxis','touchBegin','touchEnd']);

/** Admit the old input edge envelope without consulting live input sessions. */
export function copyInputTrigger(when) {
  const kind=when?.kind;
  if (!INPUT_TRIGGERS.includes(kind)) throw new TypeError('Invalid input trigger.');
  if (kind==='touchBegin' || kind==='touchEnd') {
    if (typeof when.target!=='string' || !when.target) throw new TypeError('Choose a node or screen.');
    return {kind,target:when.target};
  }
  if (kind==='gamepadAxis') {
    const {axis,threshold=0.5,direction=1}=when;
    if (!Number.isInteger(axis) || axis<0 || axis>3 || !Number.isFinite(threshold) || threshold<=0 || threshold>1 || ![-1,1].includes(direction)) throw new TypeError('Invalid axis crossing.');
    return {kind,axis,threshold,direction};
  }
  if (!Number.isInteger(when.button) || when.button<0 || when.button>16) throw new TypeError('Invalid standard button.');
  return {kind,button:when.button};
}


/** Frozen ordered leaf envelope. Nested sequence groups were not old data. */
export function actionEntries(then) {
  if (then?.kind !== 'sequence') return [then];
  if (!Array.isArray(then.actions) || !then.actions.length
      || then.actions.some(action => !action || typeof action !== 'object' || action.kind === 'sequence')) {
    throw new TypeError('An action sequence requires a nonempty list of leaf actions.');
  }
  return then.actions;
}


/** Frozen preset identities and leaf-kind admission before recursive validation. */
export function listSequencePresets(root) {
  const catalog = root.sequencePresets ?? [];
  if (!Array.isArray(catalog)) throw new TypeError('Sequence presets must be a list.');
  const ids = new Set();
  const kinds = [...Z_ACTIONS, 'copyTouchToVariables','copyPositionToVariables','saveToSlot','loadFromSlot','clearSlot','setTile','fillTiles','readTile','setText','setTextColor','showUI','hideUI','cameraFollow','cameraStopFollowing','cameraZoomTo','cameraMoveTo','cameraShake','cameraSetOffset','setServoSpeed', 'setServoStrength', 'setServoTarget', 'changeColor', 'destroy', 'stop', 'reverse', 'push', 'spawn',
    'setJointMotorSpeed', 'dropThroughOneWay', 'playSound', 'moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy',
    'cancelQueuedByLabel', 'setVariable', 'changeVariable', 'appendVariable'];
  return catalog.map(preset => {
    if (!preset || typeof preset.id !== 'string' || !preset.id.trim() || ids.has(preset.id)
        || typeof preset.name !== 'string' || !preset.name.trim()
        || !Array.isArray(preset.actions) || !preset.actions.length
        || preset.actions.some(action => !action || !kinds.includes(action.kind))) {
      throw new TypeError('A preset needs a unique identity, a name and leaf actions; nesting and cycles are forbidden.');
    }
    ids.add(preset.id);
    // Catalog detachment includes inherited spawn trees and signed native data.
    // Standard -0 tokens preserve values without teaching actions about schemas.
    return JSON.parse(stringifyProjectData(preset));
  });
}

