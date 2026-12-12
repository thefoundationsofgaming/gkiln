import { stringifyProjectData } from '../src/project-json.js';
import { createBrushSession, publishDrawing } from '../src/drawing.js';
/** Verify that a painted PNG enters the same project and render pipeline as an import. */
import test from 'node:test';
import { drawingGeometry, drawingHistory, commitPainterShape, openPainterDraft, savePainterDraft } from '../editor/js/editor-ui.js';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { importAsset, listAssets, assignAsset, renameAsset, removeAsset, replaceAsset, replaceDrawing, listAssetVersions, restoreAssetVersion } from '../src/assets.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { exportFile, deserializeScene, saveWorkspace, loadWorkspace } from '../editor/js/project.js';

// Embedded PNG fixture; the browser owns bitmap production and decoding.
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZioAAAAASUVORK5CYII=';
const make = name => new Node(name);

test('painted image and its appearance survive export and autosave', () => {
  const root = make('World');
  const node = make('Sprite');
  root.addChild(node);
  const asset = importAsset(root, 'Painted', png);
  assert.deepEqual(listAssets(root), [asset]);
  assert.equal(assignAsset(root, node, asset.id), true);
  let raw;
  const storage = { setItem: (_, value) => { raw = value; }, getItem: () => raw };
  saveWorkspace('Art', root, storage);
  for (const source of [exportFile('Art', root), loadWorkspace(storage)]) {
    const restored = deserializeScene(source, make);
    assert.deepEqual(listAssets(restored), [asset]);
    assert.equal(restored.children[0].assetId, asset.id);
  }
});

test('painted and imported images share the renderer contain fit', () => {
  const root = make('World');
  const calls = [];
  // Stub decoding at the canvas seam, and inspect the real renderer calls.
  const ctx = { save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, clearRect() {},
    drawImage(image, ...bounds) { calls.push([image.src, ...bounds]); } };
  const canvas = { width: 80, height: 80, getContext: () => ctx,
    ownerDocument: { createElement: () => ({ complete: true, naturalWidth: 1, naturalHeight: 1 }) } };
  for (const name of ['Painted', 'Imported.png']) {
    const sprite = make(name);
    sprite.shape = { kind: 'rect', w: 40, h: 20, color: '#000000' };
    root.addChild(sprite);
    assert.equal(assignAsset(root, sprite, importAsset(root, name, png).id), true);
  }
  createRenderer2D(canvas).draw(root);
  assert.deepEqual(calls, [[png, -10, -10, 20, 20], [png, -10, -10, 20, 20]]);
});

test('asset catalog operations reject junk and keep painted IDs stable through rename', () => {
  const root = make('World');
  const node = make('Sprite');
  root.addChild(node);
  for (const bad of ['junk', 'data:image/png;base64,', 'data:image/png;base64,!!!', 'data:text/plain;base64,YQ==']) {
    assert.throws(() => importAsset(root, 'Invalid', bad));
  }
  assert.deepEqual(listAssets(root), []);
  const asset = importAsset(root, 'Draft', png);
  assert.equal(assignAsset(root, node, asset.id), true);
  assert.equal(renameAsset(root, asset.id, 'Final'), true);
  assert.deepEqual(listAssets(root), [{ ...asset, name: 'Final' }]);
  assert.equal(node.assetId, asset.id);
  assert.equal(removeAsset(root, asset.id), true);
  assert.deepEqual(listAssets(root), []);
  assert.equal(node.assetId, undefined);
});

/** Check drag geometry without a document or canvas. */
test('painter rectangle normalizes a reversed drag', () => {
  assert.deepEqual(drawingGeometry('Rectangle', { x: 14, y: 10 }, { x: 2, y: 4 }),
    { x: 2, y: 4, w: 12, h: 6 });
});

test('painter ellipse derives center and radii from opposite corners', () => {
  assert.deepEqual(drawingGeometry('Ellipse', { x: 14, y: 4 }, { x: 2, y: 10 }),
    { x: 8, y: 7, rx: 6, ry: 3 });
});

