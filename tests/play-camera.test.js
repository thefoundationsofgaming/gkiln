/**
 * Camera contract proof with real project codecs, state API, renderer and clock.
 * No browser, random sampling, sleeping, or approximate frame-time assertions.
 * Numeric comparisons allow only floating-point rounding of closed-form answers.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { advanceCamera, cameraView, clampPlayZoom, readPlaySettings,
  setCameraSmoothing, setDefaultPlayZoom, playCameraSession, setPlayZoom } from '../src/play-camera.js';
import { setCameraTarget, clearCameraTarget, playCameraView } from '../src/transform.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { createLoop } from '../src/loop.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene, validateProject } from '../editor/js/project.js';
import { bindPlayZoom, mountPlaySettings, mountCameraInspector } from '../editor/js/play-camera-controls.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10,
  actual + ' differs from ' + expected);
function fixture() {
  const root = new Node('World'), target = new Node('Target');
  target.id = 'target';
  target.transform.position.x = 100;
  target.transform.position.z = 40;
  root.addChild(target);
  setCameraTarget(root, target.id);
  let view;
  const context = new Proxy({}, { get: (_, key) => key === 'setTransform'
    ? (zoom, b, c, d, x, y) => { view = { zoom, x, y }; } : () => {} });
  const renderer = createRenderer2D({ width: 960, height: 600, getContext: () => context });
  return { root, target, renderer, view: () => view };
}

test('catch-up positions equal closed form at known play seconds', () => {
  for (const seconds of [0, 0.25, 1, 2, 5]) {
    const actual = advanceCamera({ x: 0, y: 0 }, { x: 100, y: -40 }, seconds, 2);
    near(actual.x, 100 * (1 - Math.exp(-seconds / 2)));
    near(actual.y, -40 * (1 - Math.exp(-seconds / 2)));
  }
});

test('zero catch-up reproduces exact hard lock including nested target transforms', () => {
  const { root, target, renderer, view } = fixture();
  root.transform.rotation.y = 0.3;
  target.transform.scale.x = 2;
  for (const dt of [0, 0.001, 1]) {
    renderer.updatePlay(root, dt);
    renderer.drawPlay(root);
    assert.deepEqual(view(), playCameraView(root, 960, 600));
  }
});

test('different frame schedules reach the same stationary target landing', () => {
  const land = schedule => schedule.reduce((p, dt) => advanceCamera(p, { x: 100, y: -40 }, dt, 2), { x: 0, y: 0 });
  const a = land([0.1, 0.2, 0.7, 1]), b = land(Array(80).fill(0.025));
  near(a.x, b.x);
  near(a.y, b.y);
  near(a.x, 100 * (1 - Math.exp(-1)));
});

test('real loop pauses mid-catch-up and resumes using play seconds only', () => {
  const { root, renderer, view } = fixture();
  setCameraSmoothing(root, 2);
  let tick;
  const loop = createLoop({ requestFrame(fn) { tick = fn; }, cancelFrame() {},
    update: dt => renderer.updatePlay(root, dt), draw: () => renderer.drawPlay(root) });
  loop.start(); tick(0); tick(500);
  near(view().x, 480 - (480 + (100 - 480) * (1 - Math.exp(-0.25))));
  const held = { ...view() };
  loop.pause(); tick(5000); tick(10000);
  assert.deepEqual(view(), held);
  loop.resume(); tick(12000);
  assert.deepEqual(view(), held);
  tick(12500);
  near(view().x, 480 - (480 + (100 - 480) * (1 - Math.exp(-0.5))));
  loop.stop();
});

test('zoom clamps exactly at both bounds and rejects nonfinite input', () => {
  assert.equal(clampPlayZoom(-10), 0.25);
  assert.equal(clampPlayZoom(100), 4);
  assert.equal(clampPlayZoom(1), 1);
  for (const n of [NaN, Infinity, -Infinity]) assert.throws(() => clampPlayZoom(n));
});

test('missing fields preserve hard lock and unit starting zoom', () => {
  for (const root of [{}, { playSettings: {} }]) {
    assert.deepEqual(readPlaySettings(root), { cameraSmoothing: 0, defaultPlayZoom: 1 });
    assert.equal(playCameraSession(root).zoom, 1);
  }
});

test('old project migration adds defaults without mutating sounds or input', () => {
  const old = serializeScene(new Node('World'));
  old.schemaVersion = 6;
  delete old.playSettings;
  const before = JSON.stringify(old);
  const next = validateProject(old);
  assert.equal(next.schemaVersion, 18);
  assert.deepEqual(next.playSettings, { cameraSmoothing: 0, defaultPlayZoom: 1 });
  assert.equal(JSON.stringify(old), before);
  assert.deepEqual(next.sounds, old.sounds);
  assert.deepEqual(serializeScene(deserializeScene(old, name => new Node(name))).playSettings, next.playSettings);
});

test('settings survive export import while player zoom remains disposable', () => {
  const root = new Node('World');
  setCameraSmoothing(root, 1.5); setDefaultPlayZoom(root, 2);
  const preview = deserializeScene(serializeScene(root), name => new Node(name));
  assert.equal(playCameraSession(preview).zoom, 2);
  setPlayZoom(preview, 3);
  assert.equal(serializeScene(preview).playSettings.defaultPlayZoom, 2);
  const restarted = deserializeScene(serializeScene(root), name => new Node(name));
  assert.equal(playCameraSession(restarted).zoom, 2);
  assert.deepEqual(readPlaySettings(restarted), readPlaySettings(root));
});

test('clearing target immediately restores fixed view with no lingering smoothing', () => {
  const { root, renderer, view } = fixture();
  setCameraSmoothing(root, 2);
  renderer.updatePlay(root, 1); renderer.drawPlay(root);
  clearCameraTarget(root);
  renderer.drawPlay(root);
  assert.deepEqual(view(), { zoom: 1, x: 0, y: 0 });
  setPlayZoom(root, 2); renderer.updatePlay(root, 1); renderer.drawPlay(root);
  assert.deepEqual(view(), { zoom: 2, x: -480, y: -300 });
});

test('zoom pivots on followed node or fixed screen center', () => {
  const p = { x: 30, y: -12 }, t = { x: 100, y: -40 };
  const a = cameraView(p, t, 960, 600, 1), b = cameraView(p, t, 960, 600, 3);
  near(t.x + a.x, t.x * b.zoom + b.x);
  near(t.y + a.y, t.y * b.zoom + b.y);
  assert.deepEqual(cameraView(p, null, 960, 600, 2), { zoom: 2, x: -480, y: -300 });
});

test('render-only camera work never mutates serializable world or editor view', () => {
  const { root, renderer } = fixture();
  setCameraSmoothing(root, 2);
  const before = JSON.stringify(serializeScene(root));
  const editorView = { zoom: 0.7, x: 12, y: 34 };
  renderer.draw(root, editorView);
  renderer.updatePlay(root, 1); setPlayZoom(root, 4); renderer.drawPlay(root);
  assert.equal(JSON.stringify(serializeScene(root)), before);
  assert.deepEqual(editorView, { zoom: 0.7, x: 12, y: 34 });
});

/** Minimal browser adapter double: events execute the real visual handlers. */
class Element extends EventTarget {
  constructor() { super(); this.children = []; this.value = ''; }
  append(...items) { this.children.push(...items); }
  querySelector() { return null; }
  checkValidity() { return this.value !== '' && Number(this.value) >= Number(this.min)
    && (!this.max || Number(this.value) <= Number(this.max)); }
}
function browser(run) {
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = { createElement: () => new Element() };
  globalThis.window = new EventTarget();
  try { run(); } finally {
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
  }
}
function send(target, type, data) {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, data); target.dispatchEvent(event);
}

