import { stringifyProjectData } from './project-json.js';
import { getVariable, variableType, interpolateText } from './variables.js';

/**
 * Browser-font text and viewport UI primitives. All records are plain authored
 * data. Canvas metrics are observational: no measurement enters a rule or any
 * physics pass. Missing families fall through browser stacks; no font is loaded.
 * Empty content paints no glyphs. Line breaks preserve empty lines. Oversized
 * words break by Unicode code point, so even narrow boxes always make progress.
 */
export const FONT_STACKS = Object.freeze({
  sans: 'Arial, Helvetica, sans-serif', serif: 'Georgia, Times New Roman, serif',
  monospace: 'Courier New, Courier, monospace', verdana: 'Verdana, Geneva, sans-serif',
  tahoma: 'Tahoma, Geneva, sans-serif', trebuchet: 'Trebuchet MS, Arial, sans-serif',
});
export const ANCHORS = Object.freeze(['top-left','top-center','top-right','center-left','center','center-right','bottom-left','bottom-center','bottom-right']);
export const TEXT_ACTIONS = Object.freeze(['setText','setTextColor','showUI','hideUI']);
const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const clone = value => JSON.parse(stringifyProjectData(value));

/** Normalize all inspector-settable text fields, rejecting invalid edits atomically.
 * template/fontSize remain compatible with earlier text shapes and string tokens.
 * @param {object} [data] Partial authored text. @returns {object} Detached fields.
 */
export function copyText(data = {}) {
  const result = { template: data.template ?? '', fontFamily: data.fontFamily ?? 'sans',
    fontSize: data.fontSize ?? 32, fontWeight: data.fontWeight ?? 'normal',
    color: data.color ?? '#fff4e4', align: data.align ?? 'left',
    wrapWidth: data.wrapWidth ?? 0, screenSizeLock: data.screenSizeLock ?? false };
  if (typeof result.template !== 'string' || !Object.hasOwn(FONT_STACKS,result.fontFamily)
      || !finite(result.fontSize) || result.fontSize <= 0 || !color(result.color)
      || !['normal','bold'].includes(result.fontWeight) || !['left','center','right'].includes(result.align)
      || !finite(result.wrapWidth) || result.wrapWidth < 0 || typeof result.screenSizeLock !== 'boolean') {
    throw new TypeError('Invalid text fields.');
  }
  return result;
}

/** Mark a scene node as render-only text. Transform and parenting stay ordinary.
 * @param {object} node Node to configure. @param {object} [fields] Partial text.
 * @returns {boolean} Accepted, without mutating on failure.
 */
export function setWorldText(node, fields = {}) {
  if (!node) return false;
  try {
    const text = copyText({ ...(node.shape?.kind === 'text' ? node.shape : {}), ...fields });
    node.kind = 'text'; node.shape = { kind:'text', ...text };
    // Text never owns a body or collision geometry, including after imports.
    delete node.behaviors; delete node.collisionParts; delete node.assetId;
    return true;
  } catch { return false; }
}

/** Copy a viewport element. Nine anchors place its same edge/center at the
 * viewport edge/center. Offset is canvas pixels, independent of camera or DPR.
 * Labels and buttons share text fields; panels own only fill and border.
 */
export function copyUIElement(data) {
  if (!data || !['label','panel','button'].includes(data.kind) || typeof data.id !== 'string' || !data.id) throw new TypeError('Invalid UI identity.');
  const e = { id:data.id, kind:data.kind, name:data.name ?? data.kind,
    anchor:data.anchor ?? 'top-left', offset:{x:data.offset?.x ?? 0,y:data.offset?.y ?? 0},
    size:{w:data.size?.w ?? 160,h:data.size?.h ?? 48}, visible:data.visible ?? true };
  if (!ANCHORS.includes(e.anchor) || typeof e.name !== 'string' || typeof e.visible !== 'boolean'
      || ![e.offset.x,e.offset.y,e.size.w,e.size.h].every(finite) || e.size.w <= 0 || e.size.h <= 0) throw new TypeError('Invalid UI layout.');
  if (e.kind !== 'panel') Object.assign(e,copyText(data));
  if (e.kind !== 'label') {
    Object.assign(e,{fill:data.fill ?? '#302c35',borderColor:data.borderColor ?? '',borderThickness:data.borderThickness ?? 0});
    if (!color(e.fill) || (e.borderColor !== '' && !color(e.borderColor)) || !finite(e.borderThickness) || e.borderThickness < 0) throw new TypeError('Invalid UI paint.');
  }
  return e;
}

/** Validate and detach the authored layer; absent historical data means empty. */
export function copyUI(data = []) {
  if (!Array.isArray(data)) throw new TypeError('UI must be a list.');
  const ids = new Set();
  return data.map(entry => { const e = copyUIElement(entry); if (ids.has(e.id)) throw new TypeError('Duplicate UI identity.'); ids.add(e.id); return e; });
}

