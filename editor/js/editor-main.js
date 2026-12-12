import { stringifyProjectData } from '../../src/project-json.js';
import { readCameraConfig } from '../../src/play-camera.js';
import { stepPlay } from '../../src/play-step.js';
import { mountShareDialog } from './share-dialog.js';
import { startInput, sampleInput, readInput, bindTouchInput } from '../../src/input.js';
import { getVariable } from '../../src/variables.js';
import { preparePlayerData, playerSlotCount, clearPlayerData } from '../../src/player-data.js';
import { mountTiles } from './tiles-panel.js';
import { mountAnimations } from './animations-panel.js';
import { updateAnimations } from '../../src/animation.js';
import { bindUIInput } from '../../src/text-ui.js';
import { createShellSession, mountShell } from './editor-shell.js';
import { readSleepState, readSleepWork } from '../../src/sleep.js';
import { mountJointsPanel } from './joints-panel.js';
import { bindPlayZoom, mountPlaySettings } from './play-camera-controls.js';
/**
 * Start the editor with the same renderer and clock as the walking skeleton.
 * Editing happens through the state API. The play clock only advances a copy.
 * Play frame order: 1. Movement. 2. Collision. 3. Rules and destroy sweep. 4. Animation. 5. Camera. 6. Render.
 * Every simulation pass shares the fixed 1/60 second step; drawing never advances it.
 * In-place pause gates the shared clock and clears only play input.
 * Edit frames only render the scene and selection overlay.
 */
import { createAudio } from './audio.js';
import { mountSoundsPanel } from './sounds-panel.js';
import { createRenderer2D } from '../../src/renderer2d.js';
import { update as movePreview, readQueueState } from '../../src/systems/movement.js';
import { collectTouches } from '../../src/systems/collision.js';
import { runRules } from '../../src/systems/rules.js';
import { createKeyState, reduceKey, consumeTaps } from '../../src/key-state.js';
import { createLoop } from '../../src/loop.js';
import { createEditorState } from './editor-state.js';
import { createHistory } from './workspace-tools.js';
import { createEditorUI, mountQueueInspector } from './editor-ui.js';

import { Node } from '../../src/node.js';
import { deserializeScene, serializeScene, exportFile, loadWorkspace, saveWorkspace, validateProject } from './project.js';

const makeNode = name => new Node(name);
const nameInput = document.querySelector('#project-name');
const fileInput = document.querySelector('#project-file');
const playButton = document.querySelector('#play-toggle');
const projectControls = document.querySelector('.project-controls');
const status = document.querySelector('#project-status');
// Shell preferences and the message ring survive model replacement, not reload.
const shellSession = createShellSession();
let shell;
const report = message => {
  shell?.message(message);
  if (status) status.textContent = message;
  else console.warn(message);
};
const audio = createAudio();
const muteButton = document.querySelector('#master-mute');
muteButton?.addEventListener('click', () => {
  const muted = muteButton.getAttribute('aria-pressed') !== 'true';
  audio.mute(muted);
  muteButton.setAttribute('aria-pressed', String(muted));
});
let audioPending = false;
let projectName = 'untitled';
let state, ui, renderer, ctx, bindings, surface;
let preview = null;
let queueInspector;
let jointPanel;
let tilesPanel;
let keys = createKeyState();
let stopInput, disarmTouch;
const padReadout=document.createElement('output');
padReadout.id='gamepad-readout';padReadout.hidden=true;
document.querySelector('#console-messages')?.after(padReadout);
let disarmKeys;
let disarmUI;
let firstPlayFrame = false;
let playRevision = 0;
// Pan and magnification belong to the editor session, never authored data.
// The existing project pitch is shared by raster, overlays and inverse input.
// Read it at use time so history and model replacement cannot leave stale pitch.
const view = { x: 0, y: 0, zoom: 1,
  get pitch() { return readCameraConfig(state?.root).pitch; } };
