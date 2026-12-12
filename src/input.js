/**
 * Sampled, genre-neutral input primitives. No DOM is required by the reducer.
 * One browser pad snapshot enters each fixed step. Pointer edges are buffered
 * until that boundary, so a short begin/end pair is not lost between steps.
 * Runtime state lives outside project data and never survives Stop.
 */
import { composeWorldTransform, projectWorldTransform, inverseProjectedPoint, unprojectWorldPoint } from './transform.js';
import { textPickBounds } from './text-ui.js';
import { runtimeCameraView } from './play-camera.js';
import { validVariableName, variableType, setVariable, copyReadMultipliers, copyPointToVariables } from './variables.js';

export const INPUT_TRIGGERS = ['gamepadButton','gamepadRelease','gamepadAxis','touchBegin','touchEnd'];
export const GAMEPAD_BUTTONS = ['A','B','X','Y','Left bumper','Right bumper','Left trigger','Right trigger','Back','Start','Left stick','Right stick','D-pad up','D-pad down','D-pad left','D-pad right','Home'];
export const GAMEPAD_AXES = ['Left stick X','Left stick Y','Right stick X','Right stick Y'];
const sessions = new WeakMap();
const emptyPad = () => ({connected:false,index:null,id:'',buttons:[],axes:[0,0,0,0]});
const clone = value => structuredClone(value);

/** Validate authored indices, not controller-specific labels. */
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

/** Native world XYZ or screen XY destinations are optional independent channels.
 * At least one distinct numeric destination is required; absent axes stay absent.
 */
export function copyTouchAction(action) {
  if (action?.kind!=='copyTouchToVariables' || !['screen','world'].includes(action.space)) throw new TypeError('Choose a touch space.');
  const out={kind:action.kind,space:action.space},names=[];
  for(const axis of ['x','y','z']) {
    const key=axis+'Variable',name=action[key];
    if(name===undefined) continue;
    if((axis==='z' && action.space==='screen') || !validVariableName(name) || names.includes(name)) throw new TypeError('Choose distinct numeric touch destinations.');
    names.push(name);out[key]=name;
  }
  if(!names.length) throw new TypeError('Choose at least one touch destination.');
  const multipliers=copyReadMultipliers(action.multipliers,['x','y','z'].filter(axis=>out[axis+'Variable']!==undefined));
  return {...out,...(multipliers===undefined?{}:{multipliers})};
}

/** Start a disposable input session. Browser access is injected for CI. */
export function startInput(root,{getGamepads=()=>globalThis.navigator?.getGamepads?.()??[],textBounds}={}) {
  const session={getGamepads,textBounds,sampledTouches:[],pad:emptyPad(),previous:emptyPad(),pending:[],events:[],pointers:new Map(),recent:null,steps:0};
  sessions.set(root,session);
  return ()=>{if(sessions.get(root)===session)sessions.delete(root);};
}

/** Remove only the viewport transform. Picking consumes this projected point. */
function touchViewPosition(screen,view) {
  const pitch=view?.pitch ?? 0;
  if (!view || ![view.zoom,view.x,view.y,screen?.x,screen?.y,pitch].every(Number.isFinite)
      || view.zoom===0 || Math.abs(pitch)>=Math.PI/2) return null;
  const x=(screen.x-view.x)/view.zoom,y=(screen.y-view.y)/view.zoom;
  return [x,y].every(Number.isFinite)?{x,y}:null;
}

/** Invert the active camera onto an explicit native world Y reference plane.
 * A touch ray does not claim the unknown depth of the node it intersects.
 * @param {object} root Scene. @param {object} screen Canvas pixel point.
 * @param {number} width Canvas width. @param {number} height Canvas height.
 * @param {object} view Active viewport. @param {number} depth Native Y plane.
 * @returns {object|null} Native XYZ, or no representable point.
 */
export function touchWorldPosition(root,screen,width,height,view=runtimeCameraView(root,width,height),depth=0) {
  const point=touchViewPosition(screen,view);
  return point ? unprojectWorldPoint(point,view.pitch ?? 0,depth) : null;
}

/** Full ancestor matrices match rendering, including shear and mirrored scale.
 * Every intersected shaped node is a target. A singular node cannot be hit.
 */
