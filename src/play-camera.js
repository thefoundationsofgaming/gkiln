/**
 * Play camera math and shared game-feel settings. No DOM, clock, or engine ticks.
 * Smoothing is a time constant in play seconds: after that time, the remaining
 * distance to a stationary target is divided by Math.E. Zero locks exactly.
 * Pure advanceCamera accepts and returns plain values for deterministic tests.
 * Runtime cameras live in a WeakMap, never on the serializable scene tree.
 */
import { composeWorldTransform, worldTransformAffine } from './transform.js';
import { stringifyProjectData } from './project-json.js';

export const MIN_PLAY_ZOOM = 0.25;
export const MAX_PLAY_ZOOM = 4;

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

/** Shared project setter used by code and the visual field.
 * @param {object} root Scene. @param {number} seconds Catch-up time constant.
 * @returns {boolean} Whether the project changed.
 */
export function setCameraSmoothing(root, seconds) {
  const next = readPlaySettings({ playSettings: { ...readPlaySettings(root), cameraSmoothing: seconds } });
  const changed=!Object.is(readPlaySettings(root).cameraSmoothing,next.cameraSmoothing);
  // A shortcut changes the same native authored channels as individual fields.
  // Validate the complete camera candidate before changing the scalar shortcut.
  const cameraChanged=root.camera ? setCameraConfig(root,{smoothingX:seconds,smoothingY:seconds,smoothingZ:seconds}) : false;
  if(changed)root.playSettings=next;
  return changed || cameraChanged;
}

/** Set the creator's starting zoom, not an active player's temporary zoom.
 * @param {object} root Scene. @param {number} value Zoom multiplier.
 * @returns {boolean} Whether project data changed.
 */
export function setDefaultPlayZoom(root, value) {
  const next = { ...readPlaySettings(root), defaultPlayZoom: clampPlayZoom(value) };
  const changed=!Object.is(readPlaySettings(root).defaultPlayZoom,next.defaultPlayZoom);
  const cameraChanged=root.camera ? setCameraConfig(root,{zoom:next.defaultPlayZoom}) : false;
  if(changed)root.playSettings=next;
  return changed || cameraChanged;
}

/** Pure follow integration. A null target immediately restores the fixed view.
 * @param {{x:number,y:number}} position Previous camera center in world pixels.
 * @param {{x:number,y:number}|null} target Current world target origin.
 * @param {number} seconds Elapsed unpaused play seconds.
 * @param {number} smoothing Nonnegative time constant in seconds.
 * @returns {{x:number,y:number}} New center; inputs are never changed.
 */
export function advanceCamera(position, target, seconds, smoothing) {
  if (!target) return { x: 0, y: 0 };
  if (smoothing === 0) return { ...target };
  // expm1 avoids losing precision for very small play steps.
  const amount = -Math.expm1(-Math.max(0, seconds) / smoothing);
  return { x: position.x + (target.x - position.x) * amount,
    y: position.y + (target.y - position.y) * amount };
}

/** Get one disposable camera per play world. Initial center is the fixed view.
 * @param {object} root Disposable play scene. @returns {object} Session state.
 */
export function playCameraSession(root) {
  // Input, actions and renderer share one native XYZ camera for every world.
  return runtimeCamera(root);
}

/** Set temporary player zoom through the same path used by wheel and keys.
 * @param {object} root Play scene. @param {number} value Multiplier.
 * @returns {number} Clamped session value; project defaults remain untouched.
 */
export function setPlayZoom(root, value) {
  return playCameraSession(root).zoom = clampPlayZoom(value);
}

/** Pure render view. Zoom pivots on the target even during catch-up.
 * @param {object} position Smoothed world center.
 * @param {object|null} target World origin of follow target, or null.
 * @param {number} width Canvas width. @param {number} height Canvas height.
 * @param {number} zoom Session multiplier. @returns {object} Canvas transform.
 */