test('visual fields and code API produce identical serialized play settings', () => browser(() => {
  const visual = createEditorState(), code = createEditorState();
  const panel = mountPlaySettings(new Element(), visual);
  const inputs = panel.children.filter(child => child.children?.length).map(label => label.children[0]);
  inputs[0].value = '1.5'; send(inputs[0], 'change', {});
  inputs[1].value = '2'; send(inputs[1], 'change', {});
  code.setCameraSmoothing(1.5); code.setDefaultPlayZoom(2);
  assert.deepEqual(serializeScene(visual.root).playSettings, serializeScene(code.root).playSettings);
  assert.deepEqual(readPlaySettings(visual.root), { cameraSmoothing: 1.5, defaultPlayZoom: 2 });
  inputs[0].value = '-2'; send(inputs[0], 'change', {});
  assert.equal(readPlaySettings(visual.root).cameraSmoothing, 1.5);
}));

test('real wheel and key adapters clamp, respect pause, and clean up on Stop', () => browser(() => {
  const root = new Node('World'), canvas = new Element();
  let paused = false;
  const off = bindPlayZoom(canvas, root, () => paused);
  for (let i = 0; i < 20; i++) send(canvas, 'wheel', { deltaY: -1 });
  assert.equal(playCameraSession(root).zoom, 4);
  for (let i = 0; i < 30; i++) send(window, 'keydown', { key: '-' });
  assert.equal(playCameraSession(root).zoom, 0.25);
  send(window, 'keydown', { key: '+' });
  assert.equal(playCameraSession(root).zoom, 0.3125);
  paused = true; send(canvas, 'wheel', { deltaY: -1 });
  assert.equal(playCameraSession(root).zoom, 0.3125);
  paused = false; off(); send(window, 'keydown', { key: '+' });
  assert.equal(playCameraSession(root).zoom, 0.3125);
  assert.equal(readPlaySettings(root).defaultPlayZoom, 1);
}));

