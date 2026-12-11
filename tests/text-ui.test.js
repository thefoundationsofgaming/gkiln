/**
 * Text and screen UI contracts execute in ordinary CI. Browser measurements are
 * injected as fixed widths; no font metric is allowed to change simulation.
 * Real editor APIs, project codecs, input reducers and rules are under test.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { createEditorUI } from '../editor/js/editor-ui.js';
import { serializeScene, deserializeScene, validateProject, copyRule } from '../editor/js/project.js';
import { getVariable, setVariable } from '../src/variables.js';
import { runRules } from '../src/systems/rules.js';
import { createKeyState, reduceKey, consumeTaps } from '../src/key-state.js';
import { collectTouches, collisionShapes } from '../src/systems/collision.js';
import { update } from '../src/systems/movement.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { ANCHORS, FONT_STACKS, copyText, setWorldText, copyUI, copyUIElement,
  putUI, removeUI, uiRect, wrapText, drawText, drawUI, hitUIButton, bindUIInput,
  showUI, uiVisible, copyTextAction, executeTextAction } from '../src/text-ui.js';
const make = name => new Node(name);
const makeUI=(kind='label',fields={})=>copyUIElement({id:kind,kind,...fields});
function fixture() {
  const s=createEditorState(), n=s.addNode('text');
  s.createVariable('caption','I','string');
  s.putUI(makeUI('label'));s.putUI(makeUI('button'));
  return {s,n,w:s.root};
}
const click={kind:'uiClick',id:'button'};
const input=()=>({...createKeyState(),uiClicks:['button']});
const rule=(id,then,conditions)=>({id,when:click,then,...(conditions && {conditions})});

test('text is an ordinary identified parented node and roundtrips all fields',()=>{
  const {s,n,w}=fixture(), p=s.addNode('rect');
  const fields={template:'hello\nworld',fontFamily:'serif',fontSize:23,fontWeight:'bold',color:'#123456',align:'right',wrapWidth:92,screenSizeLock:true};
  assert.equal(s.setWorldText(n,fields),true);
  p.addChild(n);w.children.splice(w.children.indexOf(n),1);
  n.transform.position.x=17;
  const project=serializeScene(w), restored=deserializeScene(project,make);
  const text=restored.children.find(e=>e.name==='Rectangle').children[0];
  assert.equal(text.kind,'text');assert.deepEqual(copyText(text.shape),fields);
  assert.equal(text.transform.position.x,17);assert.equal(text.behaviors,undefined);
  assert.deepEqual(serializeScene(restored),project);
});

test('UI codec migrates thirteen without mutation and current data roundtrips back to live nodes',()=>{
  const {w}=fixture(), project=serializeScene(w), old=structuredClone(project);
  old.schemaVersion=13;delete old.ui;const before=JSON.stringify(old);
  assert.deepEqual(validateProject(old).ui,[]);assert.equal(JSON.stringify(old),before);
  assert.equal(validateProject(old).schemaVersion,14);
  assert.deepEqual(serializeScene(deserializeScene(project,make)),project);
  const empty=serializeScene(new Node('Scene'));assert.deepEqual(empty.ui,[]);
  assert.deepEqual(deserializeScene(empty,make),new Node('Scene'));
});
for(const [i,anchor] of ANCHORS.entries()) test('viewport anchor '+anchor,()=>{
  const e=makeUI('label',{anchor,size:{w:100,h:40},offset:{x:7,y:-3}});
  assert.deepEqual(uiRect(e,900,640),{x:(i%3)*400+7,y:Math.floor(i/3)*300-3,w:100,h:40});
});
for(const family of Object.keys(FONT_STACKS)) test('browser font stack '+family,()=>{
  const fonts=[],ctx={save(){},restore(){},fillText(){},set font(v){fonts.push(v);}};
  drawText(ctx,{...copyText(),fontFamily:family,template:'A'},new Node());
  assert.equal(fonts[0],'normal 32px '+FONT_STACKS[family]);
});
test('manual wrapping uses only supplied widths, hard breaks and progress on long words',()=>{
  const measure=s=>[...s].length*10;
  assert.deepEqual(wrapText('',30,measure),[]);
  assert.deepEqual(wrapText('ab cd',30,measure),['ab','cd']);
  assert.deepEqual(wrapText('abcd',20,measure),['ab','cd']);
  assert.deepEqual(wrapText('a\n\nb',0,measure),['a','','b']);
  assert.deepEqual(wrapText('abc',1,measure),['a','b','c']);
  assert.deepEqual(wrapText('ab cd',0,()=>{throw Error('Must not measure unwrapped text');}),['ab cd']);
});
test('empty content paints nothing and missing fields normalize without a font load',()=>{
  let paints=0;drawText({save(){},restore(){},fillText(){paints++;}}, {},new Node());
  assert.equal(paints,0);assert.equal(copyText().fontFamily,'sans');
  assert.equal(copyUIElement({id:'x',kind:'label'}).visible,true);
  assert.throws(()=>copyText({fontFamily:'remote-font'}));
  assert.throws(()=>copyText({fontSize:0}));assert.throws(()=>copyUI(null));
});
for(const layer of ['world','ui']) test('literal variable and color actions share code/rule semantics '+layer,()=>{
  const {s,n,w}=fixture(),id=layer==='world'?n.id:'label';
  const recipient=()=>layer==='world'?n.shape:w.ui.find(e=>e.id==='label');
  const a={kind:'setText',layer,id,value:'literal'};
  assert.equal(executeTextAction(w,a),true);assert.equal(recipient().template,'literal');
  assert.equal(s.addRule(n,rule('copy',{kind:'setText',layer,id,variable:'caption'})),true);
  runRules(w,[],true,input());assert.equal(recipient().template,'I');
  setVariable(w,'caption','II');runRules(w,[],false,input());assert.equal(recipient().template,'II');
  assert.equal(executeTextAction(w,{kind:'setTextColor',layer,id,color:'#abcdef'}),true);
  assert.equal(recipient().color,'#abcdef');
  assert.equal(executeTextAction(w,{...a,id:'missing'}),false);
  assert.equal(executeTextAction(w,{...a,variable:'missing'}),false);
});
test('button events fan out once per rule and failed targets/conditions spend the event',()=>{
  const {s,n,w}=fixture();
  s.addRule(n,rule('append',{kind:'appendVariable',variable:'caption',value:'I'}));
  s.addRule(n,rule('missing',{kind:'setText',layer:'ui',id:'future',value:'late'}));
  s.addRule(n,rule('gate',{kind:'hideUI',layer:'ui',id:'label'},[{kind:'equals',variable:'caption',value:'never'}]));
  let keys=input();runRules(w,[],true,keys);keys=consumeTaps(keys);
  assert.equal(getVariable(w,'caption'),'II');
  s.putUI(makeUI('label',{id:'future',template:'authored'}));
  runRules(w,[],false,keys);assert.equal(w.ui.find(e=>e.id==='future').template,'authored');
  assert.equal(getVariable(w,'caption'),'II');assert.equal(uiVisible(w,w.ui[0]),true);
});
test('UI input and keys preserve each other and consume as one snapshot',()=>{
  let state=input();state=reduceKey(state,{type:'press',code:'KeyA'});
  state=reduceKey(state,{type:'release',code:'KeyA'});assert.deepEqual(state.uiClicks,['button']);
  const spent=consumeTaps(state);assert.deepEqual(spent.uiClicks,[]);assert.deepEqual(spent.taps,[]);
});
test('runtime show/hide does not serialize and Stop discards all presentation changes',()=>{
  const {w,n,s}=fixture();const before=serializeScene(w), play=deserializeScene(before,make);
  const label=play.ui[0];assert.equal(showUI(play,label.id,false),true);
  assert.equal(uiVisible(play,label),false);assert.equal(label.visible,true);
  assert.equal(serializeScene(play).ui[0].visible,true);
  executeTextAction(play,{kind:'setText',layer:'world',id:n.id,value:'runtime'});
  executeTextAction(play,{kind:'setText',layer:'ui',id:'label',value:'runtime'});
  assert.deepEqual(serializeScene(s.root),before);
  const again=deserializeScene(before,make);assert.equal(uiVisible(again,again.ui[0]),true);
  assert.deepEqual(serializeScene(again),before);
});
test('render-only text admits no body parts or physics even through direct geometry edits',()=>{
  const {s,n,w}=fixture();s.setGravity({x:0,y:100});
  assert.equal(s.attachBehavior(n,{kind:'physics',mass:1}),false);
  assert.equal(s.setCollisionParts(n,[{x:0,y:0,w:10,h:10}]),false);
  n.collisionParts=[{x:0,y:0,w:100,h:100}];
  n.behaviors={physics:{kind:'physics',mass:1,angularResponse:true,spin:1}};
  assert.deepEqual(collisionShapes(n,[1,0,0,1,0,0]),[]);
  const before=structuredClone(n.transform);update(w,1/60);collectTouches(w,1/60);
  assert.deepEqual(n.transform.position,before.position);assert.equal(n.transform.rotation.z,before.rotation.z);
});
test('all editor-settable UI fields use atomic code setters and detached serialized data',()=>{
  const {s,w}=fixture();
  for(const kind of ['label','panel','button']) {
    const e=makeUI(kind,{name:'Custom',anchor:'bottom-right',offset:{x:-3,y:7},size:{w:81,h:62},visible:false,
      template:'caption',fontFamily:'monospace',fontSize:17,fontWeight:'bold',align:'center',wrapWidth:44,screenSizeLock:true,color:'#135790',
      fill:'#123456',borderColor:'#fedcba',borderThickness:4});
    assert.deepEqual(s.putUI(e),e);const saved=serializeScene(w).ui.find(x=>x.id===kind);assert.deepEqual(saved,e);
    const old=JSON.stringify(w.ui);assert.equal(s.putUI({...e,size:{w:0,h:1}}),false);assert.equal(JSON.stringify(w.ui),old);
  }
  const detached=serializeScene(w);detached.ui[0].offset.x=99;assert.notEqual(w.ui[0].offset.x,99);
  assert.equal(removeUI(w,'panel'),true);assert.equal(removeUI(w,'missing'),false);
});
test('click hit regions use canvas coordinates and never enqueue paused or stopped',()=>{
  const {w}=fixture();w.ui.find(e=>e.id==='button').offset={x:20,y:30};
  const handlers=new Map(),canvas={width:400,height:300,getBoundingClientRect:()=>({left:10,top:10,width:200,height:150}),
    addEventListener:(k,f)=>handlers.set(k,f),removeEventListener:k=>handlers.delete(k)};
  let state=createKeyState(),active=false;
  const dispose=bindUIInput(canvas,w,()=>active,update=>{state=update(state);});
  const click=()=>handlers.get('click')({clientX:25,clientY:30});
  click();assert.equal(state.uiClicks,undefined);active=true;click();assert.deepEqual(state.uiClicks,['button']);
  active=false;click();assert.equal(state.uiClicks.length,1);dispose();assert.equal(handlers.size,0);
  showUI(w,'button',false);assert.equal(hitUIButton(w,30,40,400,300),null);
});
test('UI draws after the camera restore and text zoom lock cancels camera zoom only',()=>{
  const {w,n}=fixture(),calls=[];
  setWorldText(n,{template:'WORLD',screenSizeLock:true});w.ui[0].template='SCREEN';
  const ctx=new Proxy({}, {get:(o,k)=>k==='measureText'?s=>({width:s.length*8}):(...args)=>calls.push([k,...args]),set:()=>true});
  const renderer=createRenderer2D({width:900,height:600,getContext:()=>ctx});
  const before=serializeScene(w);renderer.draw(w,{x:40,y:50,zoom:2});
  const world=calls.findIndex(c=>c[0]==='fillText'&&c[1]==='WORLD'),screen=calls.findIndex(c=>c[0]==='fillText'&&c[1]==='SCREEN');
  assert.ok(screen>world);assert.ok(calls.some(c=>c[0]==='scale'&&c[1]===0.5&&c[2]===0.5));
  assert.deepEqual(serializeScene(w),before);
});
test('UI click and text leaves serialize inside sequences without narrowing fields',()=>{
  const {s,n,w}=fixture();const a={kind:'setText',layer:'ui',id:'label',variable:'caption'};
  const r=rule('sequence',{kind:'sequence',actions:[a,{kind:'hideUI',layer:'ui',id:'button'}]});
  assert.equal(s.addRule(n,r),true);assert.deepEqual(copyRule(r),r);
  assert.deepEqual(serializeScene(deserializeScene(serializeScene(w),make)),serializeScene(w));
});
