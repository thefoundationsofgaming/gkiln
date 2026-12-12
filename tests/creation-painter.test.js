/** Deterministic retained drawing, inverse mapping and history proof for CI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { readDrawing, validateDrawing, createBrushSession, renderDrawing, publishDrawing,
  drawingSurface, drawingWorldMatrix, sceneDrawingPoint, BRUSH_HISTORY_LIMIT } from '../src/drawing.js';
import { importAsset, importDrawing, assignAsset, listAssets, replaceDrawing, replaceAsset, restoreAssetVersion, listAssetVersions } from '../src/assets.js';
import { serializeScene, deserializeScene, exportFile, validateProject } from '../editor/js/project.js';
import { createHistory } from '../editor/js/workspace-tools.js';
import { paintTransaction } from '../editor/js/creation-painter.js';
import { createRenderer2D } from '../src/renderer2d.js';
const png='data:image/png;base64,AAAA';
const ink=(tool='Brush')=>({tool,color:'#ff0000',width:8,points:[{x:20,y:30},{x:40,y:50}]});
const make=name=>new Node(name);
function fixture() {const root=make('World'),node=make('Sprite');root.addChild(node);node.shape={kind:'rect',w:128,h:128,color:'#000000'};const asset=importAsset(root,'Drawing',png);assignAsset(root,node,asset.id);return {root,node,asset};}
/** Canvas operations are records, not a pretend pixel decoder. */
function surface() {
  const calls=[];
  const canvas={width:128,height:128,toDataURL:()=>png};
  const ctx={canvas};
  for(const key of ['save','restore','clearRect','fillRect','beginPath','ellipse','fill','moveTo','lineTo','stroke','arc','translate','rotate','scale'])ctx[key]=(...args)=>calls.push([key,...args]);
  ctx.drawImage=(image,...args)=>calls.push(['drawImage',image,...args]);
  canvas.getContext=()=>ctx;
  return {canvas,ctx,calls};
}
function session(){return createBrushSession(readDrawing(null));}