test('invalid catch-up cannot silently enter project data', () => {
  const root = new Node('World');
  for (const n of [-1, NaN, Infinity]) assert.throws(() => setCameraSmoothing(root, n));
  const bad = serializeScene(root); bad.playSettings.cameraSmoothing = -1;
  assert.throws(() => validateProject(bad));
});

/**
 * First-class project camera contracts. These execute in ordinary node --test CI,
 * using real codecs, rule dispatch, renderer and authoring adapters. The legacy
 * helper tests above intentionally retain their old compatibility assertions.
 */
import { readCameraConfig, setCameraConfig, runtimeCamera, updateCamera,
  runtimeCameraView, executeCameraAction, copyCameraAction, CAMERA_ACTIONS } from '../src/play-camera.js';
import { toZUpCameraConfig, toZUpCameraAction } from '../src/z-up-authored.js';
import { toZUpVector } from '../src/z-up-basis.js';
import { runRules } from '../src/systems/rules.js';
import { composeWorldTransform } from '../src/transform.js';

function cameraFixture(patch={}) {
  const root=new Node('World'),target=new Node('Wanderer');target.id='wanderer';
  target.transform.position.x=100;target.transform.position.z=40;root.addChild(target);
  // Old authored fixture admission is explicit and disposable, never runtime dispatch.
  setCameraConfig(root,toZUpCameraConfig({camera:{enabled:true,followTarget:target.id,...patch}}));
  runtimeCamera(root,0,0);
  return {root,target};
}

test('camera hard lock and offset use composed independent X and Z scales',()=> {
  const {root,target}=cameraFixture({offsetX:7,offsetY:-9});
  root.transform.scale.x=2;root.transform.scale.z=3;root.transform.rotation.y=0.4;
  const m=composeWorldTransform(composeWorldTransform([1,0,0,1,0,0],root.transform),target.transform);
  const s=updateCamera(root,1/60);
  near(s.position.x,m[4]+7);near(-s.position.z,m[5]-9);
});

test('camera exponential catch-up is per-axis and zero locks exactly',()=> {
  const {root}=cameraFixture({smoothingX:0,smoothingY:2,offsetX:3,offsetY:4});
  const s=updateCamera(root,1/60);
  assert.equal(s.position.x,103);near(-s.position.z,-36*(1-Math.exp(-1/120)));
  for(let i=1;i<60;i++) updateCamera(root,1/60);
  near(-s.position.z,-36*(1-Math.exp(-0.5)));
});

for(const [name,x,y,expected] of [
  ['left',-500,0,{x:-10,y:0}],['right',500,0,{x:20,y:0}],
  ['top',0,-500,{x:0,y:-30}],['bottom',0,500,{x:0,y:40}],
]) test('camera center clamps '+name+' after follow smoothing',()=> {
  const {root,target}=cameraFixture({bounds:{minX:-10,maxX:20,minY:-30,maxY:40}});
  target.transform.position.x=x;target.transform.position.z=y===0?0:-y;
  assert.deepEqual(updateCamera(root,1/60).position,toZUpVector(expected));
});

test('camera zoom pivots on the actual smoothed center, not the target',()=> {
  const {root}=cameraFixture({smoothingX:2,smoothingY:1});
  const s=updateCamera(root,0.5);
  executeCameraAction(root,toZUpCameraAction({kind:'cameraZoomTo',zoom:3}));
  const v=runtimeCameraView(root,960,600);
  near(s.position.x*v.zoom+v.x,480);near(-s.position.z*v.zoom+v.y,300);
  assert.notEqual(s.position.x,100);
});

for(const [easing,half] of [['linear',0.5],['easeIn',0.25],['easeOut',0.75],['easeInOut',0.5]]) {
  test('camera zoom-to absolute duration with '+easing,()=> {
    const {root}=cameraFixture();
    executeCameraAction(root,toZUpCameraAction({kind:'cameraZoomTo',zoom:3,duration:1,easing}));
    near(updateCamera(root,0.5).zoom,1+2*half);
    near(updateCamera(root,0.5).zoom,3);assert.equal(runtimeCamera(root).zoomMove,null);
  });
}

