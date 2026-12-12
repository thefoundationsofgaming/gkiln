/**
 * Catalog retirement visits every authored birth without changing coordinates.
 * These focused contracts supplement, never replace, mounted history acceptance.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { removeAsset } from '../src/assets.js';
import { stringifyProjectData } from '../src/project-json.js';

/** Build detached authored records with sequence and preset-owned births. */
function fixture() {
  const node = (id, assetId = 'removed') => ({ id, assetId,
    position: { x: -0, y: 17, z: -11 }, children: [], rules: [] });
  const leaf = node('leaf');
  const captured = node('captured');
  captured.children.push(node('other', 'retained'));
  captured.rules.push({ id: 'nested', then: { kind: 'sequence', actions: [
    { kind: 'spawn', template: leaf, x: -0, y: 3, z: -7 },
    { kind: 'changeColor', color: '#123456' },
  ] } });
  const root = node('root');
  root.assets = [{ id: 'removed', name: 'First' }, { id: 'retained', name: 'Second' }];
  root.children.push(node('child'));
  root.rules.push({ id: 'sequence', then: { kind: 'sequence', actions: [
    { kind: 'spawn', template: captured, x: 3, y: -0, z: 11 },
  ] } });
  root.sequencePresets = [{ id: 'birth', name: 'Birth', actions: [
    { kind: 'spawn', template: structuredClone(captured), x: -0, y: 5, z: -13 },
  ] }];
  return root;
}

/** Independently erase only catalog identity references in a detached graph. */
function expectedRemoval(root) {
  const expected = structuredClone(root);
  expected.assets = expected.assets.filter(a => a.id !== 'removed');
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (value.assetId === 'removed') delete value.assetId;
    for (const child of Object.values(value)) visit(child);
  }
  visit(expected);
  return expected;
}

test('asset removal clears recursive inline and preset birth appearances exactly', () => {
  const root = fixture(), expected = expectedRemoval(root);
  assert.equal(removeAsset(root, 'removed'), true);
  assert.equal(stringifyProjectData(root), stringifyProjectData(expected));
  assert.equal(Object.is(root.position.x, -0), true);
  assert.equal(Object.is(root.sequencePresets[0].actions[0].x, -0), true);
  assert.equal(root.rules[0].then.actions[0].template.children[0].assetId, 'retained');
});

test('missing catalog retirement leaves the entire authored graph unchanged', () => {
  const root = fixture(), before = stringifyProjectData(root);
  assert.equal(removeAsset(root, 'missing'), false);
  assert.equal(stringifyProjectData(root), before);
});

test('catalog retirement remains idempotent after recursive references are cleared', () => {
  const root = fixture();
  assert.equal(removeAsset(root, 'removed'), true);
  const before = stringifyProjectData(root);
  assert.equal(removeAsset(root, 'removed'), false);
  assert.equal(stringifyProjectData(root), before);
});
