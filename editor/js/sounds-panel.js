import { defineSound, editSound, listSounds, nearestNote, noteToFrequency, removeSound, starterSounds, waveforms } from '../../src/sounds.js';

/** Render the recipe workshop. Every mutation uses the headless sound catalog. */
export function mountSoundsPanel(panel, { root, active, changed, preview, report }) {
  const doc = panel.ownerDocument;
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
    for (const sound of listSounds(root)) {
      const card = node('fieldset');
      const legend = node('legend', sound.name);
      card.append(legend);
      const fields = {};
      for (const [key, title] of [['name', 'Name'], ['waveform', 'Waveform'], ['frequency', 'Start frequency (Hz)'],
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
        legend.textContent = result.name;
        changed();
        return result;
      }
      card.append(button('Save recipe', apply), button('Preview', () => preview(apply())),
        button('Remove sound', () => { removeSound(root, sound.id); changed(); render(); }));
      panel.append(card);
    }
  }
  render();
}