export function hitTouchNodes(root,point,{textBounds,zoom=1,pitch=0}={}) {
  const hits=[];
  if (!point) return hits;
  function visit(node,parent) {
    const m=composeWorldTransform(parent,node.transform);
    // Invert the complete projected drawing plane, never a projected parent.
    const local=inverseProjectedPoint(projectWorldTransform(m,pitch),point);
    if (local) {
      const {x,y}=local,s=node.shape;
      const map=node.kind==='tilemap'?node.tilemap:null;
      const bounds=s?.kind==='text'?textBounds?.(s,root,zoom):null;
      const inside=map?x>=0 && y>=0 && x<=map.columns*map.tileWidth && y<=map.rows*map.tileHeight
        :bounds?Math.abs(x-(bounds.cx??0))<=bounds.w/2 && Math.abs(y-(bounds.cy??0))<=bounds.h/2
        :s?.kind==='circle'?x*x+y*y<=s.r*s.r:s?.kind==='rect'?Math.abs(x)<=s.w/2 && Math.abs(y)<=s.h/2:false;
      if(inside && node.id) hits.push(node.id);
    }
    for(const child of node.children??[])visit(child,m);
  }
  visit(root,[1,0,0,1,0,0]);return hits;
}

/** Code and browser handlers share this per-pointer reducer. End remembers begin
 * targets regardless of drift. Screen coordinates are canvas pixels, not CSS or
 * client coordinates. World coordinates are captured through the current camera.
 */
export function queueTouch(root,type,pointerId,screen,width=960,height=600,view) {
  const s=sessions.get(root);if(!s)return false;
  if(!['begin','move','end','cancel'].includes(type) || ![screen?.x,screen?.y].every(Number.isFinite))return false;
  const old=s.pointers.get(pointerId);
  if(type==='begin' ? !!old : !old)return false;
  const activeView=view??runtimeCameraView(root,width,height);
  const world=touchWorldPosition(root,screen,width,height,activeView);
  const projected=touchViewPosition(screen,activeView);
  const event={type:type==='cancel'?'end':type,pointerId,screen:{...screen},world,targets:type==='begin'?hitTouchNodes(root,projected,{textBounds:s.textBounds,zoom:activeView.zoom,pitch:activeView.pitch??0}):old.targets.slice(),cancelled:type==='cancel'};
  if(type==='end' || type==='cancel')s.pointers.delete(pointerId);else s.pointers.set(pointerId,event);
  s.pending.push(event);return true;
}

/** Exactly one call to getGamepads per step. Disconnect is not a release edge.
 * Lowest browser index among connected standard pads wins. Browsers can reorder
 * indices and hide pads until interaction. No claim about physical history is
 * possible between polls; only sampled crossings exist for a gamepad.
 */
export function sampleInput(root) {
  const s=sessions.get(root);if(!s)return readInput(root);
  let pads=[];try{pads=Array.from(s.getGamepads()??[]);}catch{ /* Restricted browser: disconnected, not a crash. */ }
  const p=pads.filter(p=>p?.connected && p.mapping==='standard').sort((a,b)=>a.index-b.index)[0];
  const next=p?{connected:true,index:p.index,id:String(p.id??''),buttons:Array.from({length:17},(_,i)=>({pressed:!!p.buttons?.[i]?.pressed,touched:!!p.buttons?.[i]?.touched,value:Number.isFinite(p.buttons?.[i]?.value)?p.buttons[i].value:0})),axes:Array.from({length:4},(_,i)=>Number.isFinite(p.axes?.[i])?Math.max(-1,Math.min(1,p.axes[i])):0)}:emptyPad();
  s.previous=s.pad.connected && next.connected && s.pad.index===next.index && s.pad.id===next.id?s.pad:emptyPad();
  s.pad=next;s.events=s.pending;s.pending=[];s.sampledTouches=clone([...s.pointers.values()]);
  if(s.events.length)s.recent=s.events.at(-1);
  s.steps++;return readInput(root);
}

/** Detached raw sampled state. Per-touch records are intentionally code-only. */
export function readInput(root) {
  const s=sessions.get(root);
  return s?clone({gamepad:s.pad,touches:s.sampledTouches,activeCount:s.sampledTouches.length,recent:s.recent,events:s.events,steps:s.steps}):{gamepad:emptyPad(),touches:[],activeCount:0,recent:null,events:[],steps:0};
}

