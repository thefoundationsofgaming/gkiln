/**
 * Absolute magnetic placement must not retain the previous candidate's rounding.
 * Mounted pointer cases separately compare complete graphs through live parents.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorState } from '../editor/js/editor-state.js';
import { snapNodePlacement } from '../editor/js/workspace-tools.js';
import { stringifyProjectData } from '../src/project-json.js';

for (const gridType of ['square', 'isometric'])
test('absolute magnetic candidates repeat exactly on '+gridType+' grids', () => {
  const state = createEditorState();
  state.setEditorSettings({ snapEnabled: false });
  const parent = state.addNode('rect', { x: 437, y: 319 });
  parent.transform.rotation.y = .63;
  parent.transform.scale = { x: -.75, y: 3, z: .78 };
  const node = state.addNode('rect', { x: 20, y: 10 }, parent);
  node.transform.rotation.y = -.3;
  node.transform.scale = { x: -.8, y: 1, z: 1.2 };
  node.transform.position.y = -0;
  const target = state.addNode('rect', { x: 243, y: 164 });
  state.setEditorSettings({ snapEnabled: true, gridType, gridSize: 7.5, nodeSnapThreshold: 1000 });
  const targetBefore = stringifyProjectData(target.transform);
  for (const point of [{x:-38.29688167020351,y:19.54117920388156},
    {x:Math.PI,y:-Math.E},{x:137.125,y:-319.375},{x:-.0000001,y:17.25}]) {
    const options = { excludedRoots: [node] };
    const first = snapNodePlacement(state.root, node, point, options);
    assert.ok(first.guides.length > 0);
    for (let sample = 0; sample < 5; sample++) {
      // Only the caller commits an accepted candidate. Each repeat requests the
      // same absolute local origin, not an accumulated translation.
      node.transform.position.x = first.position.x;
      node.transform.position.z = -first.position.y;
      const next = snapNodePlacement(state.root, node, point, options);
      assert.equal(stringifyProjectData(next), stringifyProjectData(first));
      assert.equal(Object.is(node.transform.position.y, -0), true);
    }
  }
  assert.equal(stringifyProjectData(target.transform), targetBefore);
});
