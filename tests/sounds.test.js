/** Exercise the sound recipes without a browser or audio device. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { starterSounds, validateSound } from '../src/sounds.js';

test('starter sound recipes survive a JSON round trip', () => {
  const sounds = starterSounds();
  const restored = JSON.parse(JSON.stringify(sounds));
  assert.deepEqual(restored, sounds);
  for (const { id, name, ...recipe } of restored) {
    assert.deepEqual(validateSound(recipe), recipe);
  }
  assert.notStrictEqual(sounds[0], starterSounds()[0]);
});

test('sound recipes reject invalid oscillators and envelopes', () => {
  const [recipe] = starterSounds();
  for (const edit of [{ waveform: 'noise' }, { frequency: NaN },
    { endFrequency: -1 }, { duration: 0 }, { volume: 2 },
    { attack: -1 }, { release: recipe.duration }]) {
    assert.throws(() => validateSound({ ...recipe, ...edit }), RangeError);
  }
});
