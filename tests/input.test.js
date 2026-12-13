/**
 * Deterministic input contracts run in the normal CI test glob. No hardware,
 * browser clock, external package or DOM is needed. Browser adapters receive
 * explicit Gamepad API and Pointer Event fakes; Rules use the real reducer.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, validateProject, deserializeScene, copyRule } from '../editor/js/project.js';
import { Node } from '../src/node.js';
import { createLoop } from '../src/loop.js';
import { runRules } from '../src/systems/rules.js';
import { createVariable, getVariable, setVariable } from '../src/variables.js';
import { runtimeCamera } from '../src/play-camera.js';
import { bindUIInput, copyUIElement } from '../src/text-ui.js';
import { createKeyState } from '../src/key-state.js';
import { INPUT_TRIGGERS, copyInputTrigger, copyTouchAction, startInput, sampleInput, readInput,
  touchWorldPosition, hitTouchNodes, queueTouch, inputTriggerEvents, copyTouchToVariables, bindTouchInput } from '../src/input.js';

/** Every fixture enters the actual editor/code authoring and Rules doors. */
function fixture() {
  const state=createEditorState(),root=state.root,node=state.addNode('rect');
  root.id='input-project';node.id='actor';node.shape={kind:'rect',w:40,h:20,color:'#ffffff'};
  node.transform.position.x=100;node.transform.position.z=-80;
  for(const name of ['count','x','y'])createVariable(root,name,0);
  runRules(root,[],true);
  let pads=[],polls=0;
  const stop=startInput(root,{getGamepads:()=>{polls++;return pads;}});
  return {state,root,node,stop,setPads:value=>{pads=value;},polls:()=>polls};
}
const pad=(index=0)=>({index,id:'Synthetic standard pad '+index,connected:true,mapping:'standard',buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0})),axes:[0,0,0,0]});
const events=(f,w)=>inputTriggerEvents(f.root,w).length;
const tick=f=>{sampleInput(f.root);runRules(f.root,[],false,undefined,1/60);};
const increment={kind:'changeVariable',variable:'count',value:1};
function rule(f,when,then=increment,conditions) {
  assert.equal(f.state.addRule(f.node,{when,then,...(conditions&&{conditions})}),true);
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);

