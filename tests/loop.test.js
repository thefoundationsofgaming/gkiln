/**
 * gKILN walking skeleton, pre-canon. The founding scene model ruling
 * may reshape or replace this module. Nothing here is canon.
 * Exercise the clock with a manually delivered frame, never browser APIs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoop } from '../src/loop.js';

test('updates before drawing, uses seconds and resets its clock on restart', () => {
  const events = [];
  const pending = new Map();
  let next = 0;
  const loop = createLoop({
    update: dt => events.push(['update', dt]),
    draw: dt => events.push(['draw', dt]),
    requestFrame(callback) { pending.set(++next, callback); return next; },
    cancelFrame(id) { pending.delete(id); },
  });
  function tick(now) {
    assert.equal(pending.size, 1);
    const [[id, callback]] = pending;
    // A delivered frame is no longer pending, just like in the browser.
    pending.delete(id);
    callback(now);
  }
  loop.start();
  loop.start();
  tick(1000);
  tick(1020);
  tick(1019);
  loop.stop();
  assert.equal(pending.size, 0);
  loop.start();
  tick(9000);
  loop.stop();
  assert.deepEqual(events, [
    ['update', 0], ['draw', 0], ['update', 0.02], ['draw', 0.02],
    ['update', 0], ['draw', 0], ['update', 0], ['draw', 0],
  ]);
});