test('camera move-to releases follow, eases and clamps without moving nodes',()=> {
  const {root,target}=cameraFixture({bounds:{maxX:80}});
  const before={...target.transform.position};
  executeCameraAction(root,toZUpCameraAction({kind:'cameraMoveTo',x:100,y:200,duration:1,easing:'easeIn'}));
  assert.deepEqual(updateCamera(root,0.5).position,{x:25,y:0,z:-50});
  assert.deepEqual(updateCamera(root,0.5).position,{x:80,y:0,z:-200});
  assert.equal(runtimeCamera(root).followTarget,null);assert.equal(runtimeCamera(root).move,null);
  assert.deepEqual(target.transform.position,before);
});

test('camera stop following holds center and offset commands share follow semantics',()=> {
  const {root,target}=cameraFixture();updateCamera(root,1/60);
  executeCameraAction(root,toZUpCameraAction({kind:'cameraSetOffset',x:10,y:20}));
  assert.deepEqual(updateCamera(root,1/60).position,{x:110,y:0,z:20});
  executeCameraAction(root,toZUpCameraAction({kind:'cameraStopFollowing'}));target.transform.position.x=900;
  assert.deepEqual(updateCamera(root,1).position,{x:110,y:0,z:20});
  assert.equal(executeCameraAction(root,toZUpCameraAction({kind:'cameraFollow',nodeId:target.id})),true);
  assert.equal(updateCamera(root,1/60).position.x,910);
});

test('missing camera targets hold safely and never bind a different id',()=> {
  const {root,target}=cameraFixture();updateCamera(root,1/60);
  root.children=[];
  const held={...runtimeCamera(root).position};
  assert.deepEqual(updateCamera(root,1).position,held);
  assert.equal(executeCameraAction(root,toZUpCameraAction({kind:'cameraFollow',nodeId:'missing'})),false);
  assert.equal(runtimeCamera(root).followTarget,target.id);
});

test('seeded shake decays and reproduces two complete runs exactly',()=> {
  const run=()=> {
    const {root}=cameraFixture({shake:{strength:12,duration:1,seed:42}});
    executeCameraAction(root,toZUpCameraAction({kind:'cameraShake'}));
    const samples=[];
    for(let i=1;i<=60;i++) {
      const s=updateCamera(root,1/60);samples.push({...s.shakeOffset});
      for(const axis of ['x','z']) assert.ok(Math.abs(s.shakeOffset[axis])<=12*Math.max(0,1-i/60)+1e-10);
    }
    updateCamera(root,1/60);
    assert.deepEqual(runtimeCamera(root).shakeOffset,{x:0,y:0,z:-0});assert.equal(runtimeCamera(root).shake,null);
    return samples;
  };
  const a=run();assert.deepEqual(a,run());assert.ok(a.some(p=>p.x!==0 || p.z!==0));
});

const cameraLeaves=[{kind:'cameraFollow',nodeId:'wanderer'},{kind:'cameraStopFollowing'},
  {kind:'cameraZoomTo',zoom:2,duration:1,easing:'easeOut'},
  {kind:'cameraMoveTo',x:20,y:30,duration:1,easing:'linear'},
  {kind:'cameraShake',strength:9,duration:0.4},{kind:'cameraSetOffset',x:5,y:-7}].map(toZUpCameraAction);
for(const leaf of cameraLeaves) test('camera rule and direct code parity: '+leaf.kind,()=> {
  const a=cameraFixture(),b=cameraFixture();
  a.target.rules=[{id:'camera-rule',when:{kind:'worldStart'},then:leaf}];
  runRules(a.root,[],true,undefined,0);
  executeCameraAction(b.root,leaf);
  updateCamera(a.root,1/60);updateCamera(b.root,1/60);
  assert.deepEqual(runtimeCamera(a.root),runtimeCamera(b.root));
});

test('failed camera follow spends its scheduled event rather than retrying later',()=> {
  const {root,target}=cameraFixture({followTarget:null});
  target.rules=[{id:'once',when:{kind:'after',seconds:1},then:{kind:'cameraFollow',nodeId:'late'}}];
  runRules(root,[],true,undefined,1);
  const late=new Node('Late');late.id='late';root.addChild(late);
  runRules(root,[],false,undefined,1);
  assert.equal(runtimeCamera(root).followTarget,null);
});