/** Session-only button ownership never enters authored data or exact JSON. */
const uiPressOwners = new WeakMap();
/** Return one live token per root and button identity. */
function uiPressOwner(root,id) {
  if (!uiPressOwners.has(root)) uiPressOwners.set(root,new Map());
  const owners=uiPressOwners.get(root);
  if (!owners.has(id)) owners.set(id,{});
  return owners.get(id);
}
/** Removal, replacement and hiding retire every held press on this identity. */
function retireUIPress(root,id) { uiPressOwners.get(root)?.delete(id); }

/** Replace or append atomically, retiring only this button's previous press owner. */
export function putUI(root, data) {
  try {
    const e = copyUIElement(data), list = copyUI(root.ui), index = list.findIndex(item => item.id === e.id);
    if (index < 0) list.push(e); else list[index] = e;
    retireUIPress(root,e.id);
    root.ui = list; return e;
  } catch { return false; }
}
/** Remove one authored UI record, preserving layer order. */
export function removeUI(root,id) {
  if (!root.ui?.some(e=>e.id===id)) return false;
  retireUIPress(root,id);
  root.ui = root.ui.filter(e=>e.id!==id); return true;
}
const visibility = new WeakMap();
/** Runtime visibility never rewrites the authored visible field or codec. */
export function uiVisible(root,e) { return visibility.get(root)?.get(e.id) ?? e.visible; }
/** Set a disposable visibility override. Missing identities fail without queueing. */
export function showUI(root,id,visible) {
  if (typeof visible !== 'boolean' || !root.ui?.some(e=>e.id===id)) return false;
  if (!visibility.has(root)) visibility.set(root,new Map());
  if (!visible) retireUIPress(root,id);
  visibility.get(root).set(id,visible); return true;
}

/** Copy one text/UI rule leaf, shared with code, presets and import validation. */
export function copyTextAction(action) {
  if (!TEXT_ACTIONS.includes(action?.kind) || typeof action.id !== 'string' || !action.id
      || !['world','ui'].includes(action.layer ?? 'ui')) throw new TypeError('Invalid text action target.');
  const a = {kind:action.kind,id:action.id,layer:action.layer ?? 'ui'};
  if (a.kind === 'setText') {
    if (action.variable !== undefined) { if (typeof action.variable !== 'string' || !action.variable) throw new TypeError('Invalid text variable.'); a.variable=action.variable; }
    else { if (typeof action.value !== 'string') throw new TypeError('Invalid literal text.'); a.value=action.value; }
  }
  if (a.kind === 'setTextColor') { if (!color(action.color)) throw new TypeError('Invalid text color.'); a.color=action.color; }
  if (['showUI','hideUI'].includes(a.kind) && a.layer !== 'ui') throw new TypeError('Visibility targets UI.');
  return a;
}
/** Execute data writes during the rules pass. No layout or browser reads occur. */
export function executeTextAction(root, action) {
  let a; try { a=copyTextAction(action); } catch { return false; }
  if (a.kind === 'showUI' || a.kind === 'hideUI') return showUI(root,a.id,a.kind==='showUI');
  let recipient;
  if (a.layer==='ui') recipient=root.ui?.find(e=>e.id===a.id && e.kind!=='panel');
  else { const visit=n=>{if(n.id===a.id && n.shape?.kind==='text') recipient=n.shape; n.children.forEach(visit);}; visit(root); }
  if (!recipient) return false;
  if (a.kind==='setTextColor') {recipient.color=a.color;return true;}
  if (a.variable !== undefined && variableType(root,a.variable)!=='string') return false;
  recipient.template=a.variable === undefined ? a.value : getVariable(root,a.variable);
  return true;
}

/** Resolve a layout rectangle without ever storing measured or viewport data. */
export function uiRect(e,width,height) {
  const index=ANCHORS.indexOf(e.anchor), ax=(index%3)/2, ay=Math.floor(index/3)/2;
  return {x:ax*(width-e.size.w)+e.offset.x,y:ay*(height-e.size.h)+e.offset.y,w:e.size.w,h:e.size.h};
}
/** Manual deterministic algorithm given a supplied measurement function. Actual
 * browser measureText varies with installed fonts. This output stays render-only.
 */
