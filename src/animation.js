/**
 * Genre-neutral authored animation data and disposable playback.
 * All clocks receive simulation seconds, never wall time. The player calls
 * updateAnimations after collision/rules and before camera. This module does
 * not wake bodies. Transform animation can fight dynamic physics deliberately.
 * Catalogs are plain project data; WeakMaps are the only playback owners.
 */
export const EASINGS = Object.freeze({
  linear: t => t,
  'ease-in-quad': t => t*t,
  'ease-out-quad': t => 1-(1-t)*(1-t),
  'ease-in-out-quad': t => t < .5 ? 2*t*t : 1-(-2*t+2)**2/2,
  'ease-in-cubic': t => t*t*t,
  'ease-out-cubic': t => 1-(1-t)**3,
  'ease-in-out-cubic': t => t < .5 ? 4*t*t*t : 1-(-2*t+2)**3/2,
  step: () => 0,
});
export const ANIMATION_PROPERTIES = Object.freeze(['x','y','z','rotation','scaleX','scaleY','scaleZ','frame','color']);
export const ANIMATION_ACTIONS = Object.freeze(['playAnimation','stopAnimation','tween']);
const clips = new WeakMap(), tweens = new WeakMap(), frames = new WeakMap();
const finite = Number.isFinite;
const hex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const valueOK = (property,value) => property === 'color' ? hex(value) : finite(value) && (property !== 'frame' || Number.isInteger(value) && value >= 0);

/** Validate and detach a complete catalog atomically. Names are unique bindings.
 * Keys must be strictly increasing, nonnegative seconds. Empty tracks are inert.
 * Six-digit RGB color is supported because shapes already render color; opacity
 * is not supported because the renderer has no authored opacity property.
 * @param {object[]} [data] Authored clips. @returns {object[]} Detached catalog.
 */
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
        if (!key || !finite(key.time) || key.time < 0 || key.time <= previous
            || !valueOK(track.property,key.value) || !Object.hasOwn(EASINGS,key.easing)) throw new TypeError('Invalid animation keyframe.');
        previous = key.time;
        return {time:key.time,value:key.value,easing:key.easing};
      })};
    })};
  });
}

/** Replace the authored catalog through the same API as the dock. */
export function setClips(root, data) { root.clips = copyClips(data); return true; }
/** Read detached authored clips; runtime progress is never returned here. */
export function listClips(root) { return copyClips(root.clips); }
/** Duration has no separately authored trailing gap. Short tracks hold to this end. */
export function clipDuration(clip) { return Math.max(0,...clip.tracks.map(t => t.keys.at(-1)?.time ?? 0)); }

/** Evaluate one track at a step boundary. Before/after its keys it holds the
 * nearest endpoint. A key between steps is sampled, not moved or rounded.
 * Frame tracks hold integral indices even when a non-step easing is selected.
 */
export function sampleTrack(track, time) {
  const keys = track.keys;
  if (!keys.length) return undefined;
  if (time <= keys[0].time) return keys[0].value;
  for (let i=1;i<keys.length;i++) {
    const a=keys[i-1], b=keys[i];
    if (time >= b.time) continue;
    const t=EASINGS[a.easing]((time-a.time)/(b.time-a.time));
    if (track.property === 'color') {
      const channel = offset => Math.round(parseInt(a.value.slice(offset,offset+2),16)*(1-t)+parseInt(b.value.slice(offset,offset+2),16)*t).toString(16).padStart(2,'0');
      return '#'+channel(1)+channel(3)+channel(5);
    }
    const value=a.value+(b.value-a.value)*t;
    return track.property === 'frame' ? Math.floor(value+1e-12) : value;
  }
  return keys.at(-1).value;
}

/** Validate sprite data independent of assets. Frame grids contain equal cells,
 * row-major from the upper left; indices outside the grid are rejected.
 * playing is an authored start setting, not live progress. FPS zero holds.
 */
export function copySprite(data) {
  if (data === undefined) return undefined;
  if (!data || !Number.isInteger(data.columns) || data.columns < 1 || !Number.isInteger(data.rows) || data.rows < 1
      || !Number.isSafeInteger(data.columns*data.rows) || !Number.isInteger(data.frame) || data.frame < 0 || data.frame >= data.columns*data.rows
      || !finite(data.fps) || data.fps < 0 || typeof data.loop !== 'boolean' || typeof data.playing !== 'boolean') throw new TypeError('Invalid sprite frame grid.');
  return {columns:data.columns,rows:data.rows,frame:data.frame,fps:data.fps,loop:data.loop,playing:data.playing};
}
/** Set every grid/player field with atomic validation and reset its live clock. */
export function setSprite(node, data) {
  if (!node || !node.assetId) return false;
  const next=copySprite(data);
  if (next === undefined) delete node.sprite; else node.sprite=next;
  frames.delete(node); return true;
}
/** Get the cell source rectangle. Render observes, it never advances time. */
export function frameRect(sprite, width, height) {
  const s=copySprite(sprite), w=width/s.columns, h=height/s.rows;
  return {x:(s.frame%s.columns)*w,y:Math.floor(s.frame/s.columns)*h,w,h};
}

/** Read/write canonical local channels. Y remains independent depth, Z height.
 * Rotation is the planar Y-axis angle. Sprite frame/raster math stays asset-local.
 * Never call physics wake helpers or reinterpret authored values at playback. */