const history = createHistory();
let baseline;
let gesture = false;
const toolbar = document.querySelector('.toolbar');

/** Keep navigation controls synchronized with the transaction state. */
function syncHistory() {
  const undo = document.querySelector('#workspace-undo');
  const redo = document.querySelector('#workspace-redo');
  const reset = document.querySelector('#workspace-reset');
  if (undo) undo.disabled = !!preview || gesture || !history.canUndo;
  if (redo) redo.disabled = !!preview || gesture || !history.canRedo;
  if (reset) reset.disabled = !!preview || gesture;
  shell?.sync();
}

/** Commit the complete workspace once, after a discrete edit or drag. */
function workspaceChanged() {
  if (preview || gesture) return;
  const next = stringifyProjectData(serializeScene(state.root, projectName));
  if (baseline !== undefined) history.record(baseline, next);
  baseline = next;
  syncHistory();
  autosave();
}

/** Restore through the same codec used by the portable project file. */
function restore(direction) {
  if (preview || gesture) return;
  let restored;
  try {
    restored = history[direction](snapshot => {
      // The portable codec detaches the entire native graph, including dormant
      // definitions. Never consume an undo edge or change the title on failure.
      const project = validateProject(JSON.parse(snapshot));
      return {snapshot,project,world:deserializeScene(project,makeNode)};
    });
  } catch (error) {
    report('Could not restore this edit: ' + error.message);
    return;
  }
  if (restored === null) return;
  projectName = restored.project.name;
  baseline = restored.snapshot;
  mount(restored.world);
  syncHistory();
  autosave();
}

