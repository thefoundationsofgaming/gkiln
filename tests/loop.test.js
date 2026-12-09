/**
 * gKILN walking skeleton, pre-canon. The founding scene model ruling
 * may reshape or replace this module. Nothing here is canon.
 * Exercise the clock with a manually delivered frame, never browser APIs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { update as move } from '../src/systems/movement.js';
import { collectTouches } from '../src/systems/collision.js';
import { runRules } from '../src/systems/rules.js';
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

/** Drive the production clock without wall time or a browser.
 * @param {Function} update Simulation passes for a delivered frame.
 * @param {Function} draw Render pass for a delivered frame.
 */
function manualLoop(update, draw) {
  let pending;
  const loop = createLoop({ update, draw,
    requestFrame(callback) { pending = callback; return callback; },
    cancelFrame() { pending = undefined; },
  });
  return { loop, pending: () => pending, tick(now) {
    const frame = pending;
    assert.ok(frame);
    pending = undefined;
    frame(now);
  } };
}

test('pause skips every pass and resumes the same Wander trajectory without wall time', () => {
  const world = new Node();
  const wander = new Node();
  world.addChild(wander);
  wander.behaviors = { wander: { kind: 'wander', speed: 20, turn: 1 } };
  const control = new Node();
  control.behaviors = structuredClone(wander.behaviors);
  let elapsed = 0, draws = 0, updates = 0;
  const clock = manualLoop(dt => {
    updates++;
    elapsed += dt;
    move(world, dt);
    runRules(world, collectTouches(world), false, undefined, dt);
  }, () => draws++);
  clock.loop.start();
  clock.tick(1000);
  clock.tick(1250);
  move(control, 0.25);
  clock.loop.pause();
  assert.equal(clock.loop.isPaused(), true);
  clock.tick(9000);
  clock.tick(15000);
  assert.equal(updates, 2);
  assert.equal(draws, 2);
  assert.equal(elapsed, 0.25);
  assert.deepEqual(wander.transform.position, control.transform.position);
  clock.loop.resume();
  assert.equal(clock.loop.isPaused(), false);
  clock.tick(16000);
  clock.tick(16250);
  move(control, 0.25);
  assert.equal(elapsed, 0.5);
  assert.deepEqual(wander.transform.position, control.transform.position);
});

test('touch rule waits for its remaining cooldown in simulation time after resume', () => {
  const world = new Node();
  const source = new Node();
  const other = new Node();
  world.addChild(source);
  world.addChild(other);
  source.shape = { kind: 'circle', r: 10 };
  other.shape = { kind: 'circle', r: 10 };
  world.sounds = [{ id: 'beep' }];
  source.rules = [{ when: { kind: 'touch', target: 'anything' },
    then: { kind: 'playSound', soundId: 'beep', cooldown: 500 } }];
  const cues = [];
  const clock = manualLoop(dt => runRules(world, collectTouches(world), false,
    undefined, dt, cue => cues.push(cue.time)), () => {});
  clock.loop.start();
  clock.tick(1000);
  clock.tick(1250);
  clock.loop.pause();
  clock.tick(9000);
  assert.deepEqual(cues, [0]);
  clock.loop.resume();
  clock.tick(10000);
  assert.deepEqual(cues, [0]);
  clock.tick(10250);
  assert.deepEqual(cues, [0, 0.5]);
});

test('stopping while paused cancels the session and a new start is not paused', () => {
  const elapsed = [];
  const clock = manualLoop(dt => elapsed.push(dt), () => {});
  clock.loop.start();
  clock.tick(1000);
  clock.loop.pause();
  const stale = clock.pending();
  clock.loop.stop();
  assert.equal(clock.pending(), undefined);
  assert.equal(clock.loop.isPaused(), false);
  clock.loop.start();
  stale(8000);
  clock.tick(9000);
  assert.deepEqual(elapsed, [0, 0]);
});