test('failed conditions spend camera events and key taps never become queued commands',()=> {
  const {root,target}=cameraFixture({followTarget:null});
  target.rules=[{id:'once',when:{kind:'after',seconds:1},
    conditions:[{kind:'exactly',variable:'gate',value:1}],then:{kind:'cameraZoomTo',zoom:2}}];
  runRules(root,[],true,undefined,1);runRules(root,[],false,undefined,1);
  assert.equal(runtimeCamera(root).zoom,1);
  target.rules=[{id:'key',when:{kind:'key',code:'KeyC',label:'c',mode:'tapped'},
    then:{kind:'cameraFollow',nodeId:'late'}}];
  runRules(root,[],false,{held:new Set(),taps:['KeyC']},1/60);
  const late=new Node('Late');late.id='late';root.addChild(late);
  runRules(root,[],false,{held:new Set(),taps:[]},1/60);
  assert.equal(runtimeCamera(root).followTarget,null);
});

test('all camera action leaves survive editor authoring and project roundtrip',()=> {
  const state=createEditorState(),node=new Node('Wanderer');node.id='wanderer';state.root.addChild(node);
  for(const [i,then] of cameraLeaves.entries()) assert.equal(state.addRule(node,
    {id:'c'+i,when:{kind:'worldStart'},then}),true);
  const restored=deserializeScene(serializeScene(state.root),name=>new Node(name));
  assert.deepEqual(restored.children[0].rules.map(r=>r.then),cameraLeaves.map(copyCameraAction));
  assert.deepEqual(CAMERA_ACTIONS,[...new Set(cameraLeaves.map(a=>a.kind))]);
});

test('camera config roundtrip and schema twelve migration are detached and honest',()=> {
  const {root}=cameraFixture({smoothingX:1,smoothingY:2,offsetX:3,offsetY:4,zoom:2,
    bounds:{minX:-100,maxY:200},shake:{strength:5,duration:0.7,seed:99}});
  const saved=serializeScene(root);assert.equal(saved.schemaVersion, 18);
  const restored=deserializeScene(saved,name=>new Node(name));
  assert.deepEqual(readCameraConfig(restored),readCameraConfig(root));
  const old={...saved,schemaVersion:12,playSettings:{cameraSmoothing:1.5,defaultPlayZoom:2},cameraTargetId:'wanderer'};
  delete old.camera;const before=JSON.stringify(old),up=validateProject(old);
  assert.equal(up.schemaVersion, 18);assert.equal(up.camera.followTarget,'wanderer');
  assert.equal(up.camera.smoothingX,1.5);assert.equal(up.camera.smoothingY,0);assert.equal(up.camera.smoothingZ,1.5);assert.equal(up.camera.zoom,2);
  assert.equal(JSON.stringify(old),before);
  assert.deepEqual(serializeScene(deserializeScene(up,name=>new Node(name))).camera,up.camera);
  assert.throws(()=>validateProject({...saved,schemaVersion:99}));
});

test('camera live position, tweens, shake time and zoom are never serialized',()=> {
  const {root}=cameraFixture();const before=JSON.stringify(serializeScene(root));
  executeCameraAction(root,toZUpCameraAction({kind:'cameraMoveTo',x:700,y:500,duration:2}));
  executeCameraAction(root,toZUpCameraAction({kind:'cameraZoomTo',zoom:3,duration:2}));
  executeCameraAction(root,toZUpCameraAction({kind:'cameraShake',duration:2,strength:20}));
  updateCamera(root,1);assert.equal(JSON.stringify(serializeScene(root)),before);
  const reopened=deserializeScene(before,name=>new Node(name));
  assert.equal(runtimeCamera(reopened).zoom,1);assert.equal(runtimeCamera(reopened).move,null);
  assert.equal(runtimeCamera(reopened).shake,null);
});

test('Stop discards the camera copy and returns the authored view exactly',()=> {
  const {root}=cameraFixture();const saved=JSON.stringify(serializeScene(root));
  const preview=deserializeScene(saved,name=>new Node(name));
  const authoredView={zoom:0.73,x:42,y:-19};const original={...authoredView};
  const calls=[];const ctx=new Proxy({}, {get:(_,key)=>key==='setTransform' ? (...args)=>calls.push(args) : ()=>{}});
  const renderer=createRenderer2D({width:960,height:600,getContext:()=>ctx});
  renderer.draw(root,authoredView);
  executeCameraAction(preview,toZUpCameraAction({kind:'cameraZoomTo',zoom:4}));
  executeCameraAction(preview,toZUpCameraAction({kind:'cameraMoveTo',x:999,y:333}));renderer.updatePlay(preview,1/60);renderer.drawPlay(preview);
  renderer.draw(root,authoredView);
  assert.deepEqual(calls.at(-1),calls[0]);assert.deepEqual(authoredView,original);
  assert.equal(JSON.stringify(serializeScene(root)),saved);
});