for (const [key, label] of [['undo', 'Undo'], ['redo', 'Redo'], ['reset', 'Reset view']]) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'workspace-' + key;
  button.textContent = label;
  toolbar?.append(button);
}
// Delegate clicks because a restored workspace replaces the panel DOM.
document.addEventListener('click', event => {
  if (preview || gesture) return;
  const key = event.target.closest?.('button')?.id;
  if (key === 'workspace-undo') restore('undo');
  if (key === 'workspace-redo') restore('redo');
  if (key === 'workspace-reset') Object.assign(view, { x: 0, y: 0, zoom: 1 });
});
document.addEventListener('keydown', event => {
  if (preview || gesture || event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
  // Preserve native text-field undo and key capture in the inspector.
  if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return;
  event.preventDefault();
  restore(key === 'y' || event.shiftKey ? 'redo' : 'undo');
});

// Tag changes participate in the existing save and undo transaction boundary.
const mutations = new Set(['setTilemap','paintTiles','setClips','setSprite','putUI','removeUI','setWorldText','addCollisionLayer', 'renameCollisionLayer', 'removeCollisionLayer', 'setCollisionFilter', 'setGravity', 'setCollisionParts', 'setQueueDepthLimit', 'putSequencePreset', 'deleteSequencePreset', 'moveRule', 'moveCondition', 'moveAction', 'setRuleActions', 'pasteRules', 'renameSelection', 'paintTag', 'alignSelection', 'shiftSelection', 'editInspectorGroup', 'setEditorSettings', 'addTag', 'removeTag', 'addNode', 'moveNode', 'rotateNode', 'scaleNode', 'attachBehavior', 'detachBehavior', 'addRule', 'removeRule', 'renameNode', 'setShapeProperty', 'applyInspectorProperty', 'deleteNode', 'setCameraConfig', 'setCameraTarget', 'clearCameraTarget', 'setCameraSmoothing', 'setDefaultPlayZoom', 'createVariable', 'renameVariable', 'removeVariable', 'setVariableStart', 'setTextTemplate']);

/** Save synchronously after successful edits so a refresh has no pending timer. */
function autosave() {
  if (preview) return;
  try {
    saveWorkspace(projectName, state.root);
    report('Saved in this browser.');
  } catch (error) {
    report('Autosave failed. Export a copy to keep your work.');
    console.warn(error);
  }
}

/** Rebind the panels and clear transient selection and pointer state. */
function mount(world) {
  queueInspector?.dispose();
  ui?.painter?.stop();
  shell?.dispose();
  if (bindings) {
    bindings.abort();
    // Replacing the panels also removes listeners attached directly to them.
    const panels = document.querySelector('main');
    panels.replaceWith(panels.cloneNode(true));
  }
  bindings = new AbortController();
  const model = createEditorState();
  // History and project loads replace the model, not the session clipboard.
  if (state) model.shareClipboardFrom(state);
  if (world) {
    // Restored behaviors stay on the nodes read by the inspector.
    // Keep the state API's root identity: its operations close over that root.
    Object.assign(model.root, world);
  }
  // Reuse the existing serialized scene identity field, not player slot data.
  // Legacy worlds acquire it on their next edit or Play, never on mere page load.
  model.root.id ??= crypto.randomUUID();
  // Upgrade older workspace identities before binding the group inspector.
  model.ensureInspectorIds();
  state = model;
  const editing = Object.create(model);
  // Transform gestures and inspector edits use the same autosave boundary.
  for (const key of mutations) {
    editing[key] = (...args) => {
      if (preview) return null;
      const result = model[key](...args);
      if (result) workspaceChanged();
      return result;
    };
  }
  // The shell delegates every edit to the same model and autosave transaction.
  shell = mountShell(document, {
    session: shellSession, getState: () => editing, refresh: () => ui?.refresh(),
    view, save: autosave, playing: () => !!preview, report,
    beginGesture() { gesture = true; syncHistory(); },
    endGesture() { if (!gesture) return; gesture = false; workspaceChanged(); },
  });
  mountAnimations(document, editing, {active:()=>!bindings.signal.aborted && !preview, refresh:()=>ui?.refresh(), report, signal:bindings.signal});
  mountPlaySettings(document.querySelector('.details'), editing);
  const canvas = document.querySelector('#viewport');
  // Open, New and history replace main. Rebind preview keys to its real canvas.
  surface = canvas;
  surface?.addEventListener('keydown', event => {
    if (!preview || event.code !== 'Space') return;
    // Space belongs to the preview control only while the surface has focus.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) togglePause();
  }, { capture: true, signal: bindings.signal });
  renderer = createRenderer2D(canvas);
  ctx = canvas.getContext('2d');
  const scopedDocument = {
    querySelector: selector => document.querySelector(selector),
    createElement: tag => document.createElement(tag),
    addEventListener: (type, listener) => document.addEventListener(type, listener, { signal: bindings.signal }),
  };
  // An asynchronous image import must never write into a replaced workspace.
  const mountSignal = bindings.signal;
  ui = createEditorUI(scopedDocument, editing, {
    active: () => !mountSignal.aborted && !preview,
    view,
    renderTree: () => shell.renderTree(),
    layoutInspector: () => shell.layoutInspector(),
    visible: node => shell.isVisible(node),
    beginGesture() { gesture = true; syncHistory(); },
    endGesture() {
      if (!gesture) return;
      gesture = false;
      workspaceChanged();
    },
    changed: workspaceChanged,
    error: report,
  });
  tilesPanel = mountTiles(document, editing, {
    active: () => !mountSignal.aborted && !preview,
    refresh: () => ui.refresh(), report, signal: bindings.signal, view,
    beginGesture() { gesture = true; syncHistory(); },
    endGesture() { if (!gesture) return; gesture = false; workspaceChanged(); },
  });
  jointPanel = mountJointsPanel(document, document.querySelector('.details'), editing, {
    active: () => !mountSignal.aborted && !preview,
    changed: workspaceChanged, report, view,
  });
  queueInspector = mountQueueInspector(document, document.querySelector('#logic-live'), {
    getRoot: () => preview ?? state.root, getSelectedId: () => state.selection?.id ?? null,
  });
  const recipes = document.querySelector('#sound-recipes');
  if (recipes) mountSoundsPanel(recipes, {
    root: model.root, active: () => !mountSignal.aborted && !preview,
    changed() { workspaceChanged(); ui.refresh(); },
    async preview(sound) {
      await audio.unlock();
      if (!mountSignal.aborted && !preview) audio.schedule({ sound });
    },
    report,
  });
  shell.finalize();
  if (nameInput) nameInput.value = projectName;
}

let initialWorld;
try {
  const saved = loadWorkspace();
  if (saved) {
    initialWorld = deserializeScene(saved, makeNode);
    projectName = saved.name;
  }
} catch (error) {
  // Leave unreadable storage untouched until the creator makes an edit.
  report('Could not restore the saved workspace: ' + error.message);
}
mount(initialWorld);
baseline = stringifyProjectData(serializeScene(state.root, projectName));
syncHistory();

nameInput?.addEventListener('change', () => {
  ui?.painter?.stop();
  if (preview) return;
  projectName = nameInput.value || 'untitled';
  workspaceChanged();
});
document.querySelector('#project-export')?.addEventListener('click', () => {
  ui?.painter?.stop();
  if (preview) return;
  try {
    // Create a download only after the complete file has been serialized.
    const text = exportFile(projectName, state.root);
    const filename = projectName.replace(/[^A-Za-z0-9_-]+/g, '_') || 'untitled';
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename + '.gkiln';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    report('Could not export the project: ' + error.message);
  }
});

/** Stage and validate the complete import before touching the active workspace. */
async function importProject(file) {
  ui?.painter?.stop();
  if (!file || preview) return;
  const revision = playRevision;
  try {
    if (!/\.gkiln$/i.test(file.name)) throw new Error('Choose a .gkiln file.');
    const project = validateProject(JSON.parse(await file.text()));
    // Do not let an import started before Play replace the preserved scene.
    if (preview || revision !== playRevision) return;
    const world = deserializeScene(project, makeNode);
    projectName = project.name;
    gesture = false;
    mount(world);
    workspaceChanged();
  } catch (error) {
    report('Could not import the project: ' + error.message);
  }
}

document.querySelector('#project-import')?.addEventListener('click', () => fileInput?.click());
fileInput?.addEventListener('change', () => {
  void importProject(fileInput.files[0]);
  // Clear the picker so the same file can be picked again.
  fileInput.value = '';
});
document.addEventListener('dragover', event => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
});
document.addEventListener('drop', event => {
  const files = event.dataTransfer?.files;
  if (!files?.length) return;
  event.preventDefault();
  if (preview) return;
  if (files.length !== 1) { report('Drop one .gkiln file at a time.'); return; }
  void importProject(files[0]);
});
document.querySelector('#project-new')?.addEventListener('click', () => {
  ui?.painter?.stop();
  if (preview) return;
  if (!confirm('Replace this workspace with an empty world? Export first to keep a copy.')) return;
  projectName = 'untitled';
  gesture = false;
  mount();
  workspaceChanged();
});