for(let button=0;button<=16;button++)test('standard button '+button+' press and release fire once per crossing with code parity',()=>{
  const f=fixture(),p=pad();f.setPads([p]);
  rule(f,{kind:'gamepadButton',button});rule(f,{kind:'gamepadRelease',button});
  tick(f);assert.equal(getVariable(f.root,'count'),0);
  p.buttons[button]={pressed:true,touched:true,value:1};tick(f);
  assert.equal(events(f,{kind:'gamepadButton',button}),1);assert.equal(getVariable(f.root,'count'),1);
  tick(f);assert.equal(getVariable(f.root,'count'),1);
  p.buttons[button].pressed=false;tick(f);assert.equal(events(f,{kind:'gamepadRelease',button}),1);
  assert.equal(getVariable(f.root,'count'),2);tick(f);assert.equal(getVariable(f.root,'count'),2);
});
for(let axis=0;axis<4;axis++)for(const direction of [-1,1])test('axis '+axis+' direction '+direction+' threshold and drift refire',()=>{
  const f=fixture(),p=pad();f.setPads([p]);const when={kind:'gamepadAxis',axis,direction,threshold:0.5};rule(f,when);
  for(const [value,count] of [[0,0],[0.49,0],[0.5,1],[0.9,1],[0.49,1],[0.51,2],[0.51,2]]) {
    p.axes[axis]=value*direction;const before=getVariable(f.root,'count');tick(f);
    assert.equal(getVariable(f.root,'count'),count);assert.equal(events(f,when),count-before);
  }
});
test('lowest connected standard browser index wins and disconnect emits no release',()=>{
  const f=fixture(),p=pad(7),q=pad(2);p.buttons[0].pressed=true;q.buttons[0].pressed=true;
  f.setPads([p,null,q]);sampleInput(f.root);assert.equal(readInput(f.root).gamepad.index,2);
  f.setPads([]);sampleInput(f.root);assert.equal(readInput(f.root).gamepad.connected,false);
  assert.equal(events(f,{kind:'gamepadRelease',button:0}),0);
  f.setPads([p]);sampleInput(f.root);assert.equal(events(f,{kind:'gamepadButton',button:0}),1);
  p.mapping='nonstandard';sampleInput(f.root);assert.equal(readInput(f.root).gamepad.connected,false);
});
test('raw reads are detached and expose buttons axes connected and per-pointer records',()=>{
  const f=fixture(),p=pad();p.axes[0]=0.7;p.buttons[0]={pressed:true,touched:true,value:0.8};f.setPads([p]);
  queueTouch(f.root,'begin',44,{x:100,y:80});sampleInput(f.root);const r=readInput(f.root);
  assert.equal(r.gamepad.connected,true);assert.deepEqual(r.gamepad.buttons[0],{pressed:true,touched:true,value:0.8});assert.equal(r.gamepad.axes[0],0.7);
  assert.equal(r.activeCount,1);assert.equal(r.touches[0].pointerId,44);r.gamepad.axes[0]=9;r.touches[0].screen.x=9;
  assert.equal(readInput(f.root).gamepad.axes[0],0.7);assert.equal(readInput(f.root).touches[0].screen.x,100);
});
test('Gamepad API failures are disconnected snapshots, never runtime exceptions',()=>{
  const f=fixture();startInput(f.root,{getGamepads:()=>{throw new Error('Blocked');}});assert.doesNotThrow(()=>sampleInput(f.root));assert.equal(readInput(f.root).gamepad.connected,false);
});
test('one sample per fixed step including catchup and Stop, identical runs are deterministic',()=>{
  const run=()=>{
    const f=fixture(),p=pad();f.setPads([p]);rule(f,{kind:'gamepadButton',button:0});
    let callback,updates=0;const out=[];
    const loop=createLoop({fixedStep:1/60,requestFrame:fn=>{callback=fn;return 1;},cancelFrame:()=>{},beforeUpdate:()=>sampleInput(f.root),update:()=>{updates++;runRules(f.root,[],false);out.push([f.polls(),getVariable(f.root,'count')]);},draw:()=>{}});
    loop.start();callback(0);p.buttons[0].pressed=true;callback(50);p.buttons[0].pressed=false;callback(100);
    assert.equal(f.polls(),updates);assert.equal(updates,7);assert.equal(getVariable(f.root,'count'),1);
    loop.stop();f.stop();callback(200);sampleInput(f.root);assert.equal(f.polls(),updates);assert.equal(readInput(f.root).steps,0);
    return out;
  };assert.deepEqual(run(),run());
});
for(const kind of ['touchBegin','touchEnd'])test(kind+' Rules and code parity per pointer with anchored end',()=>{
  const f=fixture();const when={kind,target:f.node.id};rule(f,when);
  queueTouch(f.root,'begin',1,{x:100,y:80});queueTouch(f.root,'begin',2,{x:100,y:80});tick(f);
  assert.equal(readInput(f.root).activeCount,2);assert.equal(events(f,when),kind==='touchBegin'?2:0);
  queueTouch(f.root,'move',1,{x:800,y:900});queueTouch(f.root,'end',1,{x:800,y:900});queueTouch(f.root,'cancel',2,{x:900,y:900});tick(f);
  assert.equal(readInput(f.root).activeCount,0);assert.equal(events(f,when),kind==='touchEnd'?2:0);assert.equal(getVariable(f.root,'count'),2);
  tick(f);assert.equal(getVariable(f.root,'count'),2);
});
test('screen-level begin and end retain a quick pair between steps, no duplicate or tap synthesis',()=>{
  const f=fixture();rule(f,{kind:'touchBegin',target:'screen'});rule(f,{kind:'touchEnd',target:'screen'});
  assert.equal(queueTouch(f.root,'end',3,{x:0,y:0}),false);
  queueTouch(f.root,'begin',3,{x:900,y:500});assert.equal(queueTouch(f.root,'begin',3,{x:0,y:0}),false);
  queueTouch(f.root,'end',3,{x:0,y:0});tick(f);assert.equal(getVariable(f.root,'count'),2);assert.equal(readInput(f.root).activeCount,0);
  assert.throws(()=>copyInputTrigger({kind:'tap'}));tick(f);assert.equal(getVariable(f.root,'count'),2);
});
test('hit testing includes full ancestor rotation nonuniform scale and mirrored nodes',()=>{
  const f=fixture();f.root.transform.position.x=10;f.root.transform.position.z=-20;f.root.transform.rotation.y=Math.PI/2;
  f.root.transform.scale.x=2;f.root.transform.scale.z=3;f.node.transform.rotation.y=Math.PI/4;f.node.transform.scale.x=-2;
  const point={x:10-3*80,y:20+2*100};assert.ok(hitTouchNodes(f.root,point).includes('actor'));
  assert.ok(!hitTouchNodes(f.root,{x:point.x+300,y:point.y+300}).includes('actor'));
  f.node.transform.scale.x=0;assert.ok(!hitTouchNodes(f.root,point).includes('actor'));
});
test('circle boundary hit testing in composed world space',()=>{
  const f=fixture();f.node.shape={kind:'circle',r:10,color:'#ffffff'};f.node.transform.scale.x=2;
  assert.ok(hitTouchNodes(f.root,{x:120,y:80}).includes('actor'));assert.ok(!hitTouchNodes(f.root,{x:121,y:80}).includes('actor'));
});
test('moved zoomed active camera maps screen pixels into world coordinates',()=>{
  const f=fixture(),c=runtimeCamera(f.root);c.enabled=true;c.position={x:200,y:0,z:-100};c.zoom=2;
  const point=touchWorldPosition(f.root,{x:480,y:300},960,600);assert.deepEqual(point,{x:200,y:0,z:-100});
  queueTouch(f.root,'begin',1,{x:500,y:320});sampleInput(f.root);assert.deepEqual(readInput(f.root).recent.world,{x:210,y:0,z:-110});
});
for(const space of ['world','screen'])test('touch '+space+' variables use most recent touch through action and code',()=>{
  const f=fixture(),c=runtimeCamera(f.root);c.enabled=true;c.position={x:200,y:0,z:-100};c.zoom=2;
  rule(f,{kind:'touchBegin',target:'screen'},{kind:'copyTouchToVariables',space,xVariable:'x',...(space==='world'?{zVariable:'y'}:{yVariable:'y'})});
  queueTouch(f.root,'begin',1,{x:480,y:300});queueTouch(f.root,'begin',2,{x:500,y:320});tick(f);
  const expected=space==='world'?[210,-110]:[500,320];assert.deepEqual([getVariable(f.root,'x'),getVariable(f.root,'y')],expected);
  setVariable(f.root,'x',-1);assert.equal(copyTouchToVariables(f.root,space,'x',space==='screen'?'y':undefined,space==='world'?'y':undefined),true);assert.equal(getVariable(f.root,'x'),expected[0]);
});
test('degenerate camera produces no world point and failed world copy consumes the event',()=>{
  const f=fixture(),c=runtimeCamera(f.root);c.enabled=true;c.zoom=0;
  rule(f,{kind:'touchBegin',target:'screen'},{kind:'copyTouchToVariables',space:'world',xVariable:'x',yVariable:'y'});
  queueTouch(f.root,'begin',1,{x:100,y:80});tick(f);assert.equal(readInput(f.root).recent.world,null);assert.equal(getVariable(f.root,'x'),0);
  c.zoom=1;tick(f);assert.equal(getVariable(f.root,'x'),0);assert.equal(events(f,{kind:'touchBegin',target:'screen'}),0);
  assert.equal(touchWorldPosition(f.root,{x:0,y:0},960,600,{zoom:NaN,x:0,y:0}),null);
});
test('missing or incompatible variables fail atomically and failed conditions spend crossings',()=>{
  const f=fixture(),p=pad();f.setPads([p]);rule(f,{kind:'gamepadButton',button:0},increment,[{kind:'atLeast',variable:'x',value:1}]);
  p.buttons[0].pressed=true;tick(f);assert.equal(getVariable(f.root,'count'),0);setVariable(f.root,'x',1);tick(f);assert.equal(getVariable(f.root,'count'),0);
  queueTouch(f.root,'begin',1,{x:30,y:40});sampleInput(f.root);assert.equal(copyTouchToVariables(f.root,'screen','x','missing'),false);assert.equal(getVariable(f.root,'x'),1);
});
test('schema migration is nonmutating and round trips all authored kinds and touch copy',()=>{
  const f=fixture();for(const when of [{kind:'gamepadButton',button:0},{kind:'gamepadRelease',button:16},{kind:'gamepadAxis',axis:3,threshold:0.6,direction:-1},{kind:'touchBegin',target:'actor'},{kind:'touchEnd',target:'screen'}])rule(f,when);
  rule(f,{kind:'touchBegin',target:'screen'},{kind:'copyTouchToVariables',space:'world',xVariable:'x',yVariable:'y'});
  const p=serializeScene(f.root);assert.equal(p.schemaVersion,18);assert.deepEqual(serializeScene(deserializeScene(p,n=>new Node(n))),p);
  const backwards=structuredClone(p);backwards.schemaVersion=16;assert.throws(()=>validateProject(backwards));
  f.node.rules=[];const old=serializeScene(f.root);old.schemaVersion=16;
  // An old fixture authors its plane in XY. Do not relabel native XZ positions.
  old.world.children[0].position={x:100,y:80,z:0};
  const before=JSON.stringify(old),up=validateProject(old);
  assert.equal(up.schemaVersion,18);assert.equal(JSON.stringify(old),before);assert.deepEqual(up.world,{...old.world,position:{x:0,y:0,z:-0},rotation:{x:0,y:0,z:-0},
    children:[{...old.world.children[0],position:{x:100,y:0,z:-80},rotation:{x:0,y:0,z:-0}}]});assert.deepEqual(up.world.rules,old.world.rules);
});
for(const invalid of [{kind:'gamepadButton',button:17},{kind:'gamepadRelease',button:-1},{kind:'gamepadAxis',axis:4},{kind:'gamepadAxis',axis:0,threshold:0},{kind:'gamepadAxis',axis:0,threshold:2},{kind:'gamepadAxis',axis:0,direction:0},{kind:'touchBegin',target:''},{kind:'touchEnd'}])test('invalid input trigger fails closed '+JSON.stringify(invalid),()=>assert.throws(()=>copyInputTrigger(invalid)));
test('touch copy validation rejects duplicate destinations and invalid space',()=>{
  assert.throws(()=>copyTouchAction({kind:'copyTouchToVariables',space:'local',xVariable:'x',yVariable:'y'}));assert.throws(()=>copyTouchAction({kind:'copyTouchToVariables',space:'world',xVariable:'x',yVariable:'x'}));
});

