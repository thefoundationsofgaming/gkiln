/** Verify that a painted PNG enters the same project and render pipeline as an import. */
import test from 'node:test';
import { drawingGeometry, drawingHistory, commitPainterShape, openPainterDraft, savePainterDraft } from '../editor/js/editor-ui.js';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { importAsset, listAssets, assignAsset, renameAsset, removeAsset, replaceAsset } from '../src/assets.js';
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
import { serializeScene } from '../editor/js/project.js';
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
  assert.deepEqual(root.assets, [{ id: original.id, name: 'Renamed', dataURL: repaint }]);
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
