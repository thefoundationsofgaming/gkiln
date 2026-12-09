/**
 * Browser-only recipe and clip backend. Unlock from a user gesture before scheduling.
 * A single master gain controls all active voices without changing recipes.
 */
export function createAudio() {
  let context, master, muted = false;
  const voices = new Set();
  let generation = 0;
  async function unlock() {
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(context.destination);
    }
    if (context.state !== 'running') await context.resume();
  }
  /** Decode and schedule an embedded clip using the native browser decoder.
   * @param {{id:string, name:string, dataUrl:string, volume:number}} sound Catalog clip.
   * @returns {Promise<void>} Resolves after the clip starts or fails to decode.
   */
  async function scheduleClip(sound) {
    const pending = generation;
    let buffer;
    try {
      const response = await fetch(sound.dataUrl);
      if (pending !== generation) return;
      buffer = await context.decodeAudioData(await response.arrayBuffer());
    } catch {
      if (pending === generation) document.dispatchEvent(new CustomEvent('gkiln:clip-error', {
        detail: { id: sound.id, message: 'Could not decode ' + sound.name + '. This clip will not play.' },
      }));
      return;
    }
    // Decoding is asynchronous. Stop invalidates work begun in the old play session.
    if (pending !== generation || context.state !== 'running') return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = sound.volume;
    source.connect(gain);
    gain.connect(master);
    voices.add(source);
    source.onended = () => { voices.delete(source); source.disconnect(); gain.disconnect(); };
    source.start();
  }
  function schedule({ sound }) {
    if (context?.state !== 'running') return;
    if (sound.kind === 'clip') return scheduleClip(sound);
    const start = context.currentTime;
    const end = start + sound.duration;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = sound.waveform;
    oscillator.frequency.setValueAtTime(sound.frequency, start);
    if (sound.endFrequency !== undefined) oscillator.frequency.linearRampToValueAtTime(sound.endFrequency, end);
    envelope.gain.setValueAtTime(sound.attack ? 0 : sound.volume, start);
    if (sound.attack) envelope.gain.linearRampToValueAtTime(sound.volume, start + sound.attack);
    if (sound.release) {
      envelope.gain.setValueAtTime(sound.volume, end - sound.release);
      envelope.gain.linearRampToValueAtTime(0, end);
    }
    oscillator.connect(envelope);
    envelope.connect(master);
    voices.add(oscillator);
    // Disconnect the entire voice when its scheduled life is over.
    oscillator.onended = () => { voices.delete(oscillator); oscillator.disconnect(); envelope.disconnect(); };
    oscillator.start(start);
    oscillator.stop(end);
  }
  return { unlock, schedule,
    stop() { generation++; for (const voice of voices) voice.stop(); },
    mute(value) { muted = !!value; if (master) master.gain.value = muted ? 0 : 1; } };
}