/** Minimal real EventTarget-shaped canvas for both browser adapters. */
function canvasFake(){
  const handlers=new Map();return {handlers,style:{touchAction:'pan-y',userSelect:'text'},width:960,height:600,
    getBoundingClientRect:()=>({left:10,top:20,width:480,height:300}),
    addEventListener:(name,fn)=>{if(!handlers.has(name))handlers.set(name,[]);handlers.get(name).push(fn);},
    removeEventListener:(name,fn)=>{handlers.set(name,(handlers.get(name)??[]).filter(x=>x!==fn));},
    fire(name,x=60,y=60,id=1,type='touch'){const e={clientX:x,clientY:y,pointerId:id,pointerType:type,preventDefault(){this.prevented=true;}};for(const fn of handlers.get(name)??[])fn(e);return e;}};
}
test('Pointer Event adapter maps CSS pixels, prevents browser gestures only while active, cleans up',()=>{
  const f=fixture(),canvas=canvasFake();let active=true;const dispose=bindTouchInput(canvas,f.root,()=>active);
  assert.equal(canvas.style.touchAction,'none');assert.equal(canvas.fire('pointerdown').prevented,true);sampleInput(f.root);
  assert.deepEqual(readInput(f.root).recent.screen,{x:100,y:80});assert.equal(readInput(f.root).activeCount,1);
  canvas.fire('pointerup',1000,1000);sampleInput(f.root);assert.equal(readInput(f.root).activeCount,0);
  active=false;assert.notEqual(canvas.fire('pointerdown').prevented,true);dispose();assert.equal(canvas.style.touchAction,'pan-y');assert.equal(canvas.style.userSelect,'text');assert.ok([...canvas.handlers.values()].every(a=>a.length===0));
});
test('UI button fires once from touch pointer events, not a synthesized compatibility click',()=>{
  const f=fixture(),canvas=canvasFake();f.root.ui=[copyUIElement({id:'phone-button',kind:'button',anchor:'top-left',offset:{x:80,y:60},size:{w:80,h:40}})];
  let state=createKeyState();const dispose=bindUIInput(canvas,f.root,()=>true,update=>{state=update(state);});
  rule(f,{kind:'uiClick',id:'phone-button'});canvas.fire('pointerdown');canvas.fire('pointerup');canvas.fire('click');
  assert.deepEqual(state.uiClicks,['phone-button']);runRules(f.root,[],false,state);assert.equal(getVariable(f.root,'count'),1);
  dispose();assert.ok([...canvas.handlers.values()].every(a=>a.length===0));
});
test('Stop leaves authored state exact while runtime copies and input are discarded',()=>{
  const f=fixture();rule(f,{kind:'touchBegin',target:'screen'});const before=JSON.stringify(serializeScene(f.root));
  const play=deserializeScene(JSON.parse(before),n=>new Node(n));startInput(play,{getGamepads:()=>[]});queueTouch(play,'begin',7,{x:10,y:20});sampleInput(play);runRules(play,[],true);play.children[0].transform.position.x=999;
  assert.equal(JSON.stringify(serializeScene(f.root)),before);f.stop();assert.equal(readInput(f.root).activeCount,0);
});
test('both Play routes wire identical sample and pointer lifecycles without changing shell theme',()=>{
  const main=readFileSync(new URL('../editor/js/editor-main.js',import.meta.url),'utf8'),player=readFileSync(new URL('../editor/play.html',import.meta.url),'utf8'),ui=readFileSync(new URL('../editor/js/editor-ui.js',import.meta.url),'utf8');
  for(const text of [main,player]){assert.ok(text.includes('sampleInput('));assert.ok(text.includes('startInput('));assert.ok(text.includes('bindTouchInput('));assert.ok(text.includes('stopInput'));}
  for(const kind of INPUT_TRIGGERS)assert.ok(ui.includes(kind));assert.ok(main.includes('gamepad-readout'));assert.ok(ui.includes('GAMEPAD_BUTTONS'));
});

