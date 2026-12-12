/**
 * Tilemap contracts execute in the ordinary zero-dependency Node CI suite.
 * These are engine/editor/codec tests, not a second tile implementation.
 * Broken assumption: world transform fixtures use canonical XZ and Y rotation.
 * Cell indices, atlas rectangles and pointer samples remain raster/screen XY.
 * Camera draw assertions record actual renderer calls. Browser shell proof is
 * separate. Sparse allocation/culling is tested up to 256 by 256; physics is
 * exercised with 64 unmerged static cells, not a promise for solid-heavy maxima.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Node } from '../src/node.js';
import { composeWorldTransform, projectWorldTransform } from '../src/transform.js';
import { EMPTY_TILE, createTilemap, copyTilemap, setTilemap, getTile, setTile,
 fillTiles, floodTiles, paintTiles, tilemapColliders, tileCellAt, visibleTiles,
 copyTileAction, executeTileAction } from '../src/tilemap.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { createHistory } from '../editor/js/workspace-tools.js';
import { createTileStroke, mountTiles } from '../editor/js/tiles-panel.js';
import { serializeScene, deserializeScene, validateProject, copyRule } from '../editor/js/project.js';
import { runRules } from '../src/systems/rules.js';
import { copyBehavior, update } from '../src/systems/movement.js';
import { collectTouches, collisionShape } from '../src/systems/collision.js';
import { createVariable, getVariable } from '../src/variables.js';
import { importAsset } from '../src/assets.js';
const identity=[1,0,0,1,0,0];
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZioAAAAASUVORK5CYII=';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
const layer=(name,columns,rows,solid=false)=>({name,solid,solidTiles:solid?[0]:[],cells:Array(columns*rows).fill(-1)});
function fixture(columns=4,rows=3) {
 const root=new Node('Scene'),map=createTilemap('Map',{columns,rows,grid:{columns:2,rows:2},tileWidth:10,tileHeight:10,layers:[layer('Ground',columns,rows),layer('Walls',columns,rows,true)]});
 map.id='map';root.addChild(map);return {root,map};
}
const step=(root,n=1)=>{for(let i=0;i<n;i++){update(root,1/60);collectTouches(root,1/60);}};
function falling(columns=8) {
 const {root,map}=fixture(columns,4);root.gravity={x:0,y:0,z:-90};fillTiles(map,'Walls',0,3,columns-1,3,0);
 const body=new Node('Body');body.id='body';body.shape={kind:'rect',w:4,h:4,color:'#ffffff'};body.transform.position.x=5;
 body.behaviors={physics:copyBehavior({kind:'physics'}),drift:{kind:'drift',vx:0,vy:0}};root.addChild(body);return {root,map,body};
}
function recorder() {
 const calls=[],ctx={save(){},restore(){},translate(){},rotate(){},scale(){},setTransform(){},clearRect(){},fillRect(...a){calls.push(['rect',...a]);},drawImage(image,...a){calls.push(['tile',...a]);}};
 const canvas={width:20,height:10,getContext:()=>ctx,ownerDocument:{createElement:()=>({complete:true,naturalWidth:40,naturalHeight:40})}};
 return {calls,canvas,renderer:createRenderer2D(canvas)};
}

test('tilemap is a parentable node kind with no hidden authored collider children',()=>{
 const {root,map}=fixture();assert.equal(map.kind,'tilemap');assert.ok(map instanceof Node);assert.deepEqual(map.children,[]);
 const child=new Node('Child');map.addChild(child);assert.equal(root.children[0].children[0],child);
 assert.equal(EMPTY_TILE,-1);assert.equal(map.tilemap.layers[0].cells.length,12);
});
test('tilemap node config and empty sentinel roundtrip through actual project codec',()=>{
 const {root,map}=fixture();setTile(map,'Ground',1,1,3);map.transform.rotation.y=.7;map.transform.scale.x=-2;
 const data=serializeScene(root),copy=deserializeScene(JSON.stringify(data),n=>new Node(n));
 assert.equal(data.schemaVersion,17);assert.equal(copy.children[0].kind,'tilemap');assert.deepEqual(serializeScene(copy),data);
 assert.equal(copy.children[0].tilemap.layers[0].cells.filter(v=>v===-1).length,11);
 copy.children[0].tilemap.layers[0].cells[0]=2;assert.equal(getTile(map,'Ground',0,0),-1);
});
test('schema fifteen migration adds no map data and roundtrips back without mutating input',()=>{
 const root=new Node('Old'),old=serializeScene(root);old.schemaVersion=15;const before=JSON.stringify(old),next=validateProject(old);
 assert.equal(next.schemaVersion,17);assert.equal(JSON.stringify(old),before);assert.equal('tilemap' in next.world,false);
 assert.deepEqual(serializeScene(deserializeScene(next,n=>new Node(n))),next);
 assert.throws(()=>validateProject({...next,schemaVersion:18}));
});
test('one tileset and every authorable config field detach and replace atomically',()=>{
 const {map}=fixture(),data=copyTilemap(map.tilemap);data.assetId='sheet';data.grid={columns:3,rows:2};data.tileWidth=7;data.tileHeight=9;
 data.layers.reverse();data.layers[0].name='Front';data.layers[0].solidTiles=[1,2];setTilemap(map,data);
 assert.deepEqual(map.tilemap,data);data.layers[0].cells[0]=4;assert.equal(map.tilemap.layers[0].cells[0],-1);
 const before=JSON.stringify(map.tilemap);assert.throws(()=>setTilemap(map,{...data,rows:0}));assert.equal(JSON.stringify(map.tilemap),before);
});
for(const bad of [-2,1.5,NaN,Infinity,'1'])test('invalid tile write fails atomically '+String(bad),()=>{
 const {map}=fixture(),before=JSON.stringify(map.tilemap);assert.equal(setTile(map,'Ground',0,0,bad),false);assert.equal(JSON.stringify(map.tilemap),before);
});
for(const [name,x,y] of [['Missing',0,0],['Ground',-1,0],['Ground',4,0],['Ground',0,3],['Ground',.5,0]])test('bad layer or cell is a failed read/write '+name+x+y,()=>{
 const {map}=fixture();assert.equal(getTile(map,name,x,y),undefined);assert.equal(setTile(map,name,x,y,0),false);
 assert.equal(fillTiles(map,name,0,0,x,y,0),false);
});
test('missing map never throws and rejected rectangle never writes a partial area',()=>{
 const {map}=fixture();assert.equal(getTile(null,'Ground',0,0),undefined);assert.equal(setTile(null,'Ground',0,0,0),false);
 assert.equal(fillTiles(map,'Ground',0,0,99,0,1),false);assert.ok(map.tilemap.layers[0].cells.every(v=>v===-1));
});
test('out-of-grid indices roundtrip but do not draw or generate solid bodies',()=>{
 const {root,map}=fixture();setTile(map,'Walls',0,0,99);const m=copyTilemap(map.tilemap);m.layers[1].solidTiles=[99];setTilemap(map,m);
 assert.equal(getTile(map,'Walls',0,0),99);assert.equal(tilemapColliders(map).length,0);assert.equal(visibleTiles(map,identity,null,100,100).length,0);
 assert.equal(deserializeScene(serializeScene(root),n=>new Node(n)).children[0].tilemap.layers[1].cells[0],99);
});
test('renderer crops visible cells only and layers and sibling nodes retain authored order',()=>{
 const {root,map}=fixture();map.tilemap.assetId=importAsset(root,'Sheet',png).id;
 setTile(map,'Ground',0,0,0);setTile(map,'Ground',1,0,1);setTile(map,'Ground',3,0,2);setTile(map,'Walls',0,0,3);
 const after=new Node('after');after.shape={kind:'rect',w:2,h:2,color:'#ffffff'};root.addChild(after);
 const {renderer,calls}=recorder();renderer.draw(root,{zoom:1,x:0,y:0});
 assert.deepEqual(calls.map(c=>c[0]),['tile','tile','tile','rect']);
 assert.deepEqual(calls.slice(0,3).map(c=>c.slice(1,5)),[[0,0,20,20],[20,0,20,20],[20,20,20,20]]);
 assert.deepEqual(calls.slice(0,3).map(c=>c.slice(5)),[[0,0,10,10],[10,0,10,10],[0,0,10,10]]);
});
test('camera zoom and translation cull exact edge-only cells without changing simulation data',()=>{
 const {map}=fixture();fillTiles(map,'Ground',0,0,3,2,0);const before=JSON.stringify(map.tilemap);
 assert.deepEqual(visibleTiles(map,identity,{zoom:2,x:-20,y:0},20,20).map(t=>[t.x,t.y]),[[1,0]]);
 assert.equal(JSON.stringify(map.tilemap),before);assert.equal(tilemapColliders(map).length,0);
});
test('inverse cell picking follows nested rotation reflection and nonuniform scale',()=>{
 const {root,map}=fixture();root.transform.position.x=70;root.transform.rotation.y=.4;map.transform.rotation.y=.8;map.transform.scale.x=-2;map.transform.scale.z=.5;
 const m=composeWorldTransform(composeWorldTransform(identity,root.transform),map.transform),x=15,y=25;
 assert.deepEqual(tileCellAt(map,m,m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]),{x:1,y:2});
 assert.equal(tileCellAt(map,[0,0,0,1,0,0],0,0),null);
});
test('rotated map culling rejects outside camera quad rather than local range alone',()=>{
 const {map}=fixture();fillTiles(map,'Ground',0,0,3,2,0);
 const visible=visibleTiles(map,[0,1,-1,0,30,0],null,10,10);
 assert.deepEqual(visible.map(t=>[t.x,t.y]),[[0,2]]);
});
test('solid layer creates exactly one stable cached static rectangle per eligible cell',()=>{
 const {map}=fixture();fillTiles(map,'Ground',0,0,3,2,0);fillTiles(map,'Walls',1,1,2,2,0);
 const bodies=tilemapColliders(map);assert.equal(bodies.length,4);assert.equal(tilemapColliders(map),bodies);
 assert.deepEqual(bodies.map(n=>[n.transform.position.x,-n.transform.position.z]),[[15,15],[25,15],[15,25],[25,25]]);
 assert.ok(bodies.every(n=>!n.behaviors?.physics));setTile(map,'Walls',1,1,-1);assert.equal(tilemapColliders(map).length,3);
 assert.equal(map.children.length,0);
});
test('static map transforms move its colliders under existing infinite-mass semantics',()=>{
 const {map}=fixture();setTile(map,'Walls',0,0,0);map.transform.position.x=20;map.transform.rotation.y=Math.PI/2;map.transform.scale.x=2;
 const child=tilemapColliders(map)[0],m=composeWorldTransform(composeWorldTransform(identity,map.transform),child.transform),shape=collisionShape(child,m);
 near(shape.x,15);near(shape.y,10);near(Math.hypot(...shape.u),10);near(Math.hypot(...shape.v),5);
});
test('dynamic body rests on solid tiles and removing its support updates collision live',()=>{
 const {root,map,body}=falling();step(root,240);near((-body.transform.position.z),28);near((-body.behaviors.drift.vz),0);
 setTile(map,'Walls',0,3,-1);assert.equal(tilemapColliders(map).length,7);step(root,60);assert.ok((-body.transform.position.z)>35);
});
test('non-solid layers never contribute physics even with a nonempty solid list',()=>{
 const {map}=fixture();const m=copyTilemap(map.tilemap);m.layers[0].solidTiles=[0];m.layers[0].cells.fill(0);setTilemap(map,m);assert.equal(tilemapColliders(map).length,0);
});
test('rules write fill and read in sequence and tile edits immediately rebuild solids',()=>{
 const {root,map}=fixture();createVariable(root,'tile',0);map.rules=[{id:'tile-rule',when:{kind:'worldStart'},then:{kind:'sequence',actions:[
 {kind:'fillTiles',map:'map',layer:'Walls',x:0,y:0,x2:1,y2:1,index:0},
 {kind:'setTile',map:'map',layer:'Walls',x:0,y:0,index:-1},
 {kind:'readTile',map:'map',layer:'Walls',x:0,y:0,variable:'tile'}]}}];
 runRules(root,[],true,undefined,1/60);assert.equal(tilemapColliders(map).length,3);assert.equal(getVariable(root,'tile'),-1);
 assert.deepEqual(copyRule(map.rules[0]),map.rules[0]);assert.deepEqual(serializeScene(deserializeScene(serializeScene(root),n=>new Node(n))),serializeScene(root));
});
for(const fault of ['map','layer','bounds'])test('failed after-event is consumed once for '+fault,()=>{
 const {root,map}=fixture();const action={kind:'setTile',map:'map',layer:'Ground',x:0,y:0,index:2};
 if(fault==='map')action.map='missing';if(fault==='layer')action.layer='missing';if(fault==='bounds')action.x=99;
 map.rules=[{id:'bad',when:{kind:'after',seconds:1/60},then:action}];runRules(root,[],true,undefined,1/60);
 Object.assign(action,{map:'map',layer:'Ground',x:0});runRules(root,[],false,undefined,1/60);assert.equal(getTile(map,'Ground',0,0),-1);
});
test('malformed rule envelopes reject and valid missing targets fail without a retry queue',()=>{
 const {root}=fixture();assert.throws(()=>copyTileAction({kind:'setTile',map:'map',layer:'Ground',x:0,y:0,index:-2}));
 assert.equal(executeTileAction(root,{kind:'readTile',map:'absent',layer:'Ground',x:0,y:0,variable:'x'}),false);
});
test('code parity covers all editor fields dimensions layer order names and solid settings',()=>{
 const s=createEditorState(),map=s.addNode('tilemap');s.selectNode(map);const m=copyTilemap(map.tilemap);
 Object.assign(m,{assetId:'',grid:{columns:2,rows:3},tileWidth:12,tileHeight:9,columns:3,rows:2,layers:[layer('Back',3,2),layer('Front',3,2,true)]});
 assert.equal(s.setTilemap(map,m),true);assert.deepEqual(map.tilemap,m);assert.equal(s.paintTiles(map,'Front','brush',1,1,0),true);assert.equal(s.getTile(map,'Front',1,1),0);
 assert.equal(s.addRule(map,{when:{kind:'worldStart'},then:{kind:'setTile',map:map.id,layer:'Back',x:0,y:0,index:1}}),true);
 s.copySelection();s.pasteSelection();assert.ok(s.listNodes().filter(r=>r.node.kind==='tilemap').length>=2);
});
for(const tool of ['brush','erase','rectangle','flood'])test('one '+tool+' gesture undoes and redoes exact authored data',()=>{
 const s=createEditorState(),map=s.addNode('tilemap');s.selectNode(map);
 if(tool==='erase')s.paintTiles(map,'Ground','rectangle',0,0,1,3,3);
 const before=JSON.stringify(serializeScene(s.root)),history=createHistory();let begins=0,ends=0;
 const stroke=createTileStroke(s,map,'Ground',tool,2,{beginGesture(){begins++;},endGesture(){ends++;history.record(before,JSON.stringify(serializeScene(s.root)));}});
 stroke.begin({x:0,y:0});stroke.move({x:3,y:3});stroke.end({x:3,y:3});const after=JSON.stringify(serializeScene(s.root));
 assert.equal(begins,1);assert.equal(ends,1);assert.notEqual(before,after);assert.equal(history.undo(),before);assert.equal(history.undo(),null);assert.equal(history.redo(),after);
 assert.deepEqual(serializeScene(deserializeScene(JSON.parse(after),n=>new Node(n))),JSON.parse(after));
});
test('brush interpolates fast drags and eyedropper reads without changing data',()=>{
 const s=createEditorState(),map=s.addNode('tilemap'),stroke=createTileStroke(s,map,'Ground','brush',1);
 stroke.begin({x:0,y:0});stroke.end({x:5,y:0});for(let x=0;x<=5;x++)assert.equal(getTile(map,'Ground',x,0),1);
 const before=JSON.stringify(map.tilemap);assert.equal(paintTiles(map,'Ground','eyedropper',2,0,0),1);assert.equal(JSON.stringify(map.tilemap),before);
});
test('flood obeys edges barriers and same-value termination',()=>{
 const {map}=fixture();fillTiles(map,'Ground',1,0,1,2,2);floodTiles(map,'Ground',0,0,1);
 assert.deepEqual(map.tilemap.layers[0].cells,[1,2,-1,-1,1,2,-1,-1,1,2,-1,-1]);assert.equal(floodTiles(map,'Ground',0,0,1),true);
});
test('Stop boundary keeps authored tiles transforms rules and collider data exactly unchanged',()=>{
 const {root,map}=falling();const before=JSON.stringify(serializeScene(root)),play=deserializeScene(before,n=>new Node(n));
 step(play,120);fillTiles(play.children[0],'Walls',0,0,7,3,0);play.children[0].transform.position.x=500;
 assert.equal(JSON.stringify(serializeScene(root)),before);assert.equal(tilemapColliders(map).length,8);
 assert.deepEqual(serializeScene(deserializeScene(before,n=>new Node(n))),JSON.parse(before));
});
test('two identical authored runs produce identical tile collider and dynamic trajectories',()=>{
 const run=()=>{const {root,map,body}=falling(),out=[];for(let i=0;i<180;i++){if(i===90)setTile(map,'Walls',0,3,-1);step(root);out.push([(-body.transform.position.z),(-body.behaviors.drift.vz),tilemapColliders(map).length]);}return out;};
 assert.deepEqual(run(),run());
});
test('practical sparse 256 by 256 map fills serializes picks and camera-culls bounded work',()=>{
 const {root,map}=fixture(256,256);floodTiles(map,'Ground',0,0,0);setTile(map,'Ground',255,255,-1);
 assert.equal(map.tilemap.layers[0].cells.length,65536);assert.equal(visibleTiles(map,identity,null,20,10).length,2);assert.equal(tilemapColliders(map).length,0);
 const copy=deserializeScene(serializeScene(root),n=>new Node(n));assert.equal(getTile(copy.children[0],'Ground',255,255),-1);
});
test('practical 64-cell solid floor settles with exact body count',()=>{
 const {root,map,body}=falling(64);step(root,120);near((-body.transform.position.z),28);assert.equal(tilemapColliders(map).length,64);
});
test('real shell paths mount Tiles and share renderer for play modes without a new pass',()=>{
 const html=readFileSync(new URL('../editor/index.html',import.meta.url),'utf8'),main=readFileSync(new URL('../editor/js/editor-main.js',import.meta.url),'utf8'),player=readFileSync(new URL('../editor/play.html',import.meta.url),'utf8');
 assert.ok(html.includes('data-shape="tilemap"'));assert.ok(html.includes('data-command="create-tilemap"'));assert.ok(html.includes('id="create-tilemap"')); assert.ok(html.includes('data-dock-tab="tiles"'));assert.ok(main.includes('mountTiles(document, editing'));
 assert.ok(player.includes('createRenderer2D'));assert.ok(main.includes('renderer.drawPlay(preview'));
});

/** Tiny DOM adapter dispatches real mounted painting handlers and records overlays. */
class TileElement extends EventTarget {
 constructor(){super();this.children=[];this.style={};this.hidden=false;this.width=1000;this.height=800;}
 append(...items){this.children.push(...items);}
 replaceChildren(...items){this.children=items;}
 setAttribute(name,value){this[name]=value;}
 setPointerCapture(){}
 getBoundingClientRect(){return {left:0,top:0,width:this.width,height:this.height};}
}
for(const pitch of [0,0.4,-0.6]) test('mounted tile painting and grid share inherited projected plane '+pitch,()=>{
 const {root,map}=fixture();root.transform.position.x=90;root.transform.position.y=7;root.transform.position.z=-60;
 root.transform.rotation.y=.3;root.transform.scale.x=-1.5;root.transform.scale.z=.8;
 map.transform.position.x=12;map.transform.position.y=9;map.transform.position.z=-11;
 map.transform.rotation.y=-.7;map.transform.scale.x=.6;map.transform.scale.z=1.7;
 const canvas=new TileElement(),host=new TileElement(),tab=new TileElement(),doc=new TileElement();
 doc.createElement=()=>new TileElement();doc.querySelector=id=>({'#viewport':canvas,'#dock-tiles':host,'#tab-tiles':tab}[id]);
 const view={x:80,y:120,zoom:1.5,pitch},reports=[],writes=[];
 const state={root,selection:map,paintTiles(node,...args){writes.push(args);return paintTiles(node,...args);}};
 const old=globalThis.addEventListener;globalThis.addEventListener=()=>{};
 let panel;try{panel=mountTiles(doc,state,{active:()=>true,refresh(){},report:m=>reports.push(m),view});}
 finally{if(old===undefined)delete globalThis.addEventListener;else globalThis.addEventListener=old;}
 const world=composeWorldTransform(composeWorldTransform(identity,root.transform),map.transform);
 const matrix=projectWorldTransform(world,pitch),x=15,y=15;
 const event=new Event('pointerdown',{cancelable:true});
 Object.assign(event,{button:0,pointerId:1,clientX:(matrix[0]*x+matrix[2]*y+matrix[4])*view.zoom+view.x,
 clientY:(matrix[1]*x+matrix[3]*y+matrix[5])*view.zoom+view.y});
 canvas.dispatchEvent(event);assert.deepEqual(reports,[]);assert.equal(getTile(map,'Ground',1,1),0);
 assert.deepEqual(writes[0],['Ground','brush',1,1,0,1,1]);
 const transforms=[],ctx=new Proxy({transform(...a){transforms.push(a);}},{get:(o,k)=>o[k]??(()=>{})});
 panel.draw(ctx);assert.deepEqual(transforms,[matrix]);
 const up=new Event('pointerup');Object.assign(up,{pointerId:1,clientX:event.clientX,clientY:event.clientY});doc.dispatchEvent(up);
});
for(const pitch of [0,.35,-.6]) test('real renderer culls and draws canonical pitched tiles '+pitch,()=>{
 const {root,map}=fixture();map.tilemap.assetId=importAsset(root,'Sheet',png).id;fillTiles(map,'Ground',0,0,3,2,0);
 root.transform.position.x=100;root.transform.position.y=12;root.transform.position.z=-60;root.transform.rotation.y=.3;
 map.transform.scale.x=-1.2;map.transform.scale.z=.7;map.transform.rotation.y=-.4;
 const {renderer,calls,canvas}=recorder();canvas.width=400;canvas.height=300;
 const view={zoom:1.5,x:20,y:30,pitch};
 const matrix=projectWorldTransform(composeWorldTransform(composeWorldTransform(identity,root.transform),map.transform),pitch);
 const expected=visibleTiles(map,matrix,view,canvas.width,canvas.height);assert.ok(expected.length>0);
 renderer.draw(root,view);assert.deepEqual(calls.map(c=>c.slice(5,7)),expected.map(t=>[t.x*10,t.y*10]));
});