test('fixed clock uses identical camera passes for different render schedules',()=> {
  function run(schedule) {
    const {root,target}=cameraFixture({smoothingX:0.3,smoothingY:0.6});let tick,steps=0;
    const loop=createLoop({fixedStep:1/60,requestFrame:fn=>{tick=fn;},cancelFrame(){},
      update:dt=>{if(dt)steps++;target.transform.position.x+=60*dt;updateCamera(root,dt);},draw(){}});
    loop.start();tick(0);for(const now of schedule)tick(now);loop.stop();return {s:runtimeCamera(root),steps};
  }
  const a=run([100,300,600,1000]),b=run(Array.from({length:60},(_,i)=>(i+1)*1000/60));
  assert.equal(a.steps,60);assert.equal(b.steps,60);assert.deepEqual(a.s,b.s);
});

/** Minimal DOM owns the real camera inspector callbacks, not a parallel model. */
class CameraElement extends EventTarget {
  constructor(doc,tag='div') {super();this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.children=[];this.value='';this.attributes={};}
  append(...children) {for(const child of children) {this.children.push(child);if(typeof child==='object')child.parentElement=this;}}
  replaceChildren(...children) {this.children=[];this.append(...children);}
  setAttribute(key,value) {this.attributes[key]=value;}
  getAttribute(key) {return this.attributes[key] ?? null;}
  querySelector(selector) {const all=this.children.filter(c=>typeof c==='object');return all.find(c=>selector==='input' ? c.tagName==='INPUT' : c.id===selector.slice(1)) ?? all.map(c=>c.querySelector(selector)).find(Boolean) ?? null;}
  remove() {} focus() {} scrollIntoView() {} click() {this.dispatchEvent(new Event('click'));}
}
test('every camera inspector field and code setter produce identical authored data',()=> {
  const doc={createElement:tag=>new CameraElement(doc,tag),querySelector:()=>null};
  const visual=createEditorState(),code=createEditorState();
  for(const s of [visual,code]) {const n=new Node('Wanderer');n.id='wanderer';s.root.addChild(n);}
  const host=new CameraElement(doc);mountCameraInspector(host,visual);
  const fields=[['enabled',true],['followTarget','wanderer'],['smoothingX',0.3],['smoothingY',0.7],['smoothingZ',0.9],
    ['offsetX',12],['offsetY',-17],['offsetZ',23],['pitch',0.4],['zoom',2],['minX',-30],['maxX',300],['minY',-40],['maxY',400],['minZ',-70],['maxZ',800],
    ['shake-strength',9],['shake-duration',0.6],['shake-seed',42]];
  for(const [key,value] of fields) {
    const input=host.querySelector('#camera-'+key);assert.ok(input,key);
    if(key==='enabled')input.checked=value;else input.value=String(value);
    input.dispatchEvent(new Event('change'));
    const current=readCameraConfig(code.root);
    code.setCameraConfig(key.startsWith('shake-') ? {shake:{...current.shake,[key.slice(6)]:value}}
      : ['minX','maxX','minY','maxY','minZ','maxZ'].includes(key) ? {bounds:{...current.bounds,[key]:value}} : {[key]:value});
    assert.deepEqual(readCameraConfig(visual.root),readCameraConfig(code.root),key);
  }
  const before=JSON.stringify(visual.root.camera);
  const bad=host.querySelector('#camera-minX');bad.value='900';bad.dispatchEvent(new Event('change'));
  assert.equal(JSON.stringify(visual.root.camera),before);
});

test('invalid camera config and actions reject atomically',()=> {
  const {root}=cameraFixture(),before=JSON.stringify(root.camera);
  for(const patch of [{smoothingX:-1},{smoothingY:NaN},{zoom:0},{offsetY:Infinity},
    {bounds:{minX:3,maxX:2}},{shake:{strength:-1}},{shake:{seed:0.5}},{enabled:'yes'}]) {
    assert.throws(()=>setCameraConfig(root,patch));assert.equal(JSON.stringify(root.camera),before);
  }
  for(const action of [{kind:'cameraFollow'},{kind:'cameraZoomTo',zoom:10},
    {kind:'cameraMoveTo',duration:-1},{kind:'cameraShake',strength:-2},
    {kind:'cameraZoomTo',easing:'unknown'},{kind:'cameraSetOffset',x:NaN}]) assert.throws(()=>copyCameraAction(action));
});