/** Code parity with Rules: all sibling rules see the same unconsumed edge list. */
export function inputTriggerEvents(root,when) {
  const s=sessions.get(root);if(!s)return [];
  const w=copyInputTrigger(when);
  if(w.kind==='touchBegin' || w.kind==='touchEnd')return clone(s.events.filter(e=>e.type===(w.kind==='touchBegin'?'begin':'end') && (w.target==='screen' || e.targets.includes(w.target))));
  if(!s.pad.connected)return [];
  const now=s.pad,old=s.previous;
  const fired=w.kind==='gamepadAxis'?now.axes[w.axis]*w.direction>=w.threshold && old.axes[w.axis]*w.direction<w.threshold
    :w.kind==='gamepadButton'?now.buttons[w.button].pressed && !old.buttons[w.button]?.pressed:!now.buttons[w.button].pressed && !!old.buttons[w.button]?.pressed;
  return fired?[{kind:w.kind}]:[];
}

/** Atomic copy of the most recent sampled touch, not a per-rule hidden cursor.
 * Missing world data or incompatible destinations spend the triggering event.
 */
export function copyTouchToVariables(root,space,xVariable,yVariable,zVariable,multipliers) {
  const s=sessions.get(root),point=s?.recent?.[space];
  if(!['screen','world'].includes(space) || !point || (space==='screen' && zVariable!==undefined))return false;
  const channels=[['x',xVariable],['y',yVariable],['z',zVariable]].filter(([,name])=>name!==undefined);
  return copyPointToVariables(root,point,channels,multipliers);
}

/** Pointer Events are the single play-surface door. Chrome stays untouched.
 * Capture keeps drift/end delivery. Cleanup restores every changed style.
 */
export function bindTouchInput(canvas,root,active) {
  // Browser text metrics share the exact editor pick bounds. Headless callers
  // may inject textBounds in startInput instead of depending on a DOM canvas.
  const s=sessions.get(root),oldBounds=s?.textBounds,ctx=canvas.getContext?.('2d');
  if(s && ctx)s.textBounds=(text,world,zoom)=>textPickBounds(ctx,text,world,zoom);
  const old={touchAction:canvas.style.touchAction,userSelect:canvas.style.userSelect};
  canvas.style.touchAction='none';canvas.style.userSelect='none';
  const listeners=[];
  for(const [name,type] of [['pointerdown','begin'],['pointermove','move'],['pointerup','end'],['pointercancel','cancel'],['lostpointercapture','cancel']]) {
    const fn=e=>{
      if(e.pointerType!=='touch')return;
      const previous=s?.pointers.get(e.pointerId);
      if(!active()) {
        // Pause rejects new input, but an owned release must not become held
        // after Resume. Retire at its last admitted sample without a new hit.
        if(previous && (type==='end' || type==='cancel')) {
          e.preventDefault();queueTouch(root,'cancel',e.pointerId,previous.screen,canvas.width,canvas.height);
        }
        return;
      }
      e.preventDefault();const r=canvas.getBoundingClientRect();
      if(![r.width,r.height].every(v=>Number.isFinite(v)&&v>0)) {
        // Layout loss has no new inverse. Retire an owned pointer as cancelled
        // at its last admitted screen sample, never strand it as held forever.
        if(previous && (type==='end' || type==='cancel'))
          queueTouch(root,'cancel',e.pointerId,previous.screen,canvas.width,canvas.height);
        return;
      }
      queueTouch(root,type,e.pointerId,{x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height},canvas.width,canvas.height);
      if(type==='begin')try{canvas.setPointerCapture?.(e.pointerId);}catch{ /* Synthetic pointers have no native capture. */ }
    };
    canvas.addEventListener(name,fn,{passive:false});listeners.push([name,fn]);
  }
  const prevent=e=>{if(active())e.preventDefault();};
  canvas.addEventListener('contextmenu',prevent);
  return ()=>{if(s)s.textBounds=oldBounds;for(const [name,fn] of listeners)canvas.removeEventListener(name,fn);canvas.removeEventListener('contextmenu',prevent);Object.assign(canvas.style,old);};
}