test('painter line preserves the start and end of a reversed drag', () => {
  assert.deepEqual(drawingGeometry('Line', { x: 14, y: 10 }, { x: 2, y: 4 }),
    { x: 14, y: 10, endX: 2, endY: 4 });
});

/** Model surface changes as marks so undo can be checked at the canvas seam. */
test('each committed painter shape adds one shared undo entry', () => {
  let marks = ['prior stroke'];
  const ctx = {
    canvas: { width: 64, height: 64 },
    getImageData: () => [...marks],
    putImageData: saved => { marks = [...saved]; },
    save() {}, restore() {}, beginPath() {}, ellipse() {}, moveTo() {}, lineTo() {},
    fillRect() { marks.push('Rectangle'); },
    fill() { marks.push('Ellipse'); },
    stroke() { marks.push('Line'); },
  };
  const history = drawingHistory(ctx);
  for (let i = 0; i < 7; i++) history.remember();
  for (const tool of ['Rectangle', 'Ellipse', 'Line']) {
    const before = history.capture();
    marks.push('preview');
    commitPainterShape(ctx, history, { tool, start: { x: 9, y: 8 }, before, color: '#fff', width: 4 }, { x: 1, y: 2 });
    assert.deepEqual(marks, ['prior stroke', tool]);
    assert.equal(history.length, 8);
    history.undo();
    assert.equal(history.length, 7);
    assert.deepEqual(marks, before);
  }
});

/** Model the bitmap seam without pretending to decode or encode actual pixels. */
test('draft seeding and stroke undo preserve the original asset on save', async () => {
  const root = make('World');
  const original = importAsset(root, 'Sketch', png);
  const before = JSON.stringify(root.assets[0]);
  const edited = 'data:image/png;base64,AAAA';
  let bitmap;
  const canvas = { toDataURL(type) { assert.equal(type, 'image/png'); return edited; } };
  const ctx = {
    canvas,
    drawImage(image, x, y) { assert.deepEqual([x, y], [0, 0]); bitmap = image.data; },
    getImageData() { return bitmap; },
    putImageData(value) { bitmap = value; },
    save() {}, restore() {}, fillRect() { bitmap = 'stroke'; },
  };
  const history = drawingHistory(ctx);
  history.remember('prior session');
  const draft = await openPainterDraft(ctx, history, original, async data => {
    assert.equal(data, png);
    return { naturalWidth: 128, naturalHeight: 128, data };
  });
  assert.deepEqual(draft, { size: 128, name: 'Sketch edit' });
  assert.deepEqual([canvas.width, canvas.height, bitmap, history.length], [128, 128, png, 0]);
  assert.deepEqual(listAssets(root), [original]);
  const drag = { tool: 'Rectangle', start: { x: 0, y: 0 }, color: 'red', before: history.capture() };
  commitPainterShape(ctx, history, drag, { x: 4, y: 4 });
  assert.equal(bitmap, 'stroke');
  assert.equal(history.length, 1);
  history.undo();
  assert.equal(bitmap, png);
  assert.equal(history.length, 0);
  commitPainterShape(ctx, history, drag, { x: 4, y: 4 });
  const copy = savePainterDraft(root, canvas, draft.name);
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.name, 'Sketch edit');
  assert.equal(copy.dataURL, edited);
  assert.equal(JSON.stringify(root.assets[0]), before);
  assert.deepEqual(listAssets(root), [original, copy]);
});

/** Reject unsupported formats and dimensions before touching the canvas. */
test('unsupported and corrupt draft images leave the session unchanged', async () => {
  const ctx = { canvas: { width: 64, height: 64 } };
  const history = drawingHistory(ctx);
  history.remember('previous stroke');
  await assert.rejects(openPainterDraft(ctx, history, { dataURL: 'data:image/jpeg;base64,AAAA' },
    () => assert.fail('Unsupported format must not decode')), /Choose a PNG/);
  await assert.rejects(openPainterDraft(ctx, history, { dataURL: png },
    async () => ({ naturalWidth: 64, naturalHeight: 128 })), /square PNG/);
  await assert.rejects(openPainterDraft(ctx, history, { dataURL: png },
    async () => { throw new Error('decode failed'); }), /decode failed/);
  assert.deepEqual(ctx.canvas, { width: 64, height: 64 });
  assert.equal(history.length, 1);
});