export function wrapText(content,width,measure) {
  if (content==='') return [];
  const lines=[];
  for (const paragraph of content.split('\n')) {
    if (!(width>0)) {lines.push(paragraph);continue;}
    let line='';
    for (const word of paragraph.split(/(\s+)/)) {
      if (line && measure(line+word)>width) {lines.push(line.trimEnd());line='';}
      for (const char of word) {
        if (line && measure(line+char)>width) {lines.push(line);line='';}
        if (!line && /\s/.test(char)) continue;
        line+=char;
      }
    }
    lines.push(line);
  }
  return lines;
}
/** Paint text locally; screen lock cancels camera zoom only, not node scale. */
export function drawText(ctx,text,root,zoom=1) {
  const t=copyText(text);
  ctx.save();
  if (t.screenSizeLock && zoom>0) ctx.scale(1/zoom,1/zoom);
  ctx.font=t.fontWeight+' '+t.fontSize+'px '+FONT_STACKS[t.fontFamily];
  ctx.fillStyle=t.color;ctx.textAlign=t.align;ctx.textBaseline='top';
  const content=interpolateText(t.template,root);
  const lines=wrapText(content,t.wrapWidth,s=>ctx.measureText(s).width);
  lines.forEach((line,i)=>ctx.fillText(line,0,i*t.fontSize*1.2));
  ctx.restore();
}
/** Final render pass, outside every world and camera transform. */
export function drawUI(ctx,root,width,height) {
  for (const e of root.ui ?? []) {
    if (!uiVisible(root,e)) continue;
    const r=uiRect(e,width,height);ctx.save();ctx.translate(r.x,r.y);
    if (e.kind!=='label') {
      ctx.fillStyle=e.fill;ctx.fillRect(0,0,r.w,r.h);
      if(e.borderColor && e.borderThickness>0) {ctx.strokeStyle=e.borderColor;ctx.lineWidth=e.borderThickness;ctx.strokeRect(0,0,r.w,r.h);}
    }
    if(e.kind!=='panel') {ctx.translate(e.align==='center'?r.w/2:e.align==='right'?r.w:0,0);drawText(ctx,e,root);}
    ctx.restore();
  }
}
/** Hit test in reverse paint order. Only visible button rectangles are clickable. */
export function hitUIButton(root,x,y,width,height) {
  for(const e of [...(root.ui??[])].reverse()) {
    if(e.kind!=='button' || !uiVisible(root,e)) continue;
    const r=uiRect(e,width,height);if(x>=r.x && x<=r.x+r.w && y>=r.y && y<=r.y+r.h) return e.id;
  }
  return null;
}
/** One live input binding owns each canvas across runtime mount replacement. */
const uiInputBindings = new WeakMap();

/** Real pointer clicks join the same input snapshot and consumption path as keys.
 * Gate before hit testing: stopped/paused players never enqueue events.
 */
export function bindUIInput(canvas,root,active,publish) {
  // A new mount retires old contacts before installing its own listeners.
  uiInputBindings.get(canvas)?.();
  const starts=new Map();
  const hit=event=>{
    const r=canvas.getBoundingClientRect();if(!r.width || !r.height)return null;
    return hitUIButton(root,(event.clientX-r.left)*canvas.width/r.width,(event.clientY-r.top)*canvas.height/r.height,canvas.width,canvas.height);
  };
  // Pointer Events unify mouse, pen and touch. Do not also listen to click,
  // because the browser's compatibility click would fire the same rule twice.
  const down=event=>{
    if (!active()) return;
    const id=hit(event);
    starts.set(event.pointerId,id ? {id,owner:uiPressOwner(root,id)} : null);
  };
  const up=event=>{
    const press=starts.get(event.pointerId);starts.delete(event.pointerId);
    // The same ID after removal is a new owner, never completion of an old hit.
    if(active() && press && press.owner===uiPressOwner(root,press.id) && press.id===hit(event))
      publish(state=>({...state,uiClicks:[...(state.uiClicks??[]),press.id]}));
  };
  const cancel=event=>starts.delete(event.pointerId);
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointerup',up);
  canvas.addEventListener('pointercancel',cancel);canvas.addEventListener('lostpointercapture',cancel);
  const dispose=()=>{
    starts.clear();canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',cancel);canvas.removeEventListener('lostpointercapture',cancel);
    // Late cleanup from an old mount cannot retire the new canvas owner.
    if(uiInputBindings.get(canvas)===dispose)uiInputBindings.delete(canvas);
  };
  uiInputBindings.set(canvas,dispose);
  return dispose;
}

/** Read-only editor pick bounds share the browser font and wrapping algorithm.
 * The center offset describes top-baseline text in local coordinates. Empty
 * text keeps a small editor handle; this box never enters physics or storage.
 */
export function textPickBounds(ctx,text,root,zoom=1) {
  const t=copyText(text);ctx.save();
  ctx.font=t.fontWeight+' '+t.fontSize+'px '+FONT_STACKS[t.fontFamily];
  const lines=wrapText(interpolateText(t.template,root),t.wrapWidth,s=>ctx.measureText(s).width);
  const factor=t.screenSizeLock?1/zoom:1;
  const w=Math.max(12,...lines.map(s=>ctx.measureText(s).width))*factor;
  const h=Math.max(1,lines.length)*t.fontSize*1.2*factor;
  ctx.restore();return {w,h,cx:t.align==='left'?w/2:t.align==='right'?-w/2:0,cy:h/2};
}