/** Use the project round trip to keep preview behavior changes out of the editor. */
function snapshotForPlay() {
  ui?.painter?.stop();
  // Persist the project identity before a session can write a player slot.
  // A disabled browser store does not prevent Play; save actions report failure.
  try { saveWorkspace(projectName,state.root); }
  catch (error) { report('Could not retain project identity: '+error.message); }
  const snapshot = serializeScene(state.root, projectName);
  function orderBehaviors(node) {
    // Apply drift before bounce so bounce gets the final wall check.
    node.behaviors.sort((a, b) => Number(a.kind === 'bounce') - Number(b.kind === 'bounce'));
    node.children.forEach(orderBehaviors);
  }
  orderBehaviors(snapshot.world);
  return snapshot;
}

/** Open a fresh same-origin player and send its snapshot only after it is ready.
 * A short-lived listener avoids leaking state or leaving a pending handoff.
 */
document.querySelector('#play-new-tab')?.addEventListener('click', () => {
  let project;
  try {
    project = snapshotForPlay();
  } catch (error) {
    report('Could not prepare the preview: ' + error.message);
    return;
  }
  let player;
  const stopListening = () => window.removeEventListener('message', sendWorld);
  function sendWorld(event) {
    // Ignore other tabs, even when several previews are opening at once.
    if (event.source !== player || event.origin !== location.origin
        || event.data?.type !== 'gkiln-play-ready') return;
    window.clearTimeout(timeout);
    stopListening();
    player.postMessage({ type: 'gkiln-play-world', project, muted: muteButton?.getAttribute('aria-pressed') === 'true' }, location.origin);
  }
  window.addEventListener('message', sendWorld);
  player = window.open(new URL('../play.html', import.meta.url), '_blank');
  if (!player) {
    stopListening();
    report('The browser blocked the new tab. Allow pop-ups to open a preview.');
    return;
  }
  const timeout = window.setTimeout(() => {
    stopListening();
    report('The new player did not respond. Try opening it again.');
  }, 15000);
});