/**
 * Exercise saved drawing transactions without a DOM or bitmap decoder.
 * The canvas seam stores immutable data strings, exactly as project records do.
 * Real decoding and pointer controls are checked separately in the live editor.
 */
import { createHistory } from '../editor/js/workspace-tools.js';
import { serializeScene, validateProject } from '../editor/js/project.js';
import { readDrawing } from '../src/drawing.js';
const repaint = 'data:image/png;base64,AAAA';
function painterSession() {
  let bitmap = '';
  const canvas = { width: 64, height: 64, toDataURL: () => bitmap };
  const ctx = { canvas, drawImage(image) { bitmap = image.data; },
    getImageData: () => bitmap, putImageData(value) { bitmap = value; } };
  return { canvas, ctx, history: drawingHistory(ctx), paint(value) { bitmap = value; } };
}
async function reopen(session, asset) {
  return openPainterDraft(session.ctx, session.history, asset,
    async data => ({ naturalWidth: 64, naturalHeight: 64, data }));
}

test('reopened drawing overwrites one identity and existing renderer reads new pixels', async () => {
  const root = make('World'), node = make('Sprite');
  node.shape = { kind: 'rect', w: 20, h: 20, color: '#000000' };
  root.addChild(node);
  const original = importAsset(root, 'Drawing', png);
  assignAsset(root, node, original.id);
  const calls = [];
  const ctx = { save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, clearRect() {},
    drawImage(image) { calls.push(image.src); } };
  const renderer = createRenderer2D({ width: 64, height: 64, getContext: () => ctx,
    ownerDocument: { createElement: () => ({ complete: true, naturalWidth: 1, naturalHeight: 1 }) } });
  renderer.draw(root);
  const session = painterSession();
  await reopen(session, original);
  session.paint(repaint);
  const saved = savePainterDraft(root, session.canvas, original.name, original.id);
  assert.equal(saved.id, original.id);
  assert.equal(saved.name, original.name);
  assert.equal(root.assets.length, 1);
  assert.equal(node.assetId, original.id);
  renderer.draw(root);
  assert.deepEqual(calls, [png, repaint]);
});

test('save as copy preserves original bytes and uses unique edit names', async () => {
  const root = make('World'), original = importAsset(root, 'Drawing', png);
  const before = JSON.stringify(root.assets[0]);
  const session = painterSession();
  await reopen(session, original);
  session.paint(repaint);
  const copy = savePainterDraft(root, session.canvas, original.name, original.id, true);
  const another = savePainterDraft(root, session.canvas, original.name, original.id, true);
  assert.notEqual(copy.id, original.id);
  assert.notEqual(another.id, copy.id);
  assert.equal(copy.name, 'Drawing edit');
  assert.equal(another.name, 'Drawing edit 2');
  assert.equal(copy.dataURL, repaint);
  assert.equal(JSON.stringify(root.assets[0]), before);
});

test('discarding a reopened canvas leaves saved project bytes untouched', async () => {
  const root = make('World'), original = importAsset(root, 'Drawing', png);
  const before = exportFile('Art', root);
  for (const exit of ['cancel', 'close']) {
    const session = painterSession();
    await reopen(session, original);
    session.paint(repaint);
    // Both exits omit the explicit save boundary, never sharing a mutable bitmap.
    assert.equal(exportFile('Art', root), before, exit);
  }
});

test('in-place rename changes the same record and detached results cannot mutate it', () => {
  const root = make('World'), original = importAsset(root, 'Drawing', png);
  const saved = savePainterDraft(root, { toDataURL: () => repaint }, 'Renamed', original.id);
  assert.deepEqual(root.assets, [{ id: original.id, name: 'Renamed', dataURL: repaint, versions: [{ name: 'Drawing', dataURL: png }] }]);
  saved.name = 'Detached';
  assert.equal(root.assets[0].name, 'Renamed');
});