/** Text metrics are injected for headless parity; real players use Canvas metrics. */
test('text and tilemap nodes use their own local bounds under full transforms',()=>{
 const f=fixture();f.node.shape={kind:'text'};
 const textBounds=()=>({w:60,h:20,cx:30,cy:10});
 assert.ok(hitTouchNodes(f.root,{x:150,y:90},{textBounds}).includes('actor'));
 assert.ok(!hitTouchNodes(f.root,{x:90,y:70},{textBounds}).includes('actor'));
 f.node.kind='tilemap';f.node.tilemap={columns:3,rows:2,tileWidth:20,tileHeight:10};
 assert.ok(hitTouchNodes(f.root,{x:150,y:90}).includes('actor'));
 assert.ok(!hitTouchNodes(f.root,{x:90,y:90}).includes('actor'));
});
test('touch raw reads change only at the fixed sample boundary',()=>{
 const f=fixture();queueTouch(f.root,'begin',1,{x:100,y:80});assert.equal(readInput(f.root).activeCount,0);
 sampleInput(f.root);assert.equal(readInput(f.root).activeCount,1);
 queueTouch(f.root,'end',1,{x:200,y:200});assert.equal(readInput(f.root).activeCount,1);
 sampleInput(f.root);assert.equal(readInput(f.root).activeCount,0);
});