export function cameraView(position, target, width, height, zoom) {
  return { zoom, x: target ? width / 2 - position.x + target.x * (1 - zoom) : width / 2 * (1 - zoom),
    y: target ? height / 2 - position.y + target.y * (1 - zoom) : height / 2 * (1 - zoom) };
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
    smoothingY: legacy.cameraSmoothing, smoothingZ: legacy.cameraSmoothing, zoom: legacy.defaultPlayZoom };
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new TypeError('Invalid camera configuration.');
  const c = { enabled: false, followTarget: null, smoothingX: 0, smoothingY: 0, smoothingZ: 0,
    offsetX: 0, offsetY: 0, offsetZ: 0, pitch: 0, zoom: 1, bounds: null,
    shake: { strength: 8, duration: 0.3, seed: 1 }, ...source };
  if (typeof c.enabled !== 'boolean' || !(c.followTarget === null
      || typeof c.followTarget === 'string' && c.followTarget.length > 0)) throw new TypeError('Invalid camera target.');
  for (const key of ['smoothingX','smoothingY','smoothingZ','offsetX','offsetY','offsetZ','pitch','zoom']) {
    if (!Number.isFinite(c[key]) || (['smoothingX','smoothingY','smoothingZ'].includes(key) && c[key] < 0)) throw new TypeError('Invalid camera '+key); 
  }
  if (Math.abs(c.pitch) >= Math.PI/2) throw new RangeError('Camera pitch must be between negative and positive quarter turn.');
  if (c.zoom < MIN_PLAY_ZOOM || c.zoom > MAX_PLAY_ZOOM) throw new RangeError('Camera zoom must be between 0.25 and 4.');
  let bounds = null;
  if (c.bounds !== null) {
    if (!c.bounds || typeof c.bounds !== 'object' || Array.isArray(c.bounds)) throw new TypeError('Invalid camera bounds.');
    bounds = {};
    for (const k of ['minX','maxX','minY','maxY','minZ','maxZ']) if (c.bounds[k] !== undefined) {
      if (!Number.isFinite(c.bounds[k])) throw new TypeError('Invalid camera bound.');
      bounds[k] = c.bounds[k];
    }
    if (bounds.minX > bounds.maxX || bounds.minY > bounds.maxY || bounds.minZ > bounds.maxZ) throw new RangeError('Camera bounds must be ordered.');
  }
  const shake = { strength: 8, duration: 0.3, seed: 1, ...c.shake };
  if (!c.shake || typeof c.shake !== 'object' || Array.isArray(c.shake) || !Number.isFinite(shake.strength) || shake.strength < 0
      || !Number.isFinite(shake.duration) || shake.duration < 0 || !Number.isInteger(shake.seed)
      || shake.seed < 0 || shake.seed > 4294967295) throw new TypeError('Invalid camera shake settings.');
  return { enabled:c.enabled, followTarget:c.followTarget, smoothingX:c.smoothingX, smoothingY:c.smoothingY,smoothingZ:c.smoothingZ,
    offsetX:c.offsetX, offsetY:c.offsetY,offsetZ:c.offsetZ,pitch:c.pitch, zoom:c.zoom, bounds, shake };
}

/** Atomically edit any visual field through one shared data API.
 * @param {object} root Authored world. @param {object} patch Config field changes.
 * Nested bounds and shake are complete replacements. Live actions never call this.
 * @returns {boolean} Whether authored data changed.
 */
export function setCameraConfig(root, patch) {
  const before = readCameraConfig(root);
  const after = readCameraConfig({camera:{...before,...patch}});
  if (root.camera && stringifyProjectData(before) === stringifyProjectData(after)) return false;
  root.camera = after;
  return true;
}

/** Resolve the target through the complete canonical hierarchy in world XYZ.
 * @param {object} root Scene. @param {string|null} id Stable identity.
 * @returns {object|null} World origin, or null after deletion or stale reference.
 */
function cameraTargetPoint(root, id) {
  // Canonical composition owns hierarchy, mirrored scale and projection.
  // Projection happens only when constructing the render view, not during follow.
  function visit(node, parent) {
    const world = composeWorldTransform(parent, node.transform);
    if (id && node.id === id) {
      const m=worldTransformAffine(world);return {x:m[3],y:m[7],z:m[11]};
    }
    for (const child of node.children) {
      const found = visit(child, world);
      if (found) return found;
    }
    return null;
  }
  return visit(root, [1,0,0,1,0,0]);
}