test('absent drawing reads as one layer without changing legacy asset bytes',()=>{
  const asset={id:'old',name:'Old',dataURL:png},before=JSON.stringify(asset);
  const d=readDrawing(asset,64);assert.deepEqual(d,{width:64,height:64,layers:[{name:'Layer 1',visible:true,strokes:[],bitmap:png}]});
  d.layers[0].name='Detached';assert.equal(JSON.stringify(asset),before);
});
test('new drawing starts with one visible empty named layer',()=>{assert.deepEqual(readDrawing(null).layers,[{name:'Layer 1',visible:true,strokes:[]}]);});
test('layer add and remove have undo and redo',()=>{const s=session();s.addLayer();assert.equal(s.activeLayer,1);assert.equal(s.drawing.layers[1].name,'Layer 2');s.removeLayer();assert.equal(s.drawing.layers.length,1);s.undo();assert.equal(s.drawing.layers.length,2);s.undo();assert.equal(s.drawing.layers.length,1);s.redo();s.redo();assert.equal(s.drawing.layers.length,1);});
test('last layer removal is protected without a history entry',()=>{const s=session();assert.equal(s.removeLayer(),false);assert.equal(s.length,0);});
test('renaming is undoable and blank names fail atomically',()=>{const s=session();s.renameLayer(0,'Ink');assert.equal(s.drawing.layers[0].name,'Ink');assert.throws(()=>s.renameLayer(0,' '));assert.equal(s.length,1);s.undo();assert.equal(s.drawing.layers[0].name,'Layer 1');s.redo();assert.equal(s.drawing.layers[0].name,'Ink');});
test('visibility history preserves hidden strokes',()=>{const s=session();s.stroke(ink());s.setLayerVisible(0,false);assert.equal(s.drawing.layers[0].strokes.length,1);s.undo();assert.equal(s.drawing.layers[0].visible,true);s.redo();assert.equal(s.drawing.layers[0].visible,false);});
test('layer drag uses original positional gaps in both directions',()=>{const s=session();s.addLayer('B');s.addLayer('C');s.moveLayer(0,3);assert.deepEqual(s.drawing.layers.map(l=>l.name),['B','C','Layer 1']);s.moveLayer(2,0);assert.equal(s.drawing.layers[0].name,'Layer 1');s.undo();assert.equal(s.drawing.layers[2].name,'Layer 1');s.redo();assert.equal(s.drawing.layers[0].name,'Layer 1');});
test('adjacent gap move is a no-op and keeps redo',()=>{const s=session();s.addLayer();s.undo();assert.equal(s.moveLayer(0,1),false);assert.equal(s.canRedo,true);});
test('invalid positions leave every layer unchanged',()=>{const s=session(),before=s.drawing;for(const [a,b] of [[-1,0],[0,-1],[0,2],[0,0.5]])assert.throws(()=>s.moveLayer(a,b));assert.deepEqual(s.drawing,before);});
for(const tool of ['Brush','Eraser','Rectangle','Ellipse','Line','Fill','Clear'])test(tool+' is one undoable retained stroke',()=>{const s=session(),r=ink(tool);s.stroke(r);r.points[0].x=99;assert.equal(s.length,1);assert.equal(s.drawing.layers[0].strokes[0].points[0].x,20);s.undo();assert.equal(s.drawing.layers[0].strokes.length,0);s.redo();assert.equal(s.drawing.layers[0].strokes.length,1);});
test('stroke and layer edits share one chronological history',()=>{const s=session();s.stroke(ink());s.addLayer();s.stroke(ink('Line'));s.renameLayer(1,'Top');s.undo();s.undo();assert.equal(s.drawing.layers[1].strokes.length,0);s.undo();assert.equal(s.drawing.layers.length,1);s.undo();assert.equal(s.drawing.layers[0].strokes.length,0);});
test('brush history drops oldest past entry at exactly one hundred',()=>{const s=session();for(let n=0;n<105;n++)s.stroke(ink());assert.equal(BRUSH_HISTORY_LIMIT,100);assert.equal(s.length,100);for(let n=0;n<100;n++)assert.equal(s.undo(),true);assert.equal(s.undo(),false);assert.equal(s.drawing.layers[0].strokes.length,5);for(let n=0;n<100;n++)assert.equal(s.redo(),true);assert.equal(s.drawing.layers[0].strokes.length,105);});
test('new edits discard only the redo branch',()=>{const s=session();s.stroke(ink());s.undo();s.addLayer();assert.equal(s.canRedo,false);});
test('sessions are detached and ended histories cannot edit',()=>{const s=session();s.stroke(ink());const next=createBrushSession(s.end());assert.equal(s.canUndo,false);assert.equal(next.canUndo,false);assert.throws(()=>s.stroke(ink()));next.stroke(ink());assert.equal(next.length,1);});
test('invalid strokes and visibility are rejected atomically',()=>{const s=session(),before=s.drawing;for(const r of [{...ink(),width:0},{...ink(),points:[{x:NaN,y:0}]},{...ink(),tool:'Unknown'}])assert.throws(()=>s.stroke(r));assert.throws(()=>s.setLayerVisible(0,'yes'));assert.deepEqual(s.drawing,before);});
test('render records follow bottom to top and skip hidden layers',()=>{const s=session();s.stroke(ink());s.addLayer('Hidden');s.stroke(ink('Rectangle'));s.setLayerVisible(1,false);s.addLayer('Top');s.stroke(ink('Line'));const out=surface();assert.deepEqual(renderDrawing(out.ctx,s.drawing,()=>surface().canvas),[{layer:0,stroke:0,tool:'Brush'},{layer:2,stroke:0,tool:'Line'}]);s.moveLayer(2,0);assert.deepEqual(renderDrawing(out.ctx,s.drawing,()=>surface().canvas).map(r=>r.tool),['Line','Brush']);});
test('eraser draws into an isolated layer surface',()=>{const s=session();s.stroke(ink());s.addLayer();s.stroke(ink('Eraser'));const out=surface(),children=[];renderDrawing(out.ctx,s.drawing,()=>{const c=surface();children.push(c);return c.canvas;});assert.equal(children.length,2);assert.equal(out.calls.filter(c=>c[0]==='stroke').length,0);assert.equal(children[1].calls.filter(c=>c[0]==='stroke').length,1);assert.equal(out.calls.filter(c=>c[0]==='drawImage').length,2);});
test('legacy bitmap is replayed before retained layer strokes',()=>{const d=readDrawing({dataURL:png}),out=surface(),children=[];d.layers[0].strokes.push(ink());renderDrawing(out.ctx,d,()=>{const c=surface();children.push(c);return c.canvas;},new Map([[png,'decoded']]));const calls=children[0].calls;assert.equal(calls[0][0],'drawImage');assert.equal(calls[0][1],'decoded');assert.ok(calls.findIndex(c=>c[0]==='stroke')>0);});
test('layered overwrite preserves catalog identity and all node references',()=>{const {root,node,asset}=fixture();const other=make('Other');root.addChild(other);assignAsset(root,other,asset.id);const s=session();s.addLayer();replaceDrawing(root,asset.id,s.drawing,png,'Renamed');assert.equal(root.assets.length,1);assert.equal(node.assetId,asset.id);assert.equal(other.assetId,asset.id);assert.equal(root.assets[0].drawing.layers.length,2);const detached=listAssets(root);detached[0].drawing.layers[0].name='Leak';assert.notEqual(root.assets[0].drawing.layers[0].name,'Leak');});
test('invalid layered overwrite leaves every asset byte unchanged',()=>{const {root,asset}=fixture(),before=JSON.stringify(root.assets);assert.throws(()=>replaceDrawing(root,asset.id,{layers:[]},png));assert.throws(()=>replaceDrawing(root,asset.id,readDrawing(null),'bad'));assert.equal(JSON.stringify(root.assets),before);});
test('layered export roundtrip preserves all records and node references',()=>{const {root,node,asset}=fixture(),s=session();s.stroke(ink());s.addLayer();s.setLayerVisible(1,false);replaceDrawing(root,asset.id,s.drawing,png);const text=exportFile('Art',root),restored=deserializeScene(JSON.parse(text),make);assert.equal(exportFile('Art',restored),text);assert.equal(restored.children[0].assetId,node.assetId);});
test('old project export remains byte-identical after read-only drawing access',()=>{const {root,asset}=fixture(),before=exportFile('Old',root);readDrawing(asset);const restored=deserializeScene(JSON.parse(before),make);assert.equal(exportFile('Old',restored),before);assert.equal('drawing' in root.assets[0],false);});
test('malformed retained layer imports fail before world replacement',()=>{const {root,asset}=fixture();replaceDrawing(root,asset.id,readDrawing(null),png);const project=serializeScene(root,'Art');project.assets[0].drawing.layers=[];assert.throws(()=>validateProject(project));});
function projectPoint(matrix,view,local){const [a,b,c,d,e,f]=matrix;return {x:(a*local.x+c*local.y+e)*view.zoom+view.x,y:(b*local.x+d*local.y+f)*view.zoom+view.y};}
for(const kind of ['identity','rotated','scaled','nested','reflected','root transformed'])test('scene point maps exactly through '+kind+' transforms and camera',()=>{
  const {root,node}=fixture();
  if(kind!=='identity')node.transform.rotation.y=Math.PI/2;
  if(['scaled','nested','reflected','root transformed'].includes(kind)){node.transform.scale.x=kind==='reflected'?-2:2;node.transform.scale.z=0.5;}
  if(kind==='nested'){root.children.splice(0);const parent=make('Parent');root.addChild(parent);parent.addChild(node);parent.transform.position.x=73;parent.transform.rotation.y=0.7;parent.transform.scale.x=1.3;parent.transform.scale.z=0.8;}
  if(kind==='root transformed'){root.transform.position.z=-19;root.transform.rotation.y=0.3;root.transform.scale.z=2;}
  node.transform.position.x=30;node.transform.position.z=-45;
  const matrix=drawingWorldMatrix(root,node),view={x:27,y:-19,zoom:2.5};
  const local={x:-44,y:-34},screen=projectPoint(matrix,view,local);
  const result=sceneDrawingPoint(view,matrix,node.shape,readDrawing(null),screen);
  assert.ok(Math.abs(result.x-20)<1e-9);assert.ok(Math.abs(result.y-30)<1e-9);
});
test('contain-fit letterbox maps asset rather than shape bounds',()=>{const drawing=readDrawing(null);const shape={kind:'rect',w:256,h:128};assert.deepEqual(sceneDrawingPoint({x:0,y:0,zoom:1},[1,0,0,1,0,0],shape,drawing,{x:0,y:0}),{x:64,y:64});assert.equal(sceneDrawingPoint({x:0,y:0,zoom:1},[1,0,0,1,0,0],shape,drawing,{x:100,y:0}),null);});
test('singular and detached nodes cannot receive scene points',()=>{const {root,node}=fixture();node.transform.scale.x=0;assert.equal(sceneDrawingPoint({x:0,y:0,zoom:1},drawingWorldMatrix(root,node),node.shape,readDrawing(null),{x:0,y:0}),null);assert.equal(drawingWorldMatrix(root,make('Detached')),null);});
test('live publication updates the same records and renderer appearance',()=>{const {root,node,asset}=fixture(),live=root.assets[0],out=surface(),view=surface();view.canvas.ownerDocument={createElement:()=>({complete:true,naturalWidth:128,naturalHeight:128})};const s=createBrushSession(readDrawing(null),d=>{renderDrawing(out.ctx,d,()=>surface().canvas);publishDrawing(live,d,out.canvas);});s.stroke(ink());assert.equal(live.drawing.layers[0].strokes.length,1);assert.equal(drawingSurface(live),out.canvas);createRenderer2D(view.canvas).draw(root);assert.ok(view.calls.some(c=>c[0]==='drawImage'&&c[1]===out.canvas));s.undo();assert.equal(live.drawing.layers[0].strokes.length,0);s.redo();assert.equal(live.drawing.layers[0].strokes.length,1);assert.equal(node.assetId,asset.id);});
test('scene session flushes one workspace entry regardless of brush edits',()=>{const {root,asset}=fixture(),history=createHistory(),before=exportFile('Art',root);let baseline=before,begins=0,ends=0;const tx=paintTransaction({beginGesture(){begins++;},endGesture(){ends++;const after=exportFile('Art',root);history.record(baseline,after);baseline=after;}});tx.begin();tx.begin();const s=createBrushSession(readDrawing(null),d=>replaceDrawing(root,asset.id,d,png));s.stroke(ink());s.addLayer();s.stroke(ink('Line'));s.undo();s.redo();assert.equal(history.canUndo,false);tx.end();tx.end();assert.equal(begins,1);assert.equal(ends,1);assert.equal(history.undo(),before);assert.equal(history.canUndo,false);assert.equal(history.redo(),baseline);});
test('save boundary ends one transaction and permits the next session',()=>{let ends=0;const tx=paintTransaction({endGesture(){ends++;}});tx.begin();tx.end();tx.begin();tx.end();assert.equal(ends,2);assert.equal(tx.active,false);});
test('identical authored inputs produce identical retained data and render records',()=>{const build=()=>{const s=session();s.stroke(ink());s.addLayer('Top');s.stroke(ink('Ellipse'));s.moveLayer(1,0);s.undo();s.redo();const out=surface();return {drawing:s.drawing,records:renderDrawing(out.ctx,s.drawing,()=>surface().canvas)};};assert.deepEqual(build(),build());});
test('all layer controls have code API parity without DOM state',()=>{const s=session();for(const method of ['selectLayer','addLayer','removeLayer','moveLayer','renameLayer','setLayerVisible','stroke','undo','redo','end'])assert.equal(typeof s[method],'function');s.addLayer('Ink');s.selectLayer(1);s.renameLayer(1,'Lines');s.setLayerVisible(1,false);s.moveLayer(1,0);s.removeLayer(1);assert.equal(s.drawing.layers[0].name,'Lines');});


