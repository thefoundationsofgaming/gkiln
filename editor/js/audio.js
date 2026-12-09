/**
 * Browser-only oscillator backend. Unlock from a user gesture before scheduling.
 * A single master gain controls all active voices without changing recipes.
 */
export function createAudio() {
  let context, master, muted = false;
  const voices = new Set();
  async function unlock() {
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(context.destination);
    }
    if (context.state !== 'running') await context.resume();
  }
  function schedule({ sound }) {
    if (context?.state !== 'running') return;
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
    stop() { for (const voice of voices) voice.stop(); },
    mute(value) { muted = !!value; if (master) master.gain.value = muted ? 0 : 1; } };
}