test('unsaved drafts still reopen with edit names and save new assets by default', async () => {
  const root = make('World'), session = painterSession();
  const controls = await reopen(session, { name: 'Unsaved', dataURL: png });
  assert.deepEqual(controls, { size: 64, name: 'Unsaved edit' });
  assert.equal(root.assets, undefined);
  const first = savePainterDraft(root, session.canvas, controls.name);
  const second = savePainterDraft(root, session.canvas, controls.name);
  assert.notEqual(first.id, second.id);
  assert.equal(root.assets.length, 2);
});

test('one repaint save is one workspace history step with full undo and redo', () => {
  const root = make('World'), original = importAsset(root, 'Drawing', png);
  const history = createHistory();
  const before = JSON.stringify(serializeScene(root, 'Art'));
  savePainterDraft(root, { toDataURL: () => repaint }, 'Renamed', original.id);
  const after = JSON.stringify(serializeScene(root, 'Art'));
  history.record(before, after);
  assert.equal(history.undo(), before);
  assert.equal(history.canUndo, false);
  assert.deepEqual(listAssets(deserializeScene(JSON.parse(before), make)), [original]);
  assert.equal(history.redo(), after);
  assert.equal(history.record(after, after), false);
});

test('repainted project roundtrips export and autosave with stable node references', () => {
  const root = make('World'), node = make('Sprite');
  root.addChild(node);
  const original = importAsset(root, 'Drawing', png);
  assignAsset(root, node, original.id);
  const updated = replaceAsset(root, original.id, repaint);
  let raw;
  const storage = { setItem(_, value) { raw = value; }, getItem: () => raw };
  saveWorkspace('Art', root, storage);
  for (const source of [exportFile('Art', root), loadWorkspace(storage)]) {
    const restored = deserializeScene(source, make);
    assert.deepEqual(listAssets(restored), [updated]);
    assert.equal(restored.children[0].assetId, original.id);
  }
});

test('legacy projects are unchanged by merely reading the asset catalog', () => {
  const root = make('World');
  const before = exportFile('Old', root);
  assert.deepEqual(listAssets(root), []);
  assert.equal(exportFile('Old', deserializeScene(before, make)), before);
  assert.equal(root.assets, undefined);
});

test('code API replacement matches painter save and rejects invalid edits atomically', () => {
  const a = make('World'), b = make('World');
  const original = importAsset(a, 'Drawing', png);
  importAsset(b, 'Drawing', png);
  assert.deepEqual(replaceAsset(a, original.id, repaint, 'Next'),
    savePainterDraft(b, { toDataURL: () => repaint }, 'Next', original.id));
  const before = JSON.stringify(a.assets);
  for (const [id, data, name] of [['missing', png, 'A'], [original.id, 'bad', 'A'],
    [original.id, png, ' ']]) {
    assert.throws(() => replaceAsset(a, id, data, name));
    assert.equal(JSON.stringify(a.assets), before);
  }
  assert.throws(() => savePainterDraft(a, { toDataURL: () => repaint }, 'A', 'missing'));
  assert.equal(JSON.stringify(a.assets), before);
});

/** Full snapshots intentionally trade storage for portable, reversible content. */
test('imported asset overwrite appends detached previous content before mutation',()=>{
  const root=make('World'),asset=importAsset(root,'Original',png),record=root.assets[0];
  assert.deepEqual(listAssetVersions(root,asset.id),[]);
  const updated=replaceAsset(root,asset.id,repaint,'New');
  assert.equal(root.assets[0],record);assert.equal(record.id,asset.id);
  assert.deepEqual(listAssetVersions(root,asset.id),[{name:'Original',dataURL:png}]);
  updated.versions[0].name='Leaked';const copy=listAssetVersions(root,asset.id);copy[0].name='Changed';
  assert.equal(record.versions[0].name,'Original');
});