import { mountCreationPainter } from '../editor/js/creation-painter.js';
/**
 * A deterministic DOM seam for the real mounted controller. These tests execute
 * its actual control callbacks and pointer listeners, without a browser engine
 * or pixel decoder. Canvas calls remain observable render records.
 */
function mountedPainter() {
  const ids=new Map(),all=[];
  const doc={querySelector(selector){return selector==='.toolbar'?toolbar:ids.get(selector.slice(1))??null;},createElement(tag){return element(tag);},addEventListener(){}};
  function element(tag) {
    const listeners=new Map(),e={tagName:tag,style:{},children:[],ownerDocument:doc,open:false,inert:false,
      append(...items){for(const child of items){this.children.push(child);if(child&&typeof child==='object')child.parentElement=this;}},
      replaceChildren(...items){this.children=[];this.append(...items);},setAttribute(key,value){this[key]=value;},
      remove(){},addEventListener(type,fn){const f=listeners.get(type)??[];f.push(fn);listeners.set(type,f);},
      emit(type,event={}){for(const fn of listeners.get(type)??[])fn({pointerId:7,button:0,clientX:100,clientY:100,preventDefault(){},stopImmediatePropagation(){},...event});},
      getBoundingClientRect(){return {left:0,top:0,width:this.width??128,height:this.height??128};},
      setPointerCapture(){},focus(){},show(){this.open=true;},showModal(){this.open=true;},close(){this.open=false;},
      toDataURL(){return png;},
    };
    Object.defineProperty(e,'id',{get(){return this._id;},set(value){this._id=value;ids.set(value,this);}});
    if(tag==='canvas'){const out=surface();e.width=e.height=128;out.ctx.canvas=e;e.getContext=()=>out.ctx;}
    all.push(e);return e;
  }
  doc.body=element('body');const toolbar=element('nav'),palette=element('section'),tree=element('ul'),inspector=element('div'),viewport=element('canvas');
  palette.id='palette';tree.id='tree';inspector.id='inspector';viewport.id='viewport';viewport.width=960;viewport.height=600;
  const assetImport=element('button');assetImport.id='asset-import';palette.append(assetImport);
  const {root,node,asset}=fixture();node.transform.position.x=100;node.transform.position.z=-100;replaceDrawing(root,asset.id,readDrawing(null),png);
  let begins=0,ends=0,changes=0;const errors=[];
  const api=mountCreationPainter(doc,{root,selection:node},{view:{x:0,y:0,zoom:1},active:()=>true,beginGesture(){begins++;},endGesture(){ends++;},changed(){changes++;},error(message){errors.push(message);}});
  return {api,root,node,asset,viewport,inspector,palette,tree,all,errors,
    counts:()=>({begins,ends,changes}),button:text=>all.filter(e=>e.tagName==='button'&&e.textContent===text).at(-1),
    panel:()=>all.find(e=>e.tagName==='canvas'&&e!==viewport)};
}
function gesture(canvas,a={x:100,y:100},b={x:110,y:110}) {canvas.emit('pointerdown',{clientX:a.x,clientY:a.y});canvas.emit('pointermove',{clientX:b.x,clientY:b.y});canvas.emit('pointerup',{clientX:b.x,clientY:b.y});}

