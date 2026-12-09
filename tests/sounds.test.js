/** Exercise the sound recipes without a browser or audio device. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { playSoundAction, runRules } from '../src/systems/rules.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { defineClip, listClips, removeClip, validateClip, defineSound, editSound, listSounds, nearestNote, noteToFrequency, removeSound, starterSounds, validateSound } from '../src/sounds.js';

import { deserializeScene, serializeScene } from '../editor/js/project.js';

test('starter sound recipes survive a JSON round trip', () => {
  const sounds = starterSounds();
  const restored = JSON.parse(JSON.stringify(sounds));
  assert.deepEqual(restored, sounds);
  for (const { id, name, kind, ...recipe } of restored) {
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

/** Check pitch math without rounding values stored in recipes. */
test('note names convert to equal-tempered hertz', () => {
  assert.equal(noteToFrequency('A4'), 440);
  assert.ok(Math.abs(noteToFrequency('C5') - 523.25) < 0.01);
  assert.equal(noteToFrequency('A5'), 2 * noteToFrequency('A4'));
  assert.ok(Math.abs(noteToFrequency('F#4') - 369.99) < 0.01);
  assert.throws(() => noteToFrequency('H4'), RangeError);
});

test('nearest note uses semitone distance and handles empty input', () => {
  assert.equal(nearestNote(523.25), 'C5');
  assert.equal(nearestNote(450), 'A4');
  assert.equal(nearestNote(455), 'A#4');
  assert.equal(nearestNote(30), 'B0');
  assert.equal(nearestNote(NaN), null);
});

/** Put each new starter through the same catalog and project path as a custom sound. */
test('game event starters validate and round trip through project data', () => {
  const root = new Node('Scene');
  const names = ['Coin pickup', 'Jump', 'Hit', 'Laser', 'Success chime'];
  const starters = starterSounds().filter(sound => names.includes(sound.name));
  assert.deepEqual(starters.map(sound => sound.name), names);
  for (const { id, name, kind, ...recipe } of starters) {
    assert.deepEqual(validateSound(recipe), recipe);
    assert.deepEqual(defineSound(root, { id, name, ...recipe }), { id, name, kind, ...recipe });
  }
  assert.deepEqual(listSounds(root), starters);
  const restored = deserializeScene(serializeScene(root), name => new Node(name));
  assert.deepEqual(listSounds(restored), starters);
});

/** Verify the shared clip catalog and cue path without invoking a decoder. */
test('clip API validates, edits, cues and removes a stable sound ID', () => {
  const state = createEditorState();
  const { root } = state;
  const subject = new Node('Speaker');
  root.addChild(subject);
  const record = { id: 'clip-one', name: 'Imported', dataUrl: 'data:audio/wav;base64,UklGRg==', volume: 0.35 };
  assert.throws(() => validateClip({ ...record, name: ' ' }), TypeError);
  assert.throws(() => validateClip({ ...record, dataUrl: 'https://example.invalid/audio' }), TypeError);
  assert.throws(() => validateClip({ ...record, volume: 2 }), RangeError);
  assert.deepEqual(defineClip(root, record), { ...record, kind: 'clip' });
  assert.throws(() => defineSound(root, { ...starterSounds()[0], id: record.id }), /Duplicate/);
  const clip = editSound(root, record.id, { name: 'Renamed' });
  assert.deepEqual(listClips(root), [{ ...record, name: 'Renamed', kind: 'clip' }]);
  assert.ok(state.addRule(subject, { id: 'key', when: { kind: 'key', mode: 'tapped', code: 'KeyK', label: 'K' }, then: playSoundAction(clip.id) }));
  const cues = [];
  const tapped = { held: new Set(), taps: ['KeyK'] };
  runRules(root, [], true, tapped, 0, cue => cues.push(cue));
  assert.deepEqual(cues, [{ sound: clip, time: 0 }]);
  assert.notEqual(cues[0].sound, root.sounds[0]);
  assert.equal(removeClip(root, clip.id), true);
  assert.deepEqual(listClips(root), []);
  runRules(root, [], false, tapped, 1, cue => cues.push(cue));
  assert.equal(cues.length, 1);
});