function read(node, property) {
  if (!node?.transform) return undefined;
  if (property === 'x' || property === 'y' || property === 'z') return node.transform.position[property];
  if (property === 'rotation') return node.transform.rotation.y;
  if (property === 'scaleX' || property === 'scaleY' || property === 'scaleZ') return node.transform.scale[property === 'scaleX'?'x':property === 'scaleY'?'y':'z'];
  if (property === 'frame') return node.sprite?.frame;
  if (property === 'color') return node.shape?.color;
}
function accepts(node, property, value) {
  return read(node,property) !== undefined && valueOK(property,value)
    && (property !== 'frame' || value < node.sprite.columns*node.sprite.rows);
}
function write(node, property, value) {
  if (!accepts(node,property,value)) return;
  if (property === 'x' || property === 'y' || property === 'z') node.transform.position[property]=value;
  else if (property === 'rotation') node.transform.rotation.y=value;
  else if (property === 'scaleX' || property === 'scaleY' || property === 'scaleZ') node.transform.scale[property === 'scaleX'?'x':property === 'scaleY'?'y':'z']=value;
  else if (property === 'frame') node.sprite.frame=value;
  else node.shape.color=value;
}

/** Bind a snapshot to an instance. One named clip per node; replacement begins
 * at zero and writes its initial pose immediately. Rejection is lossless.
 */
export function playAnimation(root, node, name) {
  const clip=listClips(root).find(c => c.name === name);
  if (!node || !clip || !clip.tracks.every(t => t.keys.every(k => accepts(node,t.property,k.value)))) return false;
  const state={clip,time:0,steps:0}; clips.set(node,state); apply(node,state); return true;
}
/** Stop named clip and transient tween instantly, retaining the last pose. */
export function stopAnimation(node) { const changed=clips.delete(node); return tweens.delete(node) || changed; }
/** A common-case tween is a transient one-track clip. It is independent of the
 * named slot: named clip writes first, tween second. A new tween replaces the
 * previous tween, not the named clip. Final tween value holds until another write.
 */
export function tween(node, property, value, duration, easing='linear') {
  const start=read(node,property);
  if (!accepts(node,property,value) || !valueOK(property,start) || !finite(duration) || duration < 0 || !Object.hasOwn(EASINGS,easing)) return false;
  const clip={name:'',loop:false,tracks:[{property,keys:duration === 0 ? [{time:0,value,easing}] : [{time:0,value:start,easing},{time:duration,value,easing:'linear'}]}]};
  const state={clip,time:0,steps:0}; tweens.set(node,state); apply(node,state); return true;
}
function apply(node,state) {
  for (const track of state.clip.tracks) { const v=sampleTrack(track,state.time); if(v !== undefined) write(node,track.property,v); }
}
/** Integer fixed-step counts avoid cumulative floating drift at exact loop ends.
 * Nonfixed embedders may supply dt, but only identical schedules are promised.
 */
function advance(node,state,dt) {
  state.steps++;
  state.elapsed=(state.elapsed ?? 0)+dt;
  const elapsed=Math.abs(dt-1/60)<1e-14 ? state.steps/60 : state.elapsed;
  const end=clipDuration(state.clip);
  state.time=end === 0 ? 0 : state.clip.loop ? ((elapsed%end)+end)%end : Math.min(elapsed,end);
  if (state.time < 1e-12 || end-state.time < 1e-12 && state.clip.loop) state.time=0;
  apply(node,state);
}
/** Animation pass: frame player, named clip, transient tween, then children.
 * Zero-time initialization does not earn a step. Detached nodes retain no roots.
 */
export function updateAnimations(root, dt) {
  if (!finite(dt) || dt <= 0) return;
  function visit(node) {
    const s=node.sprite;
    if (s?.playing) {
      let f=frames.get(node);
      if (!f) frames.set(node,f={steps:0,elapsed:0,start:s.frame});
      f.steps++; f.elapsed+=dt;
      const elapsed=Math.abs(dt-1/60)<1e-14 ? f.steps/60 : f.elapsed;
      const index=f.start+Math.floor(elapsed*s.fps+1e-10), count=s.columns*s.rows;
      s.frame=s.loop ? index%count : Math.min(index,count-1);
    }
    if (clips.has(node)) advance(node,clips.get(node),dt);
    if (tweens.has(node)) {
      const state=tweens.get(node); advance(node,state,dt);
      if (state.time >= clipDuration(state.clip)) tweens.delete(node);
    }
    for (const child of node.children ?? []) visit(child);
  }
  visit(root);
}
/** Observational code API for diagnostics, never serialized. */
export function animationState(node) {
  const s=clips.get(node); return s ? {name:s.clip.name,time:s.time,steps:s.steps} : null;
}
/** Validate action data using the same fields as the dock rule composer. */
export function copyAnimationAction(action) {
  if (!ANIMATION_ACTIONS.includes(action?.kind)) throw new TypeError('Invalid animation action.');
  const {kind}=action;
  if (kind === 'playAnimation') {
    if (typeof action.clip !== 'string' || !action.clip.trim()) throw new TypeError('Expected a clip name.');
    return {kind,clip:action.clip};
  }
  if (kind === 'stopAnimation') return {kind};
  const {property,value,duration,easing='linear'}=action;
  if (!ANIMATION_PROPERTIES.includes(property) || !valueOK(property,value) || !finite(duration) || duration < 0 || !Object.hasOwn(EASINGS,easing)) throw new TypeError('Invalid tween.');
  return {kind,property,value,duration,easing};
}
/** Failed actions return false without queuing a retry. Rules spend the event. */
export function executeAnimationAction(root,node,action) {
  try {
    const a=copyAnimationAction(action);
    return a.kind === 'playAnimation' ? playAnimation(root,node,a.clip) : a.kind === 'stopAnimation' ? stopAnimation(node) : tween(node,a.property,a.value,a.duration,a.easing);
  } catch { return false; }
}
