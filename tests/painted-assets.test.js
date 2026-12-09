/** Verify that a painted PNG enters the same project and render pipeline as an import. */
import test from 'node:test';
import { drawingGeometry, drawingHistory, commitPainterShape, openPainterDraft, savePainterDraft } from '../editor/js/editor-ui.js';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { importAsset, listAssets, assignAsset, renameAsset, removeAsset } from '../src/assets.js';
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
