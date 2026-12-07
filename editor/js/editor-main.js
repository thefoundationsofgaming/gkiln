/**
 * Start the editor with the same renderer and clock as the walking skeleton.
 * Editing happens through the state API, not through gameplay updates.
 */
import { createRenderer2D } from '../../src/renderer2d.js';
import { createLoop } from '../../src/loop.js';
import { createEditorState } from './editor-state.js';
import { createEditorUI } from './editor-ui.js';

import { Node } from '../../src/node.js';
import { deserializeScene, exportFile, loadWorkspace, saveWorkspace, validateProject } from './project.js';

const makeNode = name => new Node(name);
const nameInput = document.querySelector('#project-name');
const fileInput = document.querySelector('#project-file');
const status = document.querySelector('#project-status');
const report = message => {
  if (status) status.textContent = message;
  else console.warn(message);
};
let projectName = 'untitled';
let state, ui, renderer, ctx, bindings;
const mutations = new Set(['addNode', 'moveNode', 'renameNode', 'setShapeProperty', 'deleteNode']);

/** Save synchronously after successful edits so a refresh has no pending timer. */
function autosave() {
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
  if (bindings) {
    bindings.abort();
    // Replacing the panels also removes listeners attached directly to them.
    const panels = document.querySelector('main');
    panels.replaceWith(panels.cloneNode(true));
  }
  bindings = new AbortController();
  const model = createEditorState();
  if (world) {
    // Keep the state API's root identity: its operations close over that root.
    Object.assign(model.root, world);
  }
  state = model;
  const editing = Object.create(model);
  for (const key of mutations) {
    editing[key] = (...args) => {
      const result = model[key](...args);
      if (result) autosave();
      return result;
    };
  }
  const canvas = document.querySelector('#viewport');
  renderer = createRenderer2D(canvas);
  ctx = canvas.getContext('2d');
  const scopedDocument = {
    querySelector: selector => document.querySelector(selector),
    createElement: tag => document.createElement(tag),
    addEventListener: (type, listener) => document.addEventListener(type, listener, { signal: bindings.signal }),
  };
  ui = createEditorUI(scopedDocument, editing);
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

nameInput?.addEventListener('input', () => {
  projectName = nameInput.value || 'untitled';
  autosave();
});
document.querySelector('#project-export')?.addEventListener('click', () => {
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
  if (!file) return;
  try {
    if (!/\.gkiln$/i.test(file.name)) throw new Error('Choose a .gkiln file.');
    const project = validateProject(JSON.parse(await file.text()));
    const world = deserializeScene(project, makeNode);
    projectName = project.name;
    mount(world);
    autosave();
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
  if (files.length !== 1) { report('Drop one .gkiln file at a time.'); return; }
  void importProject(files[0]);
});
document.querySelector('#project-new')?.addEventListener('click', () => {
  if (!confirm('Replace this workspace with an empty world? Export first to keep a copy.')) return;
  projectName = 'untitled';
  mount();
  autosave();
});

createLoop({
  update() {},
  draw() {
    // Draw the overlay last so selection is legible above every shape.
    renderer.draw(state.root);
    ui.drawSelection(ctx);
  },
}).start();