test('mounted scene and panel pointer doors share the actual brush session',async()=>{
  const m=mountedPainter();await m.api.beginScene(m.node);assert.deepEqual(m.errors,[]);
  assert.equal(m.inspector.inert,true);gesture(m.viewport);gesture(m.panel(),{x:20,y:30},{x:40,y:50});
  assert.equal(m.api.session.length,2);assert.equal(m.root.assets[0].drawing.layers[0].strokes.length,2);
  assert.deepEqual(m.api.session.drawing.layers[0].strokes[0].points[0],{x:64,y:64});
  await m.button('Undo drawing').onclick();assert.equal(m.root.assets[0].drawing.layers[0].strokes.length,1);
  await m.button('Redo drawing').onclick();assert.equal(m.root.assets[0].drawing.layers[0].strokes.length,2);
  m.api.stop();m.api.stop();assert.deepEqual(m.counts(),{begins:1,ends:1,changes:0});assert.equal(m.inspector.inert,false);
});
test('mounted panel save keeps drafts detached and resets brush history',async()=>{
  const m=mountedPainter(),before=JSON.stringify(m.root.assets);await m.api.openAsset(m.root.assets[0]);
  gesture(m.panel(),{x:10,y:10},{x:30,y:30});await m.button('Add layer').onclick();
  assert.equal(JSON.stringify(m.root.assets),before);assert.equal(m.api.session.length,2);
  await m.button('Save drawing').onclick();assert.equal(m.root.assets[0].id,m.asset.id);
  assert.equal(m.root.assets[0].drawing.layers.length,2);assert.equal(m.api.session.length,0);
  assert.deepEqual(m.counts(),{begins:0,ends:0,changes:1});assert.deepEqual(m.errors,[]);
});
test('mounted scene save ends exactly one workspace boundary and brush session',async()=>{
  const m=mountedPainter();await m.api.beginScene(m.node);gesture(m.viewport);
  await m.button('Save drawing').onclick();assert.equal(m.api.active,false);assert.equal(m.api.session,null);
  assert.deepEqual(m.counts(),{begins:1,ends:1,changes:0});m.api.stop();assert.equal(m.counts().ends,1);
});
test('mounted cancellation removes live preview without making a stroke entry',async()=>{
  const m=mountedPainter();await m.api.beginScene(m.node);
  m.viewport.emit('pointerdown');m.viewport.emit('pointermove',{clientX:110});
  assert.equal(m.root.assets[0].drawing.layers[0].strokes.length,0);
  assert.ok(drawingSurface(m.root.assets[0]));
  m.viewport.emit('pointercancel');assert.equal(m.root.assets[0].drawing.layers[0].strokes.length,0);assert.equal(m.api.session.length,0);
});