test('disabled authored camera outranks stale legacy target and zoom aliases',()=> {
  const {root}=cameraFixture();root.cameraTargetId='wanderer';root.playSettings={cameraSmoothing:2,defaultPlayZoom:3};
  setCameraConfig(root,readCameraConfig({}));
  const restored=deserializeScene(serializeScene(root),name=>new Node(name));
  assert.equal(readCameraConfig(restored).enabled,false);
  assert.deepEqual(runtimeCameraView(restored,960,600),{zoom:1,x:0,y:0});
});

test('fixed clock initialization and resume do not replay zero-time rules',()=> {
  let tick;const steps=[];
  const loop=createLoop({fixedStep:1/60,requestFrame:fn=>{tick=fn;},cancelFrame(){},update:dt=>steps.push(dt),draw(){}});
  loop.start();tick(0);tick(0);tick(10);assert.deepEqual(steps,[0]);
  loop.pause();tick(5000);loop.resume();tick(6000);assert.deepEqual(steps,[0]);
  tick(6010);assert.deepEqual(steps,[0,1/60]);loop.stop();
});

/** Independent native camera proof. Expected screen arithmetic is deliberately
 * written from the frozen planar equations, not from production projection.
 * No fixture bytes, tolerance or zero normalization participate in this trace.
 */
test('native XYZ camera preserves every zero-pitch follow and shake sample exactly',()=> {
  const root=new Node('World'),target=new Node('Target');target.id='native-target';root.addChild(target);
  setCameraConfig(root,{enabled:true,followTarget:target.id,smoothingX:0.3,smoothingY:0,smoothingZ:0.6,
    offsetX:3,offsetY:7,offsetZ:-4,zoom:2,shake:{strength:8,duration:3,seed:42}});
  runtimeCamera(root,0,0);executeCameraAction(root,{kind:'cameraShake'});
  const before={x:0,y:0};let seed=42,time=0;
  for(let i=0;i<121;i++) {
    const old={x:100+i/7,y:-40+i/9};target.transform.position={x:old.x,y:50+i,z:-old.y};
    const dt=1/60;
    before.x+=(old.x+3-before.x)*-Math.expm1(-dt/0.3);
    before.y+=(old.y+4-before.y)*-Math.expm1(-dt/0.6);
    const s=updateCamera(root,dt);time=Math.min(3,time+dt);
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const shakeX=(seed/4294967296*2-1)*(8*(1-time/3));
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const shakeY=(seed/4294967296*2-1)*(8*(1-time/3));
    assert.equal(s.position.x,before.x);assert.equal(-s.position.z,before.y);
    assert.equal(s.position.y,57+i);assert.equal(s.seed,seed);
    assert.equal(s.shakeOffset.x,shakeX);assert.equal(-s.shakeOffset.z,shakeY);
    assert.deepEqual(runtimeCameraView(root,960,600),{zoom:2,x:480-(before.x+shakeX)*2,y:300-(before.y+shakeY)*2});
  }
});

test('native camera independent depth height bounds pitch and XYZ actions share code parity',()=> {
  const make=()=>{const root=new Node('World'),target=new Node('Target');target.id='native';root.addChild(target);
    target.transform.position={x:30,y:40,z:50};
    setCameraConfig(root,{enabled:true,followTarget:'native',offsetX:1,offsetY:2,offsetZ:3,pitch:0.4,
      bounds:{minX:0,maxX:20,minY:0,maxY:25,minZ:0,maxZ:35}});return {root,target};};
  const a=make(),b=make();
  const first=updateCamera(a.root,1/60);assert.deepEqual(first.position,{x:20,y:25,z:35});
  const snapshot={...first.position},view=runtimeCameraView(a.root,960,600);
  assert.deepEqual(view,{zoom:1,x:460,y:300-(Math.sin(0.4)*25-Math.cos(0.4)*35),pitch:0.4});
  runtimeCameraView(a.root,400,300);assert.deepEqual(first.position,snapshot);
  for(const then of [{kind:'cameraSetOffset',x:-2,y:8,z:11},{kind:'cameraMoveTo',x:9,y:12,z:15,duration:0.5,easing:'linear'}]) {
    a.target.rules=[{id:'native-camera',when:{kind:'worldStart'},then}];
    // Each comparison starts from the same native center, including signed zero.
    Object.assign(runtimeCamera(b.root),structuredClone(runtimeCamera(a.root)));
    runRules(a.root,[],true,undefined,0);executeCameraAction(b.root,then);
    updateCamera(a.root,0.25);updateCamera(b.root,0.25);
    assert.deepEqual(runtimeCamera(a.root),runtimeCamera(b.root));
  }
  assert.deepEqual(a.target.transform.position,{x:30,y:40,z:50});
});