const cameras = new WeakMap();
/** Obtain runtime-only state. Width/height establish the authored fixed center.
 * @param {object} root Disposable scene. @param {number} width Canvas width.
 * @param {number} height Canvas height. @returns {object} Mutable runtime session.
 */
export function runtimeCamera(root, width=960, height=600) {
  if (!cameras.has(root)) {
    const config=readCameraConfig(root);
    cameras.set(root,{enabled:config.enabled,followTarget:config.followTarget,authoredFollowTarget:config.followTarget,
      position:{x:width/2,y:0,z:-height/2},zoom:config.zoom,offsetX:config.offsetX,offsetY:config.offsetY,offsetZ:config.offsetZ,pitch:config.pitch,
      seed:config.shake.seed,shake:null,shakeOffset:{x:0,y:0,z:-0},move:null,zoomMove:null});
  }
  const s=cameras.get(root),config=readCameraConfig(root);
  // Authored target edits invalidate the followed identity, not the native session.
  // Runtime follow commands remain disposable until the authored identity changes.
  if(s.authoredFollowTarget!==config.followTarget) {
    s.authoredFollowTarget=config.followTarget;s.followTarget=config.followTarget;
    s.enabled=config.enabled;s.move=null;
    if(!config.followTarget) s.position={x:width/2,y:0,z:-height/2};
  }
  return s;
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
  if (['cameraMoveTo','cameraSetOffset'].includes(a.kind)) {number('x',0);number('y',0);number('z',0);}
  if (a.kind==='cameraShake') {
    // Omitted values use the authored settings at firing, not at editing time.
    for (const key of ['strength','duration']) if (action[key]!==undefined) {
      number(key,0); if(a[key]<0) throw new RangeError('Invalid camera shake.');
    }
  }
  return a;
}

/** Execute one camera command on a disposable scene. Missing targets return false
 * and do not enqueue retries: the rules pass has already spent the event.
 * Move-to releases follow; zoom does not. New tweens replace the same channel.
 * @param {object} root Play scene. @param {object} action Shared rule/code leaf.
 * @returns {boolean} Whether the command could execute.
 */
export function executeCameraAction(root, action) {
  const a=copyCameraAction(action), s=runtimeCamera(root), c=readCameraConfig(root);
  if (a.kind==='cameraFollow') {
    if (!cameraTargetPoint(root,a.nodeId)) return false;
    s.enabled=true; s.followTarget=a.nodeId; s.move=null;
  } else if (a.kind==='cameraStopFollowing') s.followTarget=null;
  else if(a.kind==='cameraSetOffset') {s.offsetX=a.x;s.offsetY=a.y;s.offsetZ=a.z;}
  else if(a.kind==='cameraShake') { s.enabled=true; s.shake={strength:a.strength ?? c.shake.strength,
    duration:a.duration ?? c.shake.duration,time:0}; }
  else if(a.kind==='cameraZoomTo') {
    s.enabled=true;
    s.zoomMove={from:s.zoom,to:a.zoom,time:0,duration:a.duration,easing:a.easing};
    if(!a.duration) {s.zoom=a.zoom;s.zoomMove=null;}
  } else if(a.kind==='cameraMoveTo') {
    s.enabled=true;
    s.followTarget=null;
    s.move={from:{...s.position},to:{x:a.x,y:a.y,z:a.z},time:0,duration:a.duration,easing:a.easing};
    if(!a.duration) {s.position={x:a.x,y:a.y,z:a.z};s.move=null;}
  }
  return true;
}

/** Easing is evaluated from elapsed simulation time, never accumulated fractions. */
function cameraEase(t, kind) {
  return kind==='easeIn' ? t*t : kind==='easeOut' ? t*(2-t)
    : kind==='easeInOut' ? t*t*(3-2*t) : t;
}
/** Advance after movement, collision and rules on their same fixed dt. Draw is
 * strictly observational. Bounds clamp the center after smoothing and moves;
 * shake is a render offset and cannot move the simulation center or physics.
 * @param {object} root Disposable world. @param {number} dt Fixed seconds.
 * @param {number} width View width. @param {number} height View height.
 * @returns {object} Runtime state for inspection and tests.
 */
