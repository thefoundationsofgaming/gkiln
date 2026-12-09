/** Exercise the sound recipes without a browser or audio device. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { playSoundAction, runRules } from '../src/systems/rules.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { defineSound, editSound, listSounds, removeSound, starterSounds, validateSound } from '../src/sounds.js';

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

/** The audio double observes simulation time without loading Web Audio. */
test('touch sound cues obey the cooldown and carry a detached recipe', () => {
  const root = new Node('Scene');
  const wall = new Node('Wall');
  root.addChild(wall);
  const sound = defineSound(root, starterSounds()[0]);
  root.rules = [{ when: { kind: 'touch', target: 'anything' }, then: playSoundAction(sound.id) }];
  const cues = [];
  const schedule = cue => cues.push(cue);
  for (const [first, dt] of [[true, 0], [false, 0.25], [false, 0.25]]) {
    runRules(root, [[root, wall]], first, undefined, dt, schedule);
  }
  assert.deepEqual(cues, [{ sound, time: 0 }, { sound, time: 0.5 }]);
  assert.notEqual(cues[0].sound, root.sounds[0]);
});

test('code-authored key and start rules use the edited catalog', () => {
  const state = createEditorState();
  const { root } = state;
  const subject = new Node('Speaker');
  root.addChild(subject);
  const [starter] = starterSounds();
  defineSound(root, starter);
  const sound = editSound(root, starter.id, { frequency: 550, name: 'Edited' });
  assert.deepEqual(listSounds(root), [sound]);
  assert.throws(() => editSound(root, sound.id, { duration: -1 }), RangeError);
  assert.deepEqual(listSounds(root), [sound]);
  const then = playSoundAction(sound.id);
  assert.ok(state.addRule(subject, { id: 'start', when: { kind: 'worldStart' }, then }));
  assert.ok(state.addRule(subject, { id: 'key', when: { kind: 'key', mode: 'tapped', code: 'KeyK', label: 'K' }, then }));
  const cues = [];
  const schedule = cue => cues.push(cue);
  runRules(root, [], true, undefined, 0, schedule);
  runRules(root, [], false, { held: new Set(), taps: ['KeyK'] }, 0.25, schedule);
  assert.ok(removeSound(root, sound.id));
  runRules(root, [], false, { held: new Set(), taps: ['KeyK'] }, 0.25, schedule);
  assert.deepEqual(cues, [{ sound, time: 0 }, { sound, time: 0.25 }]);
});
