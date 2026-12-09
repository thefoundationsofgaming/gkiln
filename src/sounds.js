/**
 * Serializable sound recipes and clips shared by the editor and headless engine.
 * Frequencies are in hertz, times are in seconds, and volume is linear.
 * Validation returns a detached recipe suitable for project storage.
 */
export const waveforms = Object.freeze(['sine', 'square', 'triangle', 'sawtooth']);

export function validateSound(recipe) {
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) {
    throw new TypeError('Expected a sound recipe');
  }
  const { waveform, frequency, endFrequency, duration, volume, attack, release } = recipe;
  if (!waveforms.includes(waveform)) throw new RangeError('Invalid waveform');
  const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  if (!within(frequency, 1, 24000) ||
      (endFrequency != null && !within(endFrequency, 1, 24000))) {
    throw new RangeError('Invalid sound frequency');
  }
  if (!within(duration, 0.001, 60) || !within(volume, 0, 1) ||
      !within(attack, 0, duration) || !within(release, 0, duration) ||
      attack + release > duration) {
    throw new RangeError('Invalid sound duration, volume, or envelope');
  }
  // Keep an omitted sweep endpoint absent when the recipe is serialized.
  return { waveform, frequency, ...(endFrequency == null ? {} : { endFrequency }),
    duration, volume, attack, release };
}

const pitchNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Convert a sharp-spelled note and signed octave to equal-tempered hertz.
 * @param {string} note Scientific pitch notation, such as C#5.
 * @returns {number} Frequency relative to A4 at 440 Hz.
 */
export function noteToFrequency(note) {
  const match = typeof note === 'string' && /^([A-G]#?)(-?\d+)$/.exec(note.trim().toUpperCase());
  const pitch = match ? pitchNames.indexOf(match[1]) : -1;
  if (pitch < 0) throw new RangeError('Invalid note name');
  const hz = 440 * 2 ** ((12 * (Number(match[2]) - 4) + pitch - 9) / 12);
  if (!Number.isFinite(hz) || hz <= 0) throw new RangeError('Note octave out of range');
  return hz;
}

/** Find the nearest equal-tempered pitch by distance in semitones.
 * @param {number} hz Positive frequency in hertz.
 * @returns {string|null} Sharp-spelled note, or null for invalid input.
 */
export function nearestNote(hz) {
  if (!Number.isFinite(hz) || hz <= 0) return null;
  const step = Math.round(12 * (Math.log2(hz) - Math.log2(440))) + 9;
  return pitchNames[((step % 12) + 12) % 12] + (4 + Math.floor(step / 12));
}

/** Make independent starter recipes rather than sharing mutable project data. */
export function starterSounds() {
  return [
    ['Soft tone', 'sine', 440, null, 0.35, 0.25, 0.03, 0.12],
    ['Blip', 'square', 700, null, 0.08, 0.12, 0.005, 0.025],
    ['Low thud', 'sine', 110, 42, 0.18, 0.35, 0.005, 0.14],
    ['Short sweep', 'triangle', 220, 880, 0.23, 0.22, 0.01, 0.07],
    // A recipe has one envelope, so the coin uses a short rising sweep, not two blips.
    ['Coin pickup', 'square', noteToFrequency('B5'), noteToFrequency('E6'), 0.10, 0.12, 0.003, 0.045],
    ['Jump', 'triangle', noteToFrequency('C4'), noteToFrequency('G5'), 0.16, 0.20, 0.005, 0.05],
    ['Hit', 'triangle', noteToFrequency('G2'), noteToFrequency('C2'), 0.075, 0.30, 0.002, 0.025],
    ['Laser', 'sawtooth', noteToFrequency('E6'), noteToFrequency('A2'), 0.14, 0.10, 0.002, 0.04],
    ['Success chime', 'sine', noteToFrequency('C5'), noteToFrequency('G5'), 0.32, 0.23, 0.02, 0.17],
  ].map(([name, waveform, frequency, endFrequency, duration, volume, attack, release], index) => ({
    id: 'starter-' + (index + 1), name, kind: 'recipe',
    ...validateSound({ waveform, frequency, endFrequency, duration, volume, attack, release }),
  }));
}

/** Copy the root sound catalog without exposing mutable project records. */
export function listSounds(root) {
  return (root.sounds ?? []).map(sound => ({ ...sound }));
}

/** Validate embedded audio without decoding it or changing its bytes.
 * @param {{name:string, dataUrl:string, volume:number}} clip Clip data.
 * @returns {{kind:string, name:string, dataUrl:string, volume:number}} A detached clip.
 */
export function validateClip({ name, dataUrl, volume }) {
  if (typeof name !== 'string' || !name.trim()) throw new TypeError('A clip needs a name');
  // Check the data URL envelope only. The browser decides whether it can decode the payload.
  const comma = typeof dataUrl === 'string' ? dataUrl.indexOf(',') : -1;
  if (comma < 0 || comma === dataUrl.length - 1 ||
      !/^data:(?:audio\/[\w.+-]+|application\/octet-stream)?(?:;[^,\s]+)*$/i.test(dataUrl.slice(0, comma))) {
    throw new TypeError('A clip needs an audio data URL');
  }
  if (!Number.isFinite(volume) || volume < 0 || volume > 1) throw new RangeError('Invalid clip volume');
  return { kind: 'clip', name, dataUrl, volume };
}

/** List only the clips in the shared catalog, as detached records. */
export function listClips(root) {
  return listSounds(root).filter(sound => sound.kind === 'clip');
}

/** Insert a clip using the same ID namespace and validation as recipes. */
export function defineClip(root, clip) {
  return defineSound(root, { ...clip, kind: 'clip' });
}

/** Remove a clip without removing recipes with an accidentally supplied ID. */
export function removeClip(root, id) {
  return root.sounds?.some(sound => sound.id === id && sound.kind === 'clip')
    ? removeSound(root, id) : false;
}

/** Validate and insert a named sound with a stable caller-supplied ID. */
export function defineSound(root, { id, name, ...recipe }) {
  if (typeof id !== 'string' || !id.trim() || typeof name !== 'string' || !name.trim()) {
    throw new TypeError('A sound needs an ID and a name');
  }
  if (listSounds(root).some(sound => sound.id === id)) throw new Error('Duplicate sound ID');
  const sound = recipe.kind === 'clip'
    ? { id, ...validateClip({ name, ...recipe }) }
    : { id, name, kind: 'recipe', ...validateSound(recipe) };
  (root.sounds ??= []).push(sound);
  return { ...sound };
}

/** Apply a partial edit atomically, keeping rule references stable. */
export function editSound(root, id, patch) {
  const index = root.sounds?.findIndex(sound => sound.id === id) ?? -1;
  if (index < 0) throw new Error('Unknown sound ID');
  const { name, ...recipe } = { ...root.sounds[index], ...patch };
  if (typeof name !== 'string' || !name.trim()) throw new TypeError('A sound needs a name');
  // Keep the entry kind stable, just like its ID.
  const sound = root.sounds[index].kind === 'clip'
    ? { id, ...validateClip({ name, ...recipe }) }
    : { id, name, kind: 'recipe', ...validateSound(recipe) };
  root.sounds[index] = sound;
  return { ...sound };
}

/** Remove a sound. Existing rules targeting its ID will be silent. */
export function removeSound(root, id) {
  const index = root.sounds?.findIndex(sound => sound.id === id) ?? -1;
  if (index < 0) return false;
  root.sounds.splice(index, 1);
  return true;
}
