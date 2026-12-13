/**
 * Animation contracts run in the ordinary Node CI suite, with no dependencies.
 * These tests exercise the same primitives and codecs as the real editor.
 * Browser proof remains separate from these deterministic simulation tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Node } from '../src/node.js';
import { toZUpClips, toZUpAnimationAction } from '../src/z-up-authored.js';
import { importAsset, assignAsset } from '../src/assets.js';
import { EASINGS, ANIMATION_PROPERTIES, copyClips, setClips, listClips, clipDuration,
 sampleTrack, copySprite, setSprite, frameRect, playAnimation, stopAnimation,
 tween, updateAnimations, animationState, copyAnimationAction, executeAnimationAction } from '../src/animation.js';
import { serializeScene, deserializeScene, validateProject, copyRule } from '../editor/js/project.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { runRules } from '../src/systems/rules.js';
import { createKeyState, reduceKey, consumeTaps } from '../src/key-state.js';
import { update, copyBehavior } from '../src/systems/movement.js';
import { collectTouches } from '../src/systems/collision.js';
import { setCameraConfig, updateCamera, runtimeCameraView } from '../src/play-camera.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { readSleepState } from '../src/sleep.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
const key=(time,value,easing='linear')=>({time,value,easing});
const clip=(name='Bounce',loop=false,tracks=[{property:'y',keys:[key(0,0,'ease-in-out-quad'),key(1,100),key(2,0)]}])=>({name,loop,tracks});
function fixture() {const root=new Node('Scene'),node=new Node('Actor');node.id='actor';root.addChild(node);setClips(root,[clip()]);return {root,node};}
const steps=(root,n)=>{for(let i=0;i<n;i++)updateAnimations(root,1/60);};

for(const [name,expected] of Object.entries({linear:.25,'ease-in-quad':.0625,'ease-out-quad':.4375,'ease-in-out-quad':.125,'ease-in-cubic':.015625,'ease-out-cubic':.578125,'ease-in-out-cubic':.0625,step:0})) {
 test('easing math '+name,()=>{
  near(EASINGS[name](.25),expected);
  near(sampleTrack({property:'x',keys:[key(0,0,name),key(1,80)]},.25),80*expected);
  assert.equal(sampleTrack({property:'x',keys:[key(0,0,name),key(1,80)]},1),80);
 });
}
test('catalog validates atomically and detaches nested authored values',()=>{
 const {root}=fixture(), before=JSON.stringify(root.clips), data=listClips(root);
 data[0].tracks[0].keys[0].value=19;assert.equal(JSON.stringify(root.clips),before);
 for(const bad of [null,{},[clip(),clip()],[clip('bad',false,[{property:'opacity',keys:[]}])],[clip('bad',false,[{property:'x',keys:[key(0,0),key(0,1)]}])]]) assert.throws(()=>setClips(root,bad));
 assert.equal(JSON.stringify(root.clips),before);
});
test('invalid key numbers values and easing reject before playback',()=>{
 for(const k of [key(-1,0),key(NaN,0),key(0,Infinity),key(0,1,'unknown')]) assert.throws(()=>copyClips([clip('bad',false,[{property:'x',keys:[k]}])]));
 assert.throws(()=>copyClips([clip('bad',false,[{property:'frame',keys:[key(0,.5)]}])]));
});
test('duration is maximum last key and short tracks hold without trailing gap data',()=>{
 const c=clip('length',false,[{property:'x',keys:[key(.25,7)]},{property:'y',keys:[key(0,2),key(2,9)]}]);
 assert.equal(clipDuration(c),2);assert.equal(sampleTrack(c.tracks[0],1.5),7);
});
test('empty track inert, single key holds before and after, all-empty duration zero',()=>{
 const {root,node}=fixture();node.transform.position.x=42;
 setClips(root,[clip('Empty',true,[{property:'x',keys:[]}]),clip('One',true,[{property:'y',keys:[key(.5,7)]}])]);
 assert.equal(playAnimation(root,node,'Empty'),true);steps(root,200);assert.equal(node.transform.position.x,42);
 assert.equal(clipDuration(root.clips[0]),0);playAnimation(root,node,'One');steps(root,200);assert.equal(node.transform.position.y,7);
});
test('seconds interpolate only at quantized boundaries including between-step keys',()=>{
 const {root,node}=fixture();setClips(root,[clip('Odd',false,[{property:'y',keys:[key(0,0),key(.025,9),key(.1,12)]}])]);
 playAnimation(root,node,'Odd');updateAnimations(root,0);assert.equal(animationState(node).steps,0);
 steps(root,1);near(node.transform.position.y,6);steps(root,1);near(node.transform.position.y,9+(.03333333333333333-.025)/.075*3);
});
test('loop wraps at exact integer-step end and gap before first key holds first',()=>{
 const {root,node}=fixture();setClips(root,[clip('Loop',true,[{property:'y',keys:[key(.25,10),key(1,70)]}])]);
 playAnimation(root,node,'Loop');steps(root,60);assert.equal(animationState(node).time,0);assert.equal(node.transform.position.y,10);
 steps(root,15);assert.equal(node.transform.position.y,10);steps(root,15);near(node.transform.position.y,30);
});
test('play binds many instances, replaces one slot, stop is instant and lossless',()=>{
 const {root,node}=fixture(), other=new Node('Other');root.addChild(other);
 setClips(root,[clip(),clip('Other clip',false,[{property:'y',keys:[key(0,9),key(1,19)]}])]);
 playAnimation(root,node,'Bounce');playAnimation(root,other,'Bounce');steps(root,15);near(node.transform.position.y,12.5);near(other.transform.position.y,12.5);
 playAnimation(root,node,'Other clip');assert.equal(animationState(node).name,'Other clip');assert.equal(node.transform.position.y,9);
 assert.equal(stopAnimation(node),true);steps(root,15);assert.equal(node.transform.position.y,9);near(other.transform.position.y,50);
 assert.equal(stopAnimation(node),false);assert.equal(playAnimation(root,node,'missing'),false);
});
test('tween is transient clip and writes after concurrent named clip',()=>{
 const {root,node}=fixture();playAnimation(root,node,'Bounce');
 assert.equal(tween(node,'y',200,1,'linear'),true);steps(root,30);near(node.transform.position.y,100);
 assert.equal(animationState(node).name,'Bounce');steps(root,30);near(node.transform.position.y,200);
 steps(root,1);assert.ok(node.transform.position.y<100);
 assert.equal(root.clips.length,1);assert.equal(tween(node,'x',5,0),true);assert.equal(node.transform.position.x,5);
 assert.equal(tween(node,'opacity',1,1),false);assert.equal(tween(null,'x',1,1),false);
});
test('color uses existing RGB render property and no opacity field',()=>{
 const {root,node}=fixture();node.shape={kind:'rect',w:10,h:10,color:'#000000'};
 tween(node,'color','#ffffff',1);steps(root,30);assert.equal(node.shape.color,'#808080');
 assert.equal(ANIMATION_PROPERTIES.includes('opacity'),false);
});
test('frame grid row-major source math and atomic invalid authoring',()=>{
 const {node}=fixture();node.assetId='sheet';const s={columns:4,rows:2,frame:5,fps:12,loop:true,playing:true};
 assert.equal(setSprite(node,s),true);assert.deepEqual(frameRect(node.sprite,80,40),{x:20,y:20,w:20,h:20});
 for(const patch of [{columns:0},{rows:1.5},{frame:8},{fps:-1},{loop:1},{playing:null}]) assert.throws(()=>setSprite(node,{...s,...patch}));
 assert.deepEqual(node.sprite,s);assert.equal(setSprite(new Node(),s),false);
});
test('frame timing samples authored FPS at fixed steps and wraps',()=>{
 const {root,node}=fixture();node.assetId='sheet';setSprite(node,{columns:4,rows:1,frame:0,fps:12,loop:true,playing:true});
 steps(root,4);assert.equal(node.sprite.frame,0);steps(root,1);assert.equal(node.sprite.frame,1);
 steps(root,10);assert.equal(node.sprite.frame,3);steps(root,5);assert.equal(node.sprite.frame,0);
});
test('nonlooping stopped and zero FPS frame players hold, clip frame wins',()=>{
 const {root,node}=fixture();node.assetId='sheet';setSprite(node,{columns:4,rows:1,frame:0,fps:12,loop:false,playing:true});
 steps(root,100);assert.equal(node.sprite.frame,3);
 setSprite(node,{...node.sprite,frame:1,playing:false});steps(root,30);assert.equal(node.sprite.frame,1);
 setSprite(node,{...node.sprite,fps:0,playing:true});steps(root,30);assert.equal(node.sprite.frame,1);
 setClips(root,[clip('Frames',false,[{property:'frame',keys:[key(0,2,'step'),key(1,3)]}])]);
 playAnimation(root,node,'Frames');steps(root,10);assert.equal(node.sprite.frame,2);
});
test('all animation rule actions copy, serialize and fire through real rules',()=>{
 const {root,node}=fixture();const when={kind:'key',code:'KeyB',label:'B',mode:'tapped'};
 const action={kind:'playAnimation',clip:'Bounce'};
 node.rules=[{id:'play',when,then:action}];
 const keys=reduceKey(createKeyState(),{type:'press',code:'KeyB'});
 runRules(root,[],true,keys,1/60);steps(root,15);near(node.transform.position.y,12.5);
 assert.deepEqual(copyRule(node.rules[0]).then,action);
 node.rules=[{id:'stop',when,then:{kind:'stopAnimation'}}];runRules(root,[],false,keys,1/60);const y=node.transform.position.y;steps(root,1);assert.equal(node.transform.position.y,y);
 node.rules=[{id:'tween',when,then:{kind:'tween',property:'x',value:60,duration:1,easing:'linear'}}];runRules(root,[],false,keys,1/60);steps(root,30);near(node.transform.position.x,30);
 assert.ok(serializeScene(root));
});
test('failed missing clip or target consumes key event without deferred retry',()=>{
 const {root,node}=fixture();node.rules=[{id:'weak',when:{kind:'key',code:'KeyB',label:'B',mode:'tapped'},then:{kind:'playAnimation',clip:'Later'}}];
 const keys=reduceKey(createKeyState(),{type:'press',code:'KeyB'});
 runRules(root,[],true,keys,1/60);setClips(root,[clip('Later')]);runRules(root,[],false,consumeTaps(keys),1/60);assert.equal(animationState(node),null);
 assert.equal(executeAnimationAction(root,null,{kind:'playAnimation',clip:'Later'}),false);
 assert.equal(executeAnimationAction(root,node,{kind:'tween',property:'bad',value:1,duration:1}),false);
});
test('runtime clips do not enter authored catalog or snapshots and migration roundtrips',()=>{
 const {root,node}=fixture();const before=serializeScene(root);const old=structuredClone(before);old.schemaVersion=14;delete old.clips;
 const original=JSON.stringify(old), migrated=validateProject(old);/* The coordinated public boundary publishes canonical 18. */ assert.equal(migrated.schemaVersion,18);assert.deepEqual(migrated.clips,[]);assert.equal(JSON.stringify(old),original);
 const restored=deserializeScene(before,n=>new Node(n));assert.deepEqual(serializeScene(restored),before);
 playAnimation(root,node,'Bounce');tween(node,'x',20,1);steps(root,15);
 assert.deepEqual(serializeScene(root).clips,before.clips);
 assert.ok(!JSON.stringify(serializeScene(root)).includes('steps'));assert.equal(animationState(restored.children[0]),null);
 const playing=deserializeScene(before,n=>new Node(n));playAnimation(playing,playing.children[0],'Bounce');steps(playing,30);
 assert.deepEqual(serializeScene(root).clips,before.clips);assert.deepEqual(serializeScene(deserializeScene(before,n=>new Node(n))),before);
});
test('editor code parity covers every catalog key and sprite field',()=>{
 const s=createEditorState(), n=s.addNode('rect');
 const image=importAsset(s.root,'Sheet','data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZioAAAAASUVORK5CYII=');
 assignAsset(s.root,n,image.id);
 const c=[clip('Authored',true,ANIMATION_PROPERTIES.map(property=>({property,keys:[key(0,property==='color'?'#123456':0,'ease-in-cubic')]})))];
 assert.equal(s.setClips(c),true);assert.deepEqual(s.listClips(),c);
 const sprite={columns:2,rows:3,frame:4,fps:7.5,loop:false,playing:false};assert.equal(s.setSprite(n,sprite),true);assert.deepEqual(n.sprite,sprite);
 assert.equal(s.addRule(n,{when:{kind:'worldStart'},then:{kind:'playAnimation',clip:'Authored'}}),true);
});
test('identical runs use deterministic clips tweens and frame steps',()=>{
 function run(){const {root,node}=fixture();node.assetId='sheet';setSprite(node,{columns:7,rows:1,frame:0,fps:9,loop:true,playing:true});playAnimation(root,node,'Bounce');tween(node,'x',99,2,'ease-in-cubic');const log=[];for(let i=0;i<500;i++){steps(root,1);log.push([node.transform.position.x,node.transform.position.y,node.sprite.frame,animationState(node).time]);}return log;}
 assert.deepEqual(run(),run());
});
test('actual player source orders physics rules animation camera with one pass each',()=>{
 const shared=readFileSync(new URL('../src/play-step.js',import.meta.url),'utf8');
 const passes=['update(world, dt)','collectTouches(world, dt)','runRules(','updateAnimations(','camera(world, dt)'];
 let prior=-1;
 for(const pass of passes) {const index=shared.indexOf(pass);assert.ok(index>prior);prior=index;}
 assert.equal((shared.match(/updateAnimations\(/g)??[]).length,1);
 for(const path of ['editor/js/editor-main.js','editor/play.html','player/player.js']) {
  const source=readFileSync(new URL('../'+path,import.meta.url),'utf8');
  assert.match(source,/import \{ stepPlay \}/);
  assert.equal((source.match(/stepPlay\(/g)??[]).length,1);
  assert.equal((source.match(/updateAnimations\(/g)??[]).length,0);
 }
});
test('animation after movement wins transform and camera observes it',()=>{
 const {root,node}=fixture();node.behaviors={drift:{kind:'drift',vx:60,vy:60}};
 setCameraConfig(root,{enabled:true,followTarget:'actor',smoothingX:0,smoothingY:0});
 playAnimation(root,node,'Bounce');update(root,1/60);collectTouches(root,1/60);updateAnimations(root,1/60);
 near(node.transform.position.y,100*2*(1/60)**2);updateCamera(root,1/60,960,600);
 const view=runtimeCameraView(root,960,600);assert.ok(view);assert.equal(node.transform.position.x,1);
});
test('animation source never requests wake or wall-clock time',()=>{
 const source=readFileSync(new URL('../src/animation.js',import.meta.url),'utf8');
 assert.ok(!/wakeBody\(|Date\.|performance\.|Math.random\(/.test(source));
});


test('sprite authored grid and start settings survive project roundtrip detached',()=>{
 const {root,node}=fixture();const a=importAsset(root,'Sheet','data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZioAAAAASUVORK5CYII=');assignAsset(root,node,a.id);
 setSprite(node,{columns:3,rows:2,frame:4,fps:7.5,loop:false,playing:true});
 const project=serializeScene(root), restored=deserializeScene(project,n=>new Node(n));
 assert.deepEqual(restored.children[0].sprite,node.sprite);assert.notEqual(restored.children[0].sprite,node.sprite);
 assert.deepEqual(serializeScene(restored),project);
});
test('actual renderer crops the shared frame without advancing simulation',()=>{
 const {root,node}=fixture(), calls=[];
 const a=importAsset(root,'Sheet','data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZioAAAAASUVORK5CYII=');assignAsset(root,node,a.id);
 setSprite(node,{columns:2,rows:2,frame:3,fps:12,loop:true,playing:true});
 const ctx={save(){},restore(){},translate(){},rotate(){},scale(){},clearRect(){},drawImage(image,...bounds){calls.push(bounds);}};
 const canvas={width:80,height:80,getContext:()=>ctx,ownerDocument:{createElement:()=>({complete:true,naturalWidth:64,naturalHeight:64})}};
 const renderer=createRenderer2D(canvas);renderer.draw(root);renderer.draw(root);
 assert.deepEqual(calls[0].slice(0,4),[32,32,32,32]);assert.deepEqual(calls[1],calls[0]);assert.equal(node.sprite.frame,3);
});
test('disposable animation and frame progress cannot alter authored Stop restoration',()=>{
 const {root,node}=fixture();const a=importAsset(root,'Sheet','data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZioAAAAASUVORK5CYII=');assignAsset(root,node,a.id);
 setSprite(node,{columns:2,rows:1,frame:0,fps:12,loop:true,playing:true});
 const before=serializeScene(root), preview=deserializeScene(before,n=>new Node(n));
 playAnimation(preview,preview.children[0],'Bounce');steps(preview,15);
 assert.notEqual(preview.children[0].transform.position.y,node.transform.position.y);assert.equal(preview.children[0].sprite.frame,1);
 assert.deepEqual(serializeScene(root),before);assert.equal(animationState(node),null);assert.equal(node.sprite.frame,0);
});
test('animation transform writes alone never wake an already sleeping body',()=>{
 const {root,node}=fixture();node.shape={kind:'rect',w:10,h:10,color:'#ffffff'};
 node.behaviors={physics:copyBehavior({kind:'physics',sleep:true}),drift:{kind:'drift',vx:0,vy:0}};
 for(let i=0;i<120;i++){update(root,1/60);collectTouches(root,1/60);}
 assert.equal(readSleepState(node).asleep,true);
 playAnimation(root,node,'Bounce');steps(root,15);assert.equal(readSleepState(node).asleep,true);
 near(node.transform.position.y,12.5);
});

/** Canonical playback writes authored axes once, with independent depth intact. */
test('canonical height and scale channels preserve independent depth',()=>{
 const {root,node}=fixture();node.transform.position.y=17;node.transform.scale.y=7;
 setClips(root,[clip('Height',false,[{property:'z',keys:[key(0,2),key(1,10)]},
  {property:'scaleZ',keys:[key(0,1),key(1,3)]}])]);
 assert.equal(playAnimation(root,node,'Height'),true);steps(root,30);
 near(node.transform.position.z,6);near(node.transform.scale.z,2);
 assert.equal(node.transform.position.y,17);assert.equal(node.transform.scale.y,7);
});
test('canonical tween rotation uses Y and never writes dormant Euler axes',()=>{
 const {root,node}=fixture();node.transform.rotation.x=.2;node.transform.rotation.z=.7;
 assert.equal(tween(node,'rotation',2,1),true);steps(root,30);
 near(node.transform.rotation.y,1);assert.equal(node.transform.rotation.x,.2);assert.equal(node.transform.rotation.z,.7);
 assert.equal(tween(node,'z',8,0),true);assert.equal(node.transform.position.z,8);
});
test('old animation admission rejects canonical-only channels before transport',()=>{
 for(const property of ['z','scaleZ']){
  assert.throws(()=>toZUpClips([clip('Old',false,[{property,keys:[key(0,1)]}])]));
  assert.throws(()=>toZUpAnimationAction({kind:'tween',property,value:1,duration:1}));
 }
});
test('canonical height animation replay is exact over identical steps',()=>{
 const trial=()=>{const {root,node}=fixture();setClips(root,[clip('Rise',true,[{property:'z',keys:[key(0,0),key(.5,20),key(1,0)]}])]);
  playAnimation(root,node,'Rise');const trace=[];for(let i=0;i<240;i++){steps(root,1);trace.push([node.transform.position.z,node.transform.position.y]);}return trace;};
 assert.deepEqual(trial(),trial());
});
