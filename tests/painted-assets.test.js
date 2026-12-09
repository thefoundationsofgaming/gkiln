/** Verify that a painted PNG enters the same project and render pipeline as an import. */
import test from 'node:test';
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
