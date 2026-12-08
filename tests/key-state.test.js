import test from 'node:test';
import assert from 'node:assert/strict';
import { createKeyState, reduceKey, consumeTaps } from '../src/key-state.js';

/** Feed physical transitions without browser globals. */
test('key state: held codes are added and removed without mutating prior state', () => {
  const empty = createKeyState();
  const down = reduceKey(empty, { type: 'press', code: 'FutureKeyboardCode' });
  const up = reduceKey(down, { type: 'release', code: 'FutureKeyboardCode' });
  assert.deepEqual([...empty.held], []);
  assert.deepEqual([...down.held], ['FutureKeyboardCode']);
  assert.deepEqual([...up.held], []);
  assert.deepEqual(up.taps, ['FutureKeyboardCode']);
});

test('key state: taps are consumed per frame and repeat does not add taps', () => {
  const press = { type: 'press', code: 'Space' };
  let state = reduceKey(createKeyState(), press);
  assert.equal(reduceKey(state, press), state);
  assert.equal(reduceKey(state, { ...press, repeat: true }), state);
  assert.deepEqual(state.taps, ['Space']);
  state = consumeTaps(state);
  assert.deepEqual(state.taps, []);
  assert.equal(state.held.has('Space'), true);
  assert.equal(consumeTaps(state), state);
  state = reduceKey(state, { ...press, type: 'release' });
  assert.equal(reduceKey(state, { ...press, repeat: true }), state);
  assert.deepEqual(reduceKey(state, press).taps, ['Space']);
});
