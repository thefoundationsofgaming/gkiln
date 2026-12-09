import { playCameraSession, readPlaySettings, setPlayZoom } from '../../src/play-camera.js';

/**
 * Browser adapters for the shared play camera API. Inputs touch only the
 * disposable world. Project fields call the same state methods as scripts,
 * letting the editor's existing history and autosave boundary own persistence.
 */

/** Bind wheel and plus/minus for one play session.
 * @param {HTMLCanvasElement} canvas Viewport, wheel input stays over this area.
 * @param {object} world Disposable scene. @param {Function} paused Clock gate.
 * @returns {Function} Remove every listener on Stop.
 */
export function bindPlayZoom(canvas, world, paused = () => false) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  function change(direction) {
    setPlayZoom(world, playCameraSession(world).zoom * (direction > 0 ? 1.25 : 0.8));
  }
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!paused() && event.deltaY) change(event.deltaY < 0 ? 1 : -1);
  }, { ...options, passive: false, capture: true });
  window.addEventListener('keydown', event => {
    if (paused() || event.ctrlKey || event.metaKey || event.altKey
      || event.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (!['+', '=', '-'].includes(event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    change(event.key === '-' ? -1 : 1);
  }, { ...options, capture: true });
  return () => controller.abort();
}

/** Mount friendly project controls outside the selection inspector.
 * @param {HTMLElement} host Settings home. @param {object} state Editor API.
 * @returns {HTMLFieldSetElement} Parent can disable settings during play.
 */
export function mountPlaySettings(host, state) {
  host.querySelector('#play-settings')?.remove();
  const fieldset = document.createElement('fieldset');
  fieldset.id = 'play-settings';
  const legend = document.createElement('legend');
  legend.textContent = 'Play camera';
  fieldset.append(legend);
  const settings = readPlaySettings(state.root);
  for (const [key, title, step, min, max, method] of [
    ['cameraSmoothing', 'Catch-up seconds (0 locks on)', '0.1', '0', null, 'setCameraSmoothing'],
    ['defaultPlayZoom', 'Starting play zoom', '0.05', '0.25', '4', 'setDefaultPlayZoom'],
  ]) {
    const label = document.createElement('label');
    label.textContent = title;
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', step, min, value: settings[key] });
    input.id = 'play-' + key;
    if (max) input.max = max;
    label.htmlFor = input.id;
    input.addEventListener('change', () => {
      if (input.value !== '' && input.checkValidity()) state[method](Number(input.value));
      input.value = readPlaySettings(state.root)[key];
    });
    label.append(input);
    fieldset.append(label);
  }
  const help = document.createElement('p');
  help.textContent = 'Higher catch-up is lazier. Play zoom: wheel or + and -. Stop restores the project starting zoom.';
  fieldset.append(help);
  host.append(fieldset);
  return fieldset;
}