for(const count of [1,2,9,10,11,25]) test('full snapshot cap drops oldest only '+count,()=>{
  const root=make('World'),asset=importAsset(root,'State 0',png);
  for(let i=1;i<=count;i++) replaceAsset(root,asset.id,i%2?repaint:png,'State '+i);
  const versions=listAssetVersions(root,asset.id);
  assert.equal(versions.length,Math.min(10,count));
  assert.deepEqual(versions.map(s=>s.name),Array.from({length:Math.min(10,count)},(_,i)=>'State '+(Math.max(0,count-10)+i)));
  assert.ok(versions.every(s=>!Object.hasOwn(s,'versions')&&!Object.hasOwn(s,'id')));
});

test('restore is non-destructive appends pre-restore state and preserves all references',()=>{
  const root=make('World'),node=make('Sprite');root.addChild(node);
  const asset=importAsset(root,'First',png);assignAsset(root,node,asset.id);
  node.rules=[{id:'birth',when:{kind:'worldStart'},then:{kind:'spawn',template:{name:'Copy',position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},children:[],behaviors:[],rules:[],tags:[],assetId:asset.id},cooldown:0}}];
  replaceAsset(root,asset.id,repaint,'Second');replaceAsset(root,asset.id,png,'Third');
  const record=root.assets[0],before=JSON.stringify(serializeScene(root)),history=createHistory();
  assert.equal(restoreAssetVersion(root,asset.id,0),true);
  assert.equal(root.assets[0],record);assert.equal(record.name,'First');
  assert.deepEqual(record.versions.map(s=>s.name),['First','Second','Third']);
  assert.equal(node.assetId,asset.id);assert.equal(node.rules[0].then.template.assetId,asset.id);
  const after=JSON.stringify(serializeScene(root));history.record(before,after);
  assert.equal(history.undo(),before);assert.equal(history.canUndo,false);assert.equal(history.redo(),after);
  assert.deepEqual(serializeScene(deserializeScene(after,make)),JSON.parse(after));
});

test('restoring the oldest entry at capacity clones it before the cap drops it',()=>{
  const root=make('World'),asset=importAsset(root,'First',png);
  for(let i=1;i<=10;i++)replaceAsset(root,asset.id,repaint,'State '+i);
  assert.equal(restoreAssetVersion(root,asset.id,0),true);
  assert.equal(root.assets[0].name,'First');
  assert.equal(root.assets[0].versions.length,10);assert.equal(root.assets[0].versions[0].name,'State 1');
  assert.equal(root.assets[0].versions.at(-1).name,'State 10');
});

test('layered drawings retain hidden layers and strokes through overwrite restore and codec',()=>{
  const root=make('World'),asset=importAsset(root,'Legacy',png),first=readDrawing(null);
  first.layers[0].name='Ink';first.layers[0].strokes=[{tool:'Brush',color:'#ff0000',width:8,points:[{x:20,y:30},{x:40,y:50}]}];
  first.layers.push({name:'Hidden',visible:false,strokes:[]});
  replaceDrawing(root,asset.id,first,repaint,'Layered');
  const second=structuredClone(first);second.layers[0].name='Changed';replaceDrawing(root,asset.id,second,png,'Repainted');
  first.layers[0].name='External';assert.equal(listAssetVersions(root,asset.id)[1].drawing.layers[0].name,'Ink');
  assert.equal(restoreAssetVersion(root,asset.id,1),true);
  assert.equal(root.assets[0].drawing.layers[0].name,'Ink');assert.equal(root.assets[0].drawing.layers[1].visible,false);
  assert.equal(root.assets[0].versions.at(-1).drawing.layers[0].name,'Changed');
  const saved=serializeScene(root);assert.deepEqual(serializeScene(deserializeScene(saved,make)),saved);
  assert.equal(restoreAssetVersion(root,asset.id,0),true);assert.equal(root.assets[0].drawing,undefined);
  assert.equal(root.assets[0].dataURL,png);
});

