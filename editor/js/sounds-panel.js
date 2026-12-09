import { defineClip, defineSound, editSound, listSounds, nearestNote, noteToFrequency, removeSound, starterSounds, waveforms } from '../../src/sounds.js';

const errorListeners = new WeakMap();

/** Mount the recipe and clip workshop. All edits go through the headless catalog.
 * @param {HTMLElement} panel Container for sound controls and decode errors.
 * @param {object} options Project root and editor lifecycle callbacks.
 */
export function mountSoundsPanel(panel, { root, active, changed, preview, report }) {
  const doc = panel.ownerDocument;
  errorListeners.get(panel)?.abort();
  const listener = new AbortController();
  errorListeners.set(panel, listener);
  const node = (tag, text) => Object.assign(doc.createElement(tag), { textContent: text ?? '' });
  const button = (label, callback) => {
    const el = node('button', label);
    el.type = 'button';
    el.onclick = async () => {
      if (!active()) return;
      try { await callback(); } catch (error) { report(error.message); }
    };
    return el;
  };
  const status = node('output');
  status.setAttribute('aria-live', 'polite');
  doc.addEventListener('gkiln:clip-error', ({ detail }) => {
    if (listSounds(root).some(sound => sound.id === detail.id)) status.textContent = detail.message;
  }, { signal: listener.signal });
  function render() {
    const starters = starterSounds();
    const picker = node('select');
    picker.setAttribute('aria-label', 'Starter recipe');
    for (const [index, sound] of starters.entries()) picker.add(Object.assign(node('option', sound.name), { value: index }));
    const add = (recipe, name) => {
      defineSound(root, { ...recipe, id: crypto.randomUUID(), name });
      changed();
      render();
    };
    panel.replaceChildren(picker, button('Add starter', () => {
      const recipe = starters[picker.value];
      add(recipe, recipe.name);
    }), button('Create sound', () => add(starters[0], 'New sound')));
    const file = node('input');
    file.type = 'file';
    file.accept = 'audio/*,.wav,.mp3,.ogg,.m4a';
    file.setAttribute('aria-label', 'Import audio file');
    file.disabled = !active();
    file.onchange = async () => {
      const selected = file.files[0];
      if (!selected || !active()) return;
      file.value = '';
      try {
        // Keep the original file as project data, with no size cap or transcoding.
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('Could not read the audio file.'));
          reader.readAsDataURL(selected);
        });
        if (listener.signal.aborted || !active()) return;
        defineClip(root, { id: crypto.randomUUID(), name: selected.name, dataUrl, volume: 1 });
        changed();
        render();
      } catch (error) { report(error.message); }
    };
    panel.append(node('label', 'Import audio '), status);
    status.previousElementSibling.append(file);
    for (const sound of listSounds(root)) {
      const card = node('fieldset');
      const clip = sound.kind === 'clip';
      const kind = clip ? 'Clip' : 'Recipe';
      const legend = node('legend', kind + ': ' + sound.name);
      card.append(legend);
      const fields = {};
      for (const [key, title] of clip ? [['name', 'Name'], ['volume', 'Volume']] : [['name', 'Name'], ['waveform', 'Waveform'], ['frequency', 'Start frequency (Hz)'],
        ['endFrequency', 'End frequency (Hz, optional)'], ['duration', 'Duration (seconds)'],
        ['volume', 'Volume'], ['attack', 'Attack (seconds)'], ['release', 'Release (seconds)']]) {
        const label = node('label', title + ' ');
        const input = node(key === 'waveform' ? 'select' : 'input');
        if (key === 'waveform') for (const shape of waveforms) input.add(node('option', shape));
        else { input.type = key === 'name' ? 'text' : 'number'; input.step = 'any'; }
        input.value = sound[key] ?? '';
        fields[key] = input;
        label.append(input);
        card.append(label);
        if (key === 'frequency' || key === 'endFrequency') {
          const notes = node('select');
          notes.setAttribute('aria-label', key === 'frequency' ? 'Start note' : 'End note');
          notes.add(Object.assign(node('option', 'Choose note'), { value: '' }));
          // Mirror the recipe range without quantizing direct hertz edits.
          for (let octave = -4; octave <= 11; octave++) {
            for (const pitch of ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']) {
              const name = pitch + octave;
              const hz = noteToFrequency(name);
              if (hz >= 1 && hz <= 24000) notes.add(node('option', name));
            }
          }
          const readout = node('output');
          readout.setAttribute('aria-live', 'polite');
          const refresh = () => {
            const name = nearestNote(input.valueAsNumber);
            readout.textContent = name ? ' Nearest note: ' + name : ' No note';
          };
          notes.onchange = () => {
            if (!active() || !notes.value) return;
            input.value = noteToFrequency(notes.value);
            notes.value = '';
            refresh();
          };
          input.addEventListener('input', refresh);
          refresh();
          card.append(notes, readout);
        }
        card.append(node('br'));
      }
      // Submit the entire envelope together so interdependent times can be tuned.
      function apply() {
        const patch = Object.fromEntries(Object.entries(fields).map(([key, input]) => [key,
          key === 'name' || key === 'waveform' ? input.value : key === 'endFrequency' && input.value === '' ? null : input.valueAsNumber]));
        const result = editSound(root, sound.id, patch);
        legend.textContent = kind + ': ' + result.name;
        changed();
        return result;
      }
      card.append(button(clip ? 'Save clip' : 'Save recipe', apply), button('Preview', () => { status.textContent = ''; return preview(apply()); }),
        button('Remove sound', () => { removeSound(root, sound.id); changed(); render(); }));
      panel.append(card);
    }
  }
  render();
}