/** Content history follows commits, while pointer previews remain render-only. */
test('new layered asset has one initial state and no invented historical PNG',()=>{
  const root=make('World'),d=readDrawing(null),asset=importDrawing(root,'New',d,png);
  assert.deepEqual(listAssetVersions(root,asset.id),[]);assert.equal(root.assets[0].versions,undefined);
  d.layers[0].name='External';asset.drawing.layers[0].name='Detached';
  assert.equal(root.assets[0].drawing.layers[0].name,'Layer 1');
});

test('completed live publication snapshots prior retained data only once',()=>{
  const root=make('World'),initial=readDrawing(null),asset=importDrawing(root,'New',initial,png),record=root.assets[0],out=surface();
  const next=structuredClone(initial);next.layers[0].strokes.push(ink());
  publishDrawing(record,next,out.canvas,{preview:true});assert.equal(record.drawing.layers[0].strokes.length,0);
  assert.equal(record.versions,undefined);assert.ok(drawingSurface(record));
  publishDrawing(record,next,out.canvas);assert.equal(record.versions.length,1);assert.equal(record.versions[0].drawing.layers[0].strokes.length,0);
  publishDrawing(record,next,out.canvas);assert.equal(record.versions.length,1);
});

test('catalog overwrite and restore invalidate stale live drawing composites',()=>{
  const root=make('World'),initial=readDrawing(null),asset=importDrawing(root,'New',initial,png),record=root.assets[0],out=surface();
  const next=structuredClone(initial);next.layers[0].strokes.push(ink());publishDrawing(record,next,out.canvas);
  assert.ok(drawingSurface(record));assert.equal(restoreAssetVersion(root,asset.id,0),true);
  assert.equal(drawingSurface(record),undefined);assert.equal(record.drawing.layers[0].strokes.length,0);
  publishDrawing(record,next,out.canvas);assert.ok(drawingSurface(record));replaceAsset(root,asset.id,png);
  assert.equal(drawingSurface(record),undefined);assert.equal(record.drawing,undefined);
});

test('mounted preview cancellation preserves asset history and completion appends once',async()=>{
  const m=mountedPainter();await m.api.beginScene(m.node);const count=listAssetVersions(m.root,m.asset.id).length;
  m.viewport.emit('pointerdown');m.viewport.emit('pointermove',{clientX:110});
  assert.equal(listAssetVersions(m.root,m.asset.id).length,count);
  m.viewport.emit('pointercancel');assert.equal(listAssetVersions(m.root,m.asset.id).length,count);
  gesture(m.viewport);assert.equal(listAssetVersions(m.root,m.asset.id).length,count+1);
});

test('mounted new drawing save starts with empty history',async()=>{
  const m=mountedPainter();await m.button('Draw image').onclick();
  m.all.find(e=>e['aria-label']==='Asset name').value='New layered drawing';gesture(m.panel());
  await m.button('Save drawing').onclick();const asset=m.root.assets.at(-1);
  assert.equal(asset.name,'New layered drawing');assert.equal(asset.versions,undefined);assert.equal(asset.drawing.layers[0].strokes.length,1);
});