test('legacy assets gain no invented history on read or roundtrip',()=>{
  const root=make('World'),asset=importAsset(root,'Old',png),before=JSON.stringify(root.assets);
  listAssetVersions(root,asset.id);listAssets(root);const decoded=deserializeScene(exportFile('Art',root),make);
  assert.equal(JSON.stringify(root.assets),before);assert.deepEqual(decoded.assets,root.assets);
  assert.equal(Object.hasOwn(decoded.assets[0],'versions'),false);
});

for(const index of [-1,1,.5,NaN])test('invalid restore index is atomic '+index,()=>{
  const root=make('World'),asset=importAsset(root,'Old',png);replaceAsset(root,asset.id,repaint);
  const before=exportFile('Art',root);assert.equal(restoreAssetVersion(root,asset.id,index),false);assert.equal(exportFile('Art',root),before);
});

test('invalid overwrite never appends a historical state',()=>{
  const root=make('World'),asset=importAsset(root,'Old',png),before=exportFile('Art',root);
  assert.throws(()=>replaceAsset(root,asset.id,'bad'));assert.throws(()=>replaceDrawing(root,asset.id,{layers:[]},png));
  assert.equal(exportFile('Art',root),before);
});

test('history export is deterministic and detached for repeated restores',()=>{
  function replay(){const root=make('World'),asset=importAsset(root,'First',png);
    replaceAsset(root,asset.id,repaint,'Second');replaceAsset(root,asset.id,png,'Third');
    restoreAssetVersion(root,asset.id,0);restoreAssetVersion(root,asset.id,2);return exportFile('Art',root);}
  assert.equal(replay(),replay());
});

for(const history of [null,{},Array(11).fill({name:'Old',dataURL:png}),[{name:'Bad',dataURL:'url'}],[{name:'Nested',dataURL:png,versions:[]}],[{name:'Bad drawing',dataURL:png,drawing:{layers:[]}}]])
  test('malformed imported history is rejected '+JSON.stringify(history).slice(0,50),()=>{
    const root=make('World');importAsset(root,'Image',png);const project=serializeScene(root);project.assets[0].versions=history;
    assert.throws(()=>validateProject(project));
  });

test('signed retained pixels survive drafts undo publish catalog and project persistence',()=>{
 const stroke={tool:'Line',color:'#123456',width:1,points:[{x:-0,y:-0},{x:3,y:4}]};
 const drawing={width:8,height:8,layers:[{name:'Ink',visible:true,strokes:[stroke]}]};
 const session=createBrushSession(drawing);assert.deepEqual(session.drawing,drawing);
 const added={...stroke,points:[{x:2,y:-0}]};session.stroke(added);const after=session.drawing;
 assert.equal(session.undo(),true);assert.deepEqual(session.drawing,drawing);assert.equal(session.redo(),true);assert.deepEqual(session.end(),after);
 const root=make('World'),asset=importAsset(root,'Ink',png);
 const detached=replaceDrawing(root,asset.id,drawing,png);assert.deepEqual(detached.drawing,drawing);assert.deepEqual(listAssets(root)[0].drawing,drawing);
 const canvas={toDataURL:()=>png};publishDrawing(root.assets[0],after,canvas);
 assert.deepEqual(listAssets(root)[0].drawing,after);assert.deepEqual(listAssetVersions(root,asset.id).at(-1).drawing,drawing);
 let raw;const storage={setItem:(_,text)=>{raw=text;},getItem:()=>raw};saveWorkspace('Signed ink',root,storage);
 const saved=serializeScene(root,'Signed ink');
 for(const project of [loadWorkspace(storage),JSON.parse(exportFile('Signed ink',root))])assert.deepEqual(project,saved);
 const history=createHistory(),before=stringifyProjectData(saved);root.assets[0].drawing.layers[0].strokes[0].points[0].x=0;
 const next=stringifyProjectData(serializeScene(root,'Signed ink'));history.record(before,next);
 assert.equal(history.undo(),before);assert.equal(history.redo(),next);assert.notEqual(before,next);
});