/** Keep the Play, Stop and fullscreen controls available in fullscreen. */
const fullscreen = document.querySelector('#play-fullscreen');
function updateFullscreenControl() {
  if (!fullscreen) return;
  fullscreen.disabled = !document.fullscreenElement && (!preview || !document.fullscreenEnabled);
  fullscreen.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
}
fullscreen?.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (preview) await document.documentElement.requestFullscreen();
  } catch {
    report('Could not change fullscreen mode.');
  }
});
document.addEventListener('fullscreenchange', updateFullscreenControl);

/** Arm keyboard input for one disposable world and return its cleanup.
 * @param {object} world The live play copy, never the editable tree.
 * @param {Function} setInput Publish a replacement input snapshot.
 * @returns {Function} Disarm and clear input.
 */
function armKeys(world, setInput) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  // Check live rules so a destroyed node no longer claims its key.
  function isBound(node, code) {
    return node.rules?.some(({ when }) => when.kind === 'key' && when.code === code)
      || node.children.some(child => isBound(child, code));
  }
  const reset = () => setInput(() => createKeyState());
  window.addEventListener('keydown', event => {
    if (loop.isPaused() || !event.code || !isBound(world, event.code)) return;
    event.preventDefault();
    setInput(state => reduceKey(state, { type: 'press', code: event.code, repeat: event.repeat }));
  }, options);
  window.addEventListener('keyup', event => {
    if (event.code && isBound(world, event.code)) event.preventDefault();
    // Release even if the last rule using this code was just destroyed.
    setInput(state => reduceKey(state, { type: 'release', code: event.code }));
  }, options);
  // A tab switch can hide keyup from this document, so never retain stale input.
  window.addEventListener('blur', reset, options);
  return () => { controller.abort(); reset(); };
}

let disarmZoom;
const pauseButton = document.createElement('button');
pauseButton.type = 'button';
pauseButton.id = 'play-pause';
pauseButton.textContent = 'Pause';
pauseButton.style.display = 'none';
playButton?.after(pauseButton);

/** Toggle only the disposable preview clock, never the project or history. */
function togglePause() {
  if (!preview) return;
  // Clear held keys and queued taps at the boundary, not on the next frame.
  keys = createKeyState();
  if (loop.isPaused()) loop.resume();
  else loop.pause();
  const paused = loop.isPaused();
  pauseButton.textContent = paused ? 'Resume' : 'Pause';
  report(paused ? 'Preview paused.' : 'Playing a preview.');
}
pauseButton.addEventListener('click', togglePause);