export function updateCamera(root, dt, width=960, height=600) {
  const c=readCameraConfig(root),s=runtimeCamera(root,width,height);
  if(!Number.isFinite(dt) || dt<0) throw new TypeError('Invalid camera step.');
  if(!s.enabled) return s;
  if(s.move) {
    const m=s.move; m.time=Math.min(m.duration,m.time+dt);
    const t=cameraEase(m.duration ? m.time/m.duration : 1,m.easing);
    s.position={x:m.from.x+(m.to.x-m.from.x)*t,y:m.from.y+(m.to.y-m.from.y)*t,
      z:-(-m.from.z+(-m.to.z- -m.from.z)*t)};
    if(m.time>=m.duration) s.move=null;
  } else {
    const p=cameraTargetPoint(root,s.followTarget);
    if(p) for(const [axis,tau,offset] of [['x',c.smoothingX,s.offsetX],['y',c.smoothingY,s.offsetY],['z',c.smoothingZ,s.offsetZ]]) {
      const amount=tau===0 ? 1 : -Math.expm1(-dt/tau);
      // Keep the height row conjugated in the frozen screen arithmetic order.
      // This is one native runtime, not schema dispatch or a comparison fix.
      if(axis==='z') s.position.z=-(-s.position.z+(-p.z+ -offset- -s.position.z)*amount);
      else s.position[axis]+=(p[axis]+offset-s.position[axis])*amount;
    }
  }
  if(s.zoomMove) {
    const m=s.zoomMove; m.time=Math.min(m.duration,m.time+dt);
    s.zoom=m.from+(m.to-m.from)*cameraEase(m.duration ? m.time/m.duration : 1,m.easing);
    if(m.time>=m.duration) s.zoomMove=null;
  }
  for(const [axis,lo,hi] of [['x','minX','maxX'],['y','minY','maxY']]) {
    if(c.bounds?.[lo]!==undefined) s.position[axis]=Math.max(c.bounds[lo],s.position[axis]);
    if(c.bounds?.[hi]!==undefined) s.position[axis]=Math.min(c.bounds[hi],s.position[axis]);
  }
  // Height bounds reverse the old vertical endpoint order exactly.
  if(c.bounds?.maxZ!==undefined) s.position.z=Math.min(c.bounds.maxZ,s.position.z);
  if(c.bounds?.minZ!==undefined) s.position.z=Math.max(c.bounds.minZ,s.position.z);
  s.shakeOffset={x:0,y:0,z:-0};
  if(s.shake && dt>0) {
    const q=s.shake;q.time=Math.min(q.duration,q.time+dt);
    const strength=q.duration ? q.strength*(1-q.time/q.duration) : 0;
    for(const axis of ['x','z']) {
      // Unsigned LCG uses exactly two samples per active fixed step.
      s.seed=(Math.imul(1664525,s.seed)+1013904223)>>>0;
      const sample=(s.seed/4294967296*2-1)*strength;
      s.shakeOffset[axis]=axis==='z' ? -sample : sample;
    }
    if(q.time>=q.duration) s.shake=null;
  }
  return s;
}
/** Center-pivot runtime view, independent of the target's unsmoothed origin.
 * Disabled cameras preserve the authored fixed view. Resize changes only the
 * screen center, never the world center, target, zoom or simulation history.
 * @param {object} root Play scene. @param {number} width Pixels.
 * @param {number} height Pixels. @returns {object} Renderer view.
 */
export function runtimeCameraView(root,width,height) {
  const s=runtimeCamera(root,width,height);
  // A disabled follow still permits disposable input zoom around the fixed center.
  if(!s.enabled) return {zoom:s.zoom,x:width/2*(1-s.zoom),y:height/2*(1-s.zoom)};
  const x=s.position.x+s.shakeOffset.x;
  // The zero-pitch door retains its exact old add/sign order, even at zero.
  const y=s.pitch===0 ? -s.position.z+ -s.shakeOffset.z
    : Math.sin(s.pitch)*(s.position.y+s.shakeOffset.y)-Math.cos(s.pitch)*(s.position.z+s.shakeOffset.z);
  const view={zoom:s.zoom,x:width/2-x*s.zoom,y:height/2-y*s.zoom};
  if(s.pitch!==0) view.pitch=s.pitch;
  return view;
}