test('native camera rejects degenerate pitch and retains signed authored offsets through exact persistence',()=> {
  const root=new Node('World');setCameraConfig(root,{offsetZ:0});
  assert.equal(setCameraConfig(root,{offsetZ:-0}),true);assert.ok(Object.is(readCameraConfig(root).offsetZ,-0));
  const saved=serializeScene(root),restored=deserializeScene(saved,name=>new Node(name));
  assert.ok(Object.is(readCameraConfig(restored).offsetZ,-0));
  for(const pitch of [NaN,Infinity,-Infinity,Math.PI/2,-Math.PI/2,Math.PI]) assert.throws(()=>setCameraConfig(root,{pitch}));
  for(const patch of [{smoothingZ:-1},{offsetZ:Infinity},{bounds:{minZ:2,maxZ:1}}]) assert.throws(()=>setCameraConfig(root,patch));
});

/** Shared shortcut parity includes native height, not just stored shortcut text. */
test('actual camera shortcut controls and direct setters update XYZ and authored zoom identically',()=>browser(()=>{
  const visual=createEditorState(),code=createEditorState();
  for(const state of [visual,code])state.setCameraConfig({smoothingX:0.1,smoothingY:0.2,smoothingZ:0.3,zoom:1.25});
  const panel=mountPlaySettings(new Element(),visual);
  const inputs=panel.children.filter(child=>child.children?.length).map(label=>label.children[0]);
  inputs[0].value='1.5';send(inputs[0],'change',{});
  inputs[1].value='2';send(inputs[1],'change',{});
  setCameraSmoothing(code.root,1.5);setDefaultPlayZoom(code.root,2);
  assert.deepEqual(readCameraConfig(visual.root),readCameraConfig(code.root));
  const c=readCameraConfig(code.root);assert.deepEqual([c.smoothingX,c.smoothingY,c.smoothingZ,c.zoom],[1.5,1.5,1.5,2]);
  code.setCameraConfig({smoothingZ:9});assert.equal(setCameraSmoothing(code.root,1.5),true);
  assert.equal(readCameraConfig(code.root).smoothingZ,1.5);assert.equal(setCameraSmoothing(code.root,1.5),false);
  const before=serializeScene(code.root);assert.throws(()=>setCameraSmoothing(code.root,-1));
  assert.deepEqual(serializeScene(code.root),before);
}));

for(const authored of [false,true]) test('renderer input and camera actions share one native session '+authored,()=>{
 const root=new Node('World'),target=new Node('Target');target.id='native-target';root.addChild(target);
 Object.assign(target.transform.position,{x:100,y:31,z:40});
 if(authored)setCameraConfig(root,{enabled:false});
 const before=serializeScene(root),session=playCameraSession(root);assert.equal(session,runtimeCamera(root));
 setPlayZoom(root,2);assert.equal(runtimeCamera(root).zoom,2);
 assert.deepEqual(runtimeCameraView(root,960,600),{zoom:2,x:-480,y:-300});
 assert.equal(executeCameraAction(root,{kind:'cameraFollow',nodeId:target.id}),true);
 executeCameraAction(root,{kind:'cameraSetOffset',x:7,y:11,z:-9});
 let actual;const ctx=new Proxy({setTransform(zoom,b,c,d,x,y){actual={zoom,x,y};}},{get:(o,k)=>o[k]??(()=>{})});
 const renderer=createRenderer2D({width:960,height:600,getContext:()=>ctx});
 renderer.updatePlay(root,1/60);renderer.drawPlay(root);
 assert.deepEqual(session.position,{x:107,y:42,z:31});
 assert.deepEqual(actual,runtimeCameraView(root,960,600));
 assert.deepEqual(serializeScene(root),before);
});
test('native session preserves signed channels through no-camera move commands',()=>{
 const root=new Node('World'),session=playCameraSession(root);
 executeCameraAction(root,{kind:'cameraMoveTo',x:-0,y:-0,z:-0});
 assert.equal(runtimeCamera(root),session);for(const axis of ['x','y','z'])assert.ok(Object.is(session.position[axis],-0));
 const before={...session.position};runtimeCameraView(root,960,600);assert.deepEqual(session.position,before);
});