playButton?.addEventListener('click', () => {
  ui?.painter?.stop();
  if (preview) {
    // The original never left the editor, so there is nothing to roll back.
    disarmZoom?.();
    disarmZoom = undefined;
    disarmKeys?.();
    disarmUI?.();
    disarmTouch?.();stopInput?.();padReadout.hidden=true;
    disarmKeys = undefined;
    preview = null;
    // Restore editing draws even when Stop was pressed from pause.
    loop.resume();
    audio.stop();
  } else {
    if (gesture) return;
    try {
      // The detached copy is the safety boundary. Systems never see state.root.
      preview = deserializeScene(snapshotForPlay(), makeNode);
      stopInput=startInput(preview);
      disarmTouch=bindTouchInput(surface,preview,()=>!!preview && !loop.isPaused() && !audioPending);
      disarmUI = bindUIInput(surface,preview,()=>!!preview && !loop.isPaused() && !audioPending,update=>{keys=update(keys);});
      disarmKeys = armKeys(preview, update => { keys = update(keys); });
      disarmZoom = bindPlayZoom(surface, preview, () => loop.isPaused());
      firstPlayFrame = true;
      // Resume in the click gesture. Hold the first simulation frame until ready.
      audioPending = true;
      audio.unlock().catch(error => report('Audio unavailable: ' + error.message))
        .finally(() => { audioPending = false; });
      playRevision += 1;
    } catch (error) {
      report('Could not start Play: ' + error.message);
      return;
    }
  }
  const playing = preview !== null;
  pauseButton.style.display = playing ? '' : 'none';
  pauseButton.textContent = 'Pause';
  if (playing) surface?.focus();
  ui.setPlaying(playing);
  const recipes = document.querySelector('#sound-recipes');
  if (recipes) recipes.inert = playing;
  document.querySelector('#play-settings').disabled = playing;
  syncHistory();
  if (projectControls) projectControls.inert = playing;
  document.body.classList.toggle('is-playing', playing);
  playButton.textContent = playing ? 'Stop' : 'Play';
  updateFullscreenControl();
  report(playing ? 'Playing a preview.' : 'Editing the original world.');
});

/** Sample outside simulation, including a fresh preview's zero-time pass. */
function samplePreviewInput() {
  if (preview && !audioPending) {
    const input=sampleInput(preview),pad=input.gamepad;
    padReadout.hidden=!pad.connected;
    padReadout.textContent=pad.connected?'Gamepad '+pad.index+': '+pad.id+' | Buttons '+pad.buttons.map((b,i)=>b.pressed?i:null).filter(i=>i!==null).join(', ')+' | Axes '+pad.axes.map(x=>x.toFixed(2)).join(', '):'';
    preparePlayerData(preview,{report});
  }
}

/** Initialize each disposable world at zero before spending simulation time.
 * The editor loop outlives Play worlds. Its clock initialization is not a lease
 * on a replacement world's worldStart or newly queued transform actions.
 */
function stepPreview(dt) {
  if (!preview || audioPending) return;
  const advance = (seconds, first) => {
    keys = stepPlay(preview, seconds, { first, keys, schedule: audio.schedule,
      camera: (world, elapsed) => renderer.updatePlay(world, elapsed) });
  };
  if (firstPlayFrame) { advance(0, true); firstPlayFrame = false; }
  if (dt !== 0) advance(dt, false);
}

const loop = createLoop({
  fixedStep: 1 / 60,
  beforeUpdate: samplePreviewInput,
  update: stepPreview,
  draw() {
    // A resumed editor clock can draw without a fixed update. A fresh Play
    // world still receives exactly one zero-time start before that first draw.
    if (preview && !audioPending && firstPlayFrame) { samplePreviewInput(); stepPreview(0); }
    // Draw the overlay last so selection is legible above every shape.
    if (preview) {
      renderer.drawPlay(preview, () => {
      // Fixed-pixel diagnostic in the same cyan as the COM/joint overlays.
      // This has no hit target and cannot change runtime or authored state.
      const asleep=[];
      function rest(node) {if(readSleepState(node).asleep) asleep.push(node.name);node.children.forEach(rest);}
      rest(preview);
      ctx.save();ctx.font='12px monospace';ctx.fillStyle='#83f6ef';
      ctx.fillText('Rest: '+asleep.length+' asleep'+(asleep.length ? ' ('+asleep.join(', ')+')':''),12,20);
      ctx.restore();
      });
    }
    // Visibility is a read-only editor render projection. Play sees the original.
    else renderer.draw(shell.visibleScene(state.root), view);
    if (!preview) { ui.drawSelection(ctx); tilesPanel?.draw(ctx); }
    jointPanel?.draw(ctx);
  },
});
loop.start();

