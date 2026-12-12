/**
 * Standalone player controller. One validated project, a real start gesture,
 * and the exact editor runtime modules. No authoring chrome or remote service.
 */
import { Node } from '../src/node.js';
import { createLoop } from '../src/loop.js';
import { stepPlay } from '../src/play-step.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { preparePlayerData } from '../src/player-data.js';
import { startInput, sampleInput, bindTouchInput } from '../src/input.js';
import { bindUIInput } from '../src/text-ui.js';
import { createKeyState, reduceKey } from '../src/key-state.js';
import { listVariables, getVariable } from '../src/variables.js';
import { deserializeScene, serializeScene } from '../editor/js/project.js';
import { createAudio } from '../editor/js/audio.js';
import { bindPlayZoom } from '../editor/js/play-camera-controls.js';
import { readSharedProject, unpackProject } from '../editor/js/sharing.js';

/** Prevent browser navigation for every drop, including a missed file target. */
export function preventDropNavigation(event) { event.preventDefault(); }

/** Arm only keys claimed by live rules, releasing held state on tab blur. */
function armKeys(win, world, setInput) {
  const controller = new AbortController(), options = { signal: controller.signal };
  const bound = (node, code) => node.rules?.some(({ when }) => when.kind === 'key' && when.code === code)
    || node.children.some(child => bound(child, code));
  win.addEventListener('keydown', event => {
    if (!event.code || !bound(world, event.code)) return;
    event.preventDefault();
    setInput(keys => reduceKey(keys, { type: 'press', code: event.code, repeat: event.repeat }));
  }, options);
  win.addEventListener('keyup', event => {
    if (event.code && bound(world, event.code)) event.preventDefault();
    setInput(keys => reduceKey(keys, { type: 'release', code: event.code }));
  }, options);
  win.addEventListener('blur', () => setInput(() => createKeyState()), options);
  return () => controller.abort();
}

/** Mount lifecycle with injectable browser adapters for deterministic CI tests.
 * @param {object} options DOM, window and runtime platform adapters.
 * @returns {object} File/hash loading, disposal and detached inspection.
 */
export function mountPlayer({ doc = document, win = window,
  rendererFactory = createRenderer2D, audio = createAudio(), loopFactory = createLoop,
  inputStart = startInput, inputSample = sampleInput, touchBind = bindTouchInput,
  uiBind = bindUIInput, zoomBind = bindPlayZoom, storage } = {}) {
  const controller = new AbortController(), signal = controller.signal;
  const find = id => doc.querySelector('#' + id);
  const canvas = find('viewport'), status = find('status'), title = find('game-name');
  const gate = find('gate'), surface = find('surface'), startButton = find('start');
  const fullscreen = find('fullscreen'), file = find('game-file');
  let project = null, world = null, loop = null, cleanup = [], generation = 0, loading = 0, steps = 0;
  const report = message => { status.textContent = message; };
  const on = (target, type, fn, options = {}) => target.addEventListener(type, fn, { ...options, signal });
  /** Stop retires every listener and pending audio unlock before exposing the gate. */
  function stop() {
    generation++; loop?.stop(); loop = null;
    for (const dispose of cleanup.splice(0)) dispose();
    audio.stop(); world = null; steps = 0;
    surface.hidden = true; gate.hidden = false;
    startButton.disabled = !project;
    fullscreen.disabled = true;
    report(project ? 'Ready. Choose Start game to play.' : 'Choose or drop one .gkiln game file, or open a play link.');
  }
  /** Validation is all-or-nothing. Failure retires any previous playable project. */
  async function load(read) {
    const ticket = ++loading; stop(); project = null; startButton.disabled = true; title.textContent = 'gKILN player';
    try {
      const next = await read();
      if (ticket !== loading) return;
      project = next; title.textContent = next.name; startButton.disabled = false;
      report('Ready. Choose Start game to play.');
    } catch (error) { if (ticket === loading) report(error.message); }
  }
  /** The file route reads the same complete JSON as the editor's export. */
  function loadFile(candidate) {
    return load(async () => {
      if (!candidate || !/\.gkiln$/i.test(candidate.name)) throw new Error('Choose one .gkiln game file.');
      return readSharedProject(await candidate.text());
    });
  }
  function loadHash(hash) { return load(() => unpackProject(hash)); }
  /** User interaction unlocks audio and arms input; no clock exists before it. */
  async function start() {
    if (!project || world) return;
    const ticket = ++generation; startButton.disabled = true;
    try {
      world = deserializeScene(project, name => new Node(name));
      const activeWorld = world, renderer = rendererFactory(canvas);
      let keys = createKeyState(), first = true;
      cleanup.push(inputStart(world), touchBind(canvas, world, () => !!loop),
        // UI joins the same consumable key snapshot as keyboard input.
        uiBind(canvas, world, () => !!loop, update => { keys = update(keys); }), armKeys(win, world, update => { keys = update(keys); }),
        zoomBind(canvas, world));
      // Both calls above and unlock begin in the actual click's gesture stack.
      try { await audio.unlock(); } catch { report('Audio unavailable. The game can still play.'); }
      if (ticket !== generation) return;
      loop = loopFactory({ fixedStep: 1 / 60,
        beforeUpdate() { inputSample(activeWorld); preparePlayerData(activeWorld, { ...(storage !== undefined && { storage }), report }); },
        update(dt) {
          keys = stepPlay(activeWorld, dt, { first, keys, schedule: audio.schedule,
            camera: (root, seconds) => renderer.updatePlay(root, seconds) });
          first = false; steps++;
        },
        draw() { renderer.drawPlay(activeWorld); },
      });
      gate.hidden = true; surface.hidden = false;
      fullscreen.disabled = !doc.fullscreenEnabled;
      report('Playing.'); canvas.focus(); loop.start();
    } catch (error) { stop(); report('Could not start this game: ' + error.message); }
  }
  on(startButton, 'click', start);
  on(find('return-start'), 'click', () => {
    if (doc.fullscreenElement) void doc.exitFullscreen().catch(() => report('Could not leave fullscreen.'));
    stop();
  });
  on(fullscreen, 'click', async () => {
    try {
      if (doc.fullscreenElement) await doc.exitFullscreen();
      else if (world) await surface.requestFullscreen();
    } catch { report('Could not change fullscreen mode.'); }
  });
  on(doc, 'fullscreenchange', () => { fullscreen.textContent = doc.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'; });
  on(file, 'change', () => { const candidate = file.files?.[0]; file.value = ''; if (candidate) void loadFile(candidate); });
  on(win, 'dragover', preventDropNavigation, { capture: true });
  on(win, 'drop', event => {
    preventDropNavigation(event);
    const files = event.dataTransfer?.files;
    if (files?.length !== 1) { void load(() => { throw new Error('Drop one .gkiln game file at a time.'); }); return; }
    void loadFile(files[0]);
  }, { capture: true });
  on(win, 'hashchange', () => { if (win.location.hash) void loadHash(win.location.hash); else { loading++; project = null; stop(); title.textContent = 'gKILN player'; } });
  stop();
  if (win.location.hash) void loadHash(win.location.hash);
  return { loadFile, loadHash, stop,
    dispose() { loading++; stop(); controller.abort(); },
    inspect() { return { name: project?.name ?? null, playing: !!loop, steps,
      project: world ? serializeScene(world, project.name) : project,
      variables: world ? listVariables(world).map(entry => ({ name: entry.name, value: getVariable(world, entry.name) })) : [] }; },
  };
}
