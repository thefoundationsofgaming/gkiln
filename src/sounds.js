/**
 * Serializable sound recipes shared by the editor and headless engine.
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

/** Make independent starter recipes rather than sharing mutable project data. */
export function starterSounds() {
  return [
    ['Soft tone', 'sine', 440, null, 0.35, 0.25, 0.03, 0.12],
    ['Blip', 'square', 700, null, 0.08, 0.12, 0.005, 0.025],
    ['Low thud', 'sine', 110, 42, 0.18, 0.35, 0.005, 0.14],
    ['Short sweep', 'triangle', 220, 880, 0.23, 0.22, 0.01, 0.07],
  ].map(([name, waveform, frequency, endFrequency, duration, volume, attack, release], index) => ({
    id: 'starter-' + (index + 1), name,
    ...validateSound({ waveform, frequency, endFrequency, duration, volume, attack, release }),
  }));
}

/** Copy the root sound catalog without exposing mutable project records. */
export function listSounds(root) {
  return (root.sounds ?? []).map(sound => ({ ...sound }));
}

/** Validate and insert a named recipe with a stable caller-supplied ID. */
export function defineSound(root, { id, name, ...recipe }) {
  if (typeof id !== 'string' || !id.trim() || typeof name !== 'string' || !name.trim()) {
    throw new TypeError('A sound needs an ID and a name');
  }
  if (listSounds(root).some(sound => sound.id === id)) throw new Error('Duplicate sound ID');
  const sound = { id, name, ...validateSound(recipe) };
  (root.sounds ??= []).push(sound);
  return { ...sound };
}

/** Apply a partial edit atomically, keeping rule references stable. */
export function editSound(root, id, patch) {
  const index = root.sounds?.findIndex(sound => sound.id === id) ?? -1;
  if (index < 0) throw new Error('Unknown sound ID');
  const { name, ...recipe } = { ...root.sounds[index], ...patch };
  if (typeof name !== 'string' || !name.trim()) throw new TypeError('A sound needs a name');
  const sound = { id, name, ...validateSound(recipe) };
  root.sounds[index] = sound;
  return { ...sound };
}

/** Remove a recipe. Existing rules targeting its ID will be silent. */
export function removeSound(root, id) {
  const index = root.sounds?.findIndex(sound => sound.id === id) ?? -1;
  if (index < 0) return false;
  root.sounds.splice(index, 1);
  return true;
}