/**
 * Detached authoring evidence for browser instrumentation and hand-written code.
 * This reads the live workspace, not autosave, so scene strokes are observable
 * while their single workspace transaction remains open. No mutable scene or
 * browser history object leaks through this inspection door.
 */
export function inspectCreationSession() {
  return { project: serializeScene(state.root, projectName),
    painter: ui.painter.evidence, snapping: ui.snapEvidence, view: { ...view },
    workspace: { canUndo: history.canUndo, canRedo: history.canRedo, gesture } };
}

// Inspect the actual mounted editor without importing its entry point again.
// Some browser automation realms have a separate module cache. A detached
// global inspection function avoids starting a second editor just to read it.
globalThis.gkilnCreation = Object.freeze({ inspect: inspectCreationSession });

/** Detached play evidence shares the panel's snapshot, never mutable runtime nodes. */
globalThis.gkilnChoreography = Object.freeze({ inspect() {
  const queues = [];
  function visit(node) { if (node.id) queues.push({ name: node.name, ...readQueueState(node) });
    for (const child of node.children) visit(child); }
  visit(preview ?? state.root);
  return { playing: !!preview, paused: loop.isPaused(), selected: queueInspector.inspect(), queues };
} });

/** Detached actual preview evidence, suitable for debugging without mutating it. */
globalThis.gkilnRest=Object.freeze({inspect(){
  const nodes=[];
  function visit(node){nodes.push({id:node.id,name:node.name,position:{...node.transform.position},
    drift:node.behaviors?.drift?{...node.behaviors.drift}:null,spin:node.behaviors?.physics?.spin ?? 0,...readSleepState(node)});node.children.forEach(visit);}
  visit(preview ?? state.root);
  return {playing:!!preview,work:readSleepWork(preview ?? state.root),nodes};
}});

/**
 * Player data is browser runtime state, not workspace history. Match File New's
 * native destructive confirmation. Refresh on menu opening so other tabs' saves
 * are visible without adding a dock or retaining a second save browser model.
 */
function refreshPlayerDataCommand() {
  const button=document.querySelector('#clear-player-data');
  if (!button) return;
  const readable=preparePlayerData(state.root,{report});
  button.textContent=readable?'Clear player data ('+playerSlotCount(state.root)+' slots)':'Clear player data (storage unavailable)';
}
document.addEventListener('toggle',event=>{
  if (event.target.matches?.('.menu-bar details') && event.target.open) refreshPlayerDataCommand();
},true);
document.addEventListener('click',event=>{
  if (!event.target.closest?.('#clear-player-data')) return;
  if (!preparePlayerData(state.root,{report})) {report('Player data storage is unavailable.');return;}
  const count=playerSlotCount(state.root);
  if (!confirm('Clear '+count+' player data slots for this project in this browser? This cannot be undone.')) return;
  if (clearPlayerData(state.root)) report('Player data cleared. Workspace and undo history are unchanged.');
  refreshPlayerDataCommand();
});

/** Detached diagnostics share the actual Play copy, never mutable authoring state. */
globalThis.gkilnInput=Object.freeze({inspect(){
  const root=preview??state.root;
  return {playing:!!preview,input:readInput(root),variables:(root.variables??[]).map(v=>({name:v.name,value:getVariable(root,v.name)}))};
}});

/** Share always snapshots the authored world, never the disposable play copy. */
mountShareDialog(document, {
  getText() { snapshotForPlay(); return exportFile(projectName, state.root); },
  download() { document.querySelector('#project-export')?.click(); },
  editorURL: location.href,
});