/** Native reference-plane and atomic destination proof uses the actual queue,
 * sampled event, shared rules pass, validator and persistence boundary.
 */
test('native touch inverse exposes explicit depth without claiming hit-node depth',()=>{
  const f=fixture();
  for(const pitch of [-0.8,0,0.4,0.9]) {
    const view={zoom:2,x:30,y:40,pitch},screen={x:70,y:100};
    const z=pitch===0?-30:(Math.sin(pitch)*7-30)/Math.cos(pitch);
    assert.deepEqual(touchWorldPosition(f.root,screen,960,600,view,7),{x:20,y:7,z});
    queueTouch(f.root,'begin',pitch+10,screen,960,600,view);sampleInput(f.root);
    const atZero=pitch===0?-30:-30/Math.cos(pitch);
    assert.deepEqual(readInput(f.root).recent.world,{x:20,y:0,z:atZero});
  }
  for(const pitch of [Math.PI/2,-Math.PI/2,NaN,Infinity]) {
    assert.equal(touchWorldPosition(f.root,{x:0,y:0},960,600,{zoom:1,x:0,y:0,pitch}),null);
  }
  f.stop();
});

test('native touch partial XZ rules copy signed values atomically and persist optional axes',()=>{
  const f=fixture(),then={kind:'copyTouchToVariables',space:'world',xVariable:'x',zVariable:'y'};
  rule(f,{kind:'touchBegin',target:'screen'},then);
  queueTouch(f.root,'begin',1,{x:-0,y:0},960,600,{zoom:1,x:0,y:0});tick(f);
  assert.ok(Object.is(getVariable(f.root,'x'),-0));assert.ok(Object.is(getVariable(f.root,'y'),-0));
  assert.deepEqual(copyTouchAction(then),then);
  const restored=deserializeScene(serializeScene(f.root),n=>new Node(n));
  assert.deepEqual(restored.children[0].rules[0].then,then);
  setVariable(f.root,'x',123);setVariable(f.root,'y',456);
  assert.equal(copyTouchToVariables(f.root,'world','x',undefined,'missing'),false);
  assert.deepEqual([getVariable(f.root,'x'),getVariable(f.root,'y')],[123,456]);
  assert.equal(copyTouchToVariables(f.root,'world',undefined,undefined,'y'),true);
  assert.ok(Object.is(getVariable(f.root,'y'),-0));
  assert.equal(copyTouchToVariables(f.root,'screen','x',undefined,'y'),false);
  assert.equal(getVariable(f.root,'x'),123);f.stop();
});

test('native touch validation rejects empty duplicate and nonexistent screen height channels',()=>{
  for(const a of [{kind:'copyTouchToVariables',space:'world'},
    {kind:'copyTouchToVariables',space:'world',xVariable:'x',zVariable:'x'},
    {kind:'copyTouchToVariables',space:'screen',zVariable:'z'}]) assert.throws(()=>copyTouchAction(a));
  assert.deepEqual(copyTouchAction({kind:'copyTouchToVariables',space:'screen',yVariable:'y'}),
    {kind:'copyTouchToVariables',space:'screen',yVariable:'y'});
});
