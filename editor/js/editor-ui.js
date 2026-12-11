import { SLEEP_DEFAULTS } from '../../src/sleep.js';
import { centerOfMass } from '../../src/mass-properties.js';
import { setServoTargetAction, setServoSpeedAction, setServoStrengthAction } from '../../src/servo-actions.js';
import { jointMotorSpeedAction } from '../../src/joints.js';
import { copyCollisionLayers, collisionLayerWarnings } from '../../src/collision-layers.js';
import { mountCreationPainter } from './creation-painter.js';
import { actionEntries, pruneEmptyGroups, listSequencePresets } from '../../src/rule-authoring.js';
import { scaleByError, queueActionError, readQueueState, cancelQueuedOnNode } from '../../src/systems/movement.js';
import { TARGETED_ACTIONS } from '../../src/systems/action-targets.js';
import { interpolateText } from '../../src/variables.js';
import { listSounds } from '../../src/sounds.js';
import { TOUCH_SPAWN_COOLDOWN } from '../../src/systems/rules.js';
import { groupCenter, hitTest, marqueeNodes, parentDelta, transformGroup, screenToWorld, worldToScreen, zoomAt, worldToLattice, latticeToWorld } from './workspace-tools.js';
import { assignAsset, importAsset, listAssets, removeAsset, renameAsset, replaceAsset, listAssetVersions, restoreAssetVersion } from '../../src/assets.js';

/**
 * Convert two canvas points into a shape definition. Filled shapes use the
 * normalized drag bounds; lines retain the original endpoint order.
 * @param {'Rectangle'|'Ellipse'|'Line'} tool Shape tool.
 * @param {{x:number,y:number}} start Pointer-down point.
 * @param {{x:number,y:number}} end Current pointer point.
 * @returns {object} Geometry in canvas backing pixels.
 */
export function drawingGeometry(tool, start, end) {
  if (tool === 'Line') return { x: start.x, y: start.y, endX: end.x, endY: end.y };
  const x = Math.min(start.x, end.x), y = Math.min(start.y, end.y);
  const w = Math.abs(end.x - start.x), h = Math.abs(end.y - start.y);
  if (tool === 'Ellipse') return { x: x + w / 2, y: y + h / 2, rx: w / 2, ry: h / 2 };
  return { x, y, w, h };
}

/**
 * Keep one bitmap per edit behind the painter's canvas seam.
 * @param {CanvasRenderingContext2D} ctx Painter context or a test double.
 */
export function drawingHistory(ctx) {
  const entries = [];
  return {
    get length() { return entries.length; },
    capture() { return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height); },
    restore(bitmap) { ctx.putImageData(bitmap, 0, 0); },
    remember(bitmap = this.capture()) {
      entries.push(bitmap);
      if (entries.length > 8) entries.shift();
    },
    undo() { if (entries.length) this.restore(entries.pop()); },
    clear() { entries.length = 0; },
  };
}

/**
 * Render one shape on a browser canvas. The same operation draws previews
 * and committed shapes; the caller owns bitmap restoration and history.
 * @param {CanvasRenderingContext2D} ctx Painter context or a test double.
 * @param {object} drag Captured tool, start point, color and width.
 * @param {{x:number,y:number}} end Current or final pointer point.
 */
export function drawPainterShape(ctx, drag, end) {
  const g = drawingGeometry(drag.tool, drag.start, end);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = ctx.strokeStyle = drag.color;
  if (drag.tool === 'Rectangle') ctx.fillRect(g.x, g.y, g.w, g.h);
  if (drag.tool === 'Ellipse' && g.rx && g.ry) {
    ctx.beginPath();
    ctx.ellipse(g.x, g.y, g.rx, g.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (drag.tool === 'Line') {
    ctx.lineWidth = drag.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    ctx.lineTo(g.endX, g.endY);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Identify PNG assets that can be offered to the painter. Decoding and the
 * native size check are deferred until the creator asks to open the image.
 * @param {object} asset Project asset record.
 * @returns {boolean} Whether the asset carries an inline PNG.
 */
export function canOpenPainterDraft(asset) {
  return typeof asset?.dataURL === 'string' && asset.dataURL.startsWith('data:image/png;base64,');
}

/**
 * Load a PNG into a fresh drawing session without mutating the project.
 * @param {CanvasRenderingContext2D} ctx Canvas context or a test double.
 * @param {object} history Session bitmap history.
 * @param {object} asset Original asset.
 * @param {Function} decode Takes a data URL and resolves a drawable image.
 * @param {Function} active Checks that the caller still owns the session.
 * @returns {Promise<{size:number,name:string}|null>} Draft controls, or null if superseded.
 */
export async function openPainterDraft(ctx, history, asset, decode, active = () => true) {
  if (!canOpenPainterDraft(asset)) throw new Error('Choose a PNG image.');
  const image = await decode(asset.dataURL);
  const size = image.naturalWidth;
  if (size !== image.naturalHeight || ![64, 128, 256, 512].includes(size)) {
    throw new Error('Choose a square PNG at a supported canvas size.');
  }
  if (!active()) return null;
  // Resizing resets the backing bitmap before copying the source at native size.
  ctx.canvas.width = ctx.canvas.height = size;
  ctx.drawImage(image, 0, 0);
  history.clear();
  return { size, name: asset.name + ' edit' };
}

/**
 * Encode detached painter pixels and explicitly update an identity or import.
 * Opening and closing a canvas never calls this function.
 * @param {object} root Project root.
 * @param {HTMLCanvasElement} canvas Draft canvas or a test double.
 * @param {string} name Creator's chosen asset name.
 * @param {string|null} [id] Existing identity for an in-place save.
 * @param {boolean} [copy] Import under a unique edit-suffixed name instead.
 * @returns {object} Detached saved asset record.
 */
export function savePainterDraft(root, canvas, name, id = null, copy = false) {
  const dataURL = canvas.toDataURL('image/png');
  if (id !== null && !copy) return replaceAsset(root, id, dataURL, name);
  if (copy) {
    if (typeof name !== 'string' || !name.trim()) throw new Error('Expected an asset name.');
    const base = name.trim() + ' edit';
    name = base;
    let suffix = 2;
    // Preserve the established edit suffix while avoiding ambiguous copy names.
    while (root.assets?.some(asset => asset.name === name)) name = base + ' ' + suffix++;
  }
  return importAsset(root, name, dataURL);
}

/** Commit the final preview as one edit, keeping its pre-drag bitmap for undo. */
export function commitPainterShape(ctx, history, drag, end) {
  history.restore(drag.before);
  drawPainterShape(ctx, drag, end);
  history.remember(drag.before);
}

/**
 * Bind the scene panels to the headless editor API. The view maps world units
 * to canvas backing pixels before CSS scales them. Pointer capture keeps
 * a drag alive while the pointer crosses panel boundaries.
 * @param {Document} doc Editor document.
 * @param {ReturnType<import('./editor-state.js').createEditorState>} state Scene API.
 */
export function createEditorUI(doc, state, assetHooks = {}) {
  const canvas = doc.querySelector('#viewport');
  const tree = doc.querySelector('#tree');
  const inspector = doc.querySelector('#inspector');
  const palette = doc.querySelector('#palette');
  const assetList = doc.querySelector('#asset-list');
  const assetFile = doc.querySelector('#asset-file');
  const assetImport = doc.querySelector('#asset-import');
  const toolbar = doc.querySelector('.toolbar');
  // The toolbar outlives workspace mounts. Reuse controls and replace their handlers.
  let toggle = toolbar.querySelector('#move-snap');
  let spacing = toolbar.querySelector('#move-snap-size');
  if (!toggle) {
    toggle = doc.createElement('button');
    toggle.id = 'move-snap';
    toggle.type = 'button';
    toggle.textContent = 'Snap';
    spacing = doc.createElement('input');
    spacing.id = 'move-snap-size';
    spacing.type = 'number';
    spacing.step = 'any';
    spacing.style.width = '5em';
    spacing.setAttribute('aria-label', 'Grid size in pixels');
    spacing.title = 'Project grid size in pixels, positive numbers only';
    spacing.setAttribute('list', 'move-snap-sizes');
    const sizes = doc.createElement('datalist');
    sizes.id = 'move-snap-sizes';
    for (const size of [5, 10, 20, 32]) {
      const option = doc.createElement('option');
      option.value = size;
      sizes.append(option);
    }
    toolbar.append(toggle, spacing, sizes);
  }
  // Reuse toolbar nodes, but bind them to this project's model after every restore.
  let rotationStep = toolbar.querySelector('#rotation-snap-step');
  if (!rotationStep) {
    rotationStep = doc.createElement('input');
    rotationStep.id = 'rotation-snap-step';
    rotationStep.type = 'number';
    rotationStep.min = '0';
    rotationStep.step = 'any';
    rotationStep.style.width = '5em';
    rotationStep.setAttribute('aria-label', 'Rotation snap step in degrees');
    rotationStep.title = 'Project rotation step in degrees, 0 disables rotation snap';
    toolbar.append(rotationStep);
  }
  // These are project data, not view preferences. Changing them never moves nodes.
  let gridType = toolbar.querySelector('#grid-type');
  if (!gridType) {
    gridType = doc.createElement('select'); gridType.id = 'grid-type';
    gridType.setAttribute('aria-label', 'Grid type');
    for (const value of ['square', 'isometric']) {
      const option = doc.createElement('option'); option.value = value; option.textContent = value;
      gridType.append(option);
    }
    toolbar.append(gridType);
  }
  let threshold = toolbar.querySelector('#node-snap-threshold');
  if (!threshold) {
    threshold = doc.createElement('input'); threshold.id = 'node-snap-threshold'; threshold.type = 'number';
    threshold.min = '0'; threshold.step = 'any'; threshold.style.width = '5em';
    threshold.setAttribute('aria-label', 'Node snap threshold in world units');
    threshold.title = 'Node attraction in world units, 0 disables; hold Control to suppress';
    toolbar.append(threshold);
  }
  gridType.onchange = () => { if (!playing && !drag) state.setEditorSettings({ gridType: gridType.value }); refreshTools(); };
  threshold.onchange = () => { if (!playing && !drag) state.setEditorSettings({ nodeSnapThreshold: threshold.valueAsNumber }); refreshTools(); };
  toggle.title = 'Project snapping for creation, Move, paste and Rotate gestures';
  toggle.onclick = () => {
    if (!playing && !drag) state.setEditorSettings({ snapEnabled: !state.readEditorSettings().snapEnabled });
    refreshTools();
  };
  spacing.onchange = () => {
    if (!playing && !drag) state.setEditorSettings({ gridSize: spacing.valueAsNumber });
    refreshTools();
  };
  rotationStep.onchange = () => {
    if (!playing && !drag) state.setEditorSettings({ rotationStep: rotationStep.valueAsNumber });
    refreshTools();
  };
  const status = doc.querySelector('#tool-status');
  const help = doc.querySelector('#help');
  const tools = { select: 'Click or Shift-click shapes, or drag empty space to select by rectangle.', move: 'Drag a shape to move it. Alt-drag to change its parent. Hold Control to suppress node snapping.',
    rotate: 'Drag a selection around its shared center to rotate it.', scale: 'Drag toward or away from the selection center to resize it.' };
  let tool = 'select';
  /** Keep toolbar, instructions and selection name in sync. */
  function refreshTools() {
    for (const button of toolbar.querySelectorAll('[data-tool]')) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
      button.disabled = playing;
    }
    const settings = state.readEditorSettings();
    toggle.setAttribute('aria-pressed', String(settings.snapEnabled));
    spacing.value = settings.gridSize;
    gridType.value = settings.gridType; threshold.value = settings.nodeSnapThreshold;
    gridType.disabled = threshold.disabled = playing;
    rotationStep.value = settings.rotationStep;
    toggle.disabled = spacing.disabled = rotationStep.disabled = playing;
    const label = tool[0].toUpperCase() + tool.slice(1);
    status.textContent = label + ' | ' + (state.selectionNodes.length > 1 ? state.selectionNodes.length + ' selected' : state.selection ? state.selection.name || '(unnamed)' : 'No selection');
    help.textContent = playing ? 'Stop the preview to edit.' : tools[tool] + ' Drag shapes in from Palette. Arrow keys nudge; Delete removes.';
  }
  // Delegate through the mount scope so a new project removes old listeners.
  doc.addEventListener('click', e => {
    const chosen = e.target.closest('.toolbar [data-tool]')?.dataset.tool;
    if (playing || drag || !Object.hasOwn(tools, chosen)) return;
    tool = chosen;
    refreshTools();
  });
  let drag = null;
  let playing = false;
  const view = assetHooks.view ?? { x: 0, y: 0, zoom: 1 };
  const screen = e => {
    const box = canvas.getBoundingClientRect();
    return { x: (e.clientX - box.left) * canvas.width / box.width,
      y: (e.clientY - box.top) * canvas.height / box.height };
  };
  const point = e => screenToWorld(view, screen(e));
  /** Compose exactly the same local matrices as the canvas renderer. */
  function entries() {
    function local(parent, node) {
      const { position, rotation, scale } = node.transform;
      return parent.translate(position.x, position.y).rotate(rotation.z * 180 / Math.PI).scale(scale.x, scale.y);
    }
    const matrices = new Map([[state.root, local(new DOMMatrix(), state.root)]]);
    return state.listNodes().map(row => {
      const parent = matrices.get(row.parent);
      const matrix = local(parent, row.node);
      matrices.set(row.node, matrix);
      let bounds;
      if (row.node.shape?.kind === 'text') {
        const ctx = canvas.getContext('2d'), shape = row.node.shape;
        ctx.save();
        ctx.font = shape.fontSize + 'px sans-serif';
        bounds = { w: Math.max(12, ctx.measureText(interpolateText(shape.template, state.root)).width), h: shape.fontSize * 1.2 };
        ctx.restore();
      }
      return { ...row, parent, matrix, bounds };
    });
  }
  function renderTree() {
    refreshTools();
    tree.replaceChildren();
    for (const { node, depth } of state.listNodes()) {
      const row = doc.createElement('li');
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = node.name || '(unnamed)';
      button.style.paddingInlineStart = (10 + depth * 16) + 'px';
      button.setAttribute('aria-pressed', String(state.selectionNodes.includes(node)));
      button.onclick = event => {
        if (event.shiftKey) state.toggleNode(node);
        else state.selectNode(node);
        refresh();
      };
      row.append(button);
      tree.append(row);
    }
  }
  let reopenDrawing;
  /** Render the catalog and route mutations through the shared headless API. */
  function renderAssets() {
    if (!assetList) return;
    assetList.replaceChildren();
    for (const asset of listAssets(state.root)) {
      const row = doc.createElement('li');
      const label = doc.createElement('label');
      const name = doc.createElement('input');
      name.type = 'text';
      name.value = asset.name;
      label.append('Name ', name);
      name.onchange = () => {
        if (!playing && renameAsset(state.root, asset.id, name.value)) assetHooks.changed?.();
        refresh();
      };
      const remove = doc.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove ' + asset.name;
      remove.onclick = () => {
        if (!playing && removeAsset(state.root, asset.id)) {
          assetHooks.changed?.();
          refresh();
        }
      };
      row.append(label);
      if (reopenDrawing && canOpenPainterDraft(asset)) {
        const edit = doc.createElement('button');
        edit.type = 'button';
        edit.textContent = 'Open in painter: ' + asset.name;
        edit.onclick = () => reopenDrawing(asset);
        row.append(edit);
      }
      const versions = listAssetVersions(state.root, asset.id);
      const history = doc.createElement('details');
      const heading = doc.createElement('summary'); heading.textContent = 'History: ' + versions.length + ' snapshots (maximum 10)';
      history.append(heading);
      versions.forEach((snapshot, index) => {
        const restore = doc.createElement('button'); restore.type = 'button';
        restore.textContent = 'Restore snapshot ' + (index + 1) + ': ' + snapshot.name;
        restore.disabled = playing || painter.active;
        restore.onclick = () => {
          if (playing || painter.active) return;
          // One ordinary workspace edit; the history API preserves current content first.
          if (restoreAssetVersion(state.root, asset.id, index)) { assetHooks.changed?.(); refresh(); }
        };
        history.append(restore);
      });
      row.append(history, remove);
      assetList.append(row);
    }
  }

  // Decode before storing so a renamed or corrupt file does not become an asset.
  if (assetImport && assetFile) {
    assetImport.onclick = () => { if (!playing) assetFile.click(); };
    assetFile.onchange = async () => {
      const file = assetFile.files[0];
      assetFile.value = '';
      if (!file || playing) return;
      try {
        const type = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', svg: 'svg+xml' }[file.name.split('.').pop().toLowerCase()];
        if (!type) throw new Error('Choose a PNG, JPEG, GIF, WebP, or SVG file.');
        const dataURL = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('The image could not be read.'));
          reader.readAsDataURL(new Blob([file], { type: 'image/' + type }));
        });
        const image = doc.createElement('img');
        image.src = dataURL;
        await image.decode();
        if (playing || assetHooks.active?.() === false) return;
        importAsset(state.root, file.name, dataURL);
        assetHooks.changed?.();
        refresh();
      } catch (error) {
        if (!playing && assetHooks.active?.() !== false) assetHooks.error?.('Could not import image: ' + error.message);
      }
    };
  }

  /** Both visual doors share retained records and the existing history hooks. */
  const painter = mountCreationPainter(doc, state, { ...assetHooks, refresh });
  reopenDrawing = painter.openAsset;
  /**
   * Author fixed-type definitions using literal text or numeric inputs.
   * No parsing of text as numbers is permitted. Existing types are read-only.
   * @returns {void}
   */
  function renderVariables() {
    doc.querySelector('#variables-panel')?.remove();
    const panel = doc.createElement('fieldset');
    panel.id = 'variables-panel';
    panel.className = 'behaviors';
    const title = doc.createElement('legend');
    title.textContent = 'Variables';
    panel.append(title);
    const hint = doc.createElement('p');
    hint.textContent = 'Numbers and strings. Type is fixed at creation. Names are case-sensitive, nonempty, with no outer spaces, braces or line breaks.';
    panel.append(hint);
    function input(parent, label, type, value) {
      const wrapper = doc.createElement('label'), control = doc.createElement('input');
      control.type = type;
      control.value = value;
      if (type === 'number') control.step = 'any';
      wrapper.append(label, control);
      parent.append(wrapper);
      return control;
    }
    function button(parent, label, action) {
      const control = doc.createElement('button');
      control.type = 'button';
      control.textContent = label;
      control.onclick = () => {
        if (playing) return;
        if (action()) refresh();
        else assetHooks.error?.('Use a unique legal variable name and a matching starting value.');
      };
      parent.append(control);
    }
    for (const entry of state.listVariables()) {
      const row = doc.createElement('fieldset');
      const name = input(row, 'Variable name', 'text', entry.name);
      name.onchange = () => {
        if (!playing && state.renameVariable(entry.name, name.value)) refresh();
        else { name.value = entry.name; assetHooks.error?.('Name already exists or is not legal.'); }
      };
      const type = entry.type ?? 'number';
      const label = doc.createElement('p');
      label.textContent = 'Type: ' + type + ' (fixed)';
      row.append(label);
      const start = input(row, 'Starting value', type === 'string' ? 'text' : 'number', entry.start);
      start.onchange = () => {
        if (!playing && state.setVariableStart(entry.name, type === 'string' ? start.value : start.valueAsNumber)) refresh();
        else start.value = entry.start;
      };
      button(row, 'Remove variable', () => state.removeVariable(entry.name));
      panel.append(row);
    }
    const name = input(panel, 'New variable name', 'text', '');
    // Changing the creation draft type resets its literal, never an existing definition.
    const wrapper = doc.createElement('label'), type = doc.createElement('select');
    for (const value of ['number', 'string']) {
      const option = doc.createElement('option'); option.value = value; option.textContent = value;
      type.append(option);
    }
    wrapper.append('New variable type', type); panel.append(wrapper);
    const start = input(panel, 'New variable starting value', 'number', 0);
    type.onchange = () => { start.type = type.value === 'string' ? 'text' : 'number'; start.value = type.value === 'string' ? '' : '0'; };
    button(panel, 'Add variable', () => state.createVariable(name.value,
      type.value === 'string' ? start.value : start.valueAsNumber, type.value));
    inspector.parentElement.insertBefore(panel, inspector);
    panel.disabled = playing;
  }


  /**
   * Project catalog controls reuse the selected rule's visual action editor.
   * Capturing writes a shared definition; loading copies leaves into that rule
   * as an explicit editing draft. No hidden JSON editor or live queue edits.
   */
  function renderPresetCatalog() {
    doc.querySelector('#sequence-presets-panel')?.remove();
    const panel = doc.createElement('fieldset'); panel.id = 'sequence-presets-panel';
    panel.disabled = playing;
    const title = doc.createElement('legend'); title.textContent = 'Sequence presets'; panel.append(title);
    const presets = state.listSequencePresets();
    if (!presets.some(preset => preset.id === focusedPreset)) focusedPreset = presets[0]?.id ?? null;
    select(panel, 'Preset', presets.map(preset => [preset.id, preset.name]), focusedPreset,
      id => { focusedPreset = id; refresh(); });
    const node = state.selection;
    const rules = node?.rules ?? [];
    if (!rules.some(rule => rule.id === sourceRuleId)) sourceRuleId = rules[0]?.id ?? null;
    select(panel, 'Source rule on selected node', rules.map((rule, i) => [rule.id, 'Rule ' + (i + 1)]), sourceRuleId,
      id => { sourceRuleId = id; refresh(); });
    const source = () => rules.find(rule => rule.id === sourceRuleId);
    const current = () => state.listSequencePresets().find(preset => preset.id === focusedPreset);
    const label = doc.createElement('label'); label.textContent = 'Preset name';
    const name = doc.createElement('input'); name.value = current()?.name ?? 'New sequence'; label.append(name); panel.append(label);
    const receipt = doc.createElement('p'); receipt.setAttribute('role', 'status');
    function button(text, run) {
      const control = doc.createElement('button'); control.type = 'button'; control.textContent = text;
      control.onclick = () => {
        if (playing) return;
        try { const result = run(); if (result === false) return;
          refresh(); assetHooks.changed?.();
        } catch (error) { receipt.textContent = error.message; assetHooks.error?.(error.message); }
      };
      panel.append(control);
    }
    const captured = () => structuredClone(source() ? actionEntries(source().then)
      : [{ kind: 'moveBy', dx: 0, dy: 0, seconds: 1, easing: 'linear', queued: true }]);
    button('Create preset from source', () => {
      const id = crypto.randomUUID(); state.putSequencePreset({ id, name: name.value, actions: captured() }); focusedPreset = id;
    });
    button('Rename preset', () => { if (!current()) return false; state.putSequencePreset({ ...current(), name: name.value }); });
    button('Duplicate preset', () => { if (!current()) return false;
      const id = crypto.randomUUID(); state.putSequencePreset({ ...current(), id, name: name.value + ' copy' }); focusedPreset = id;
    });
    button('Update preset from source', () => { if (!current() || !source()) return false;
      state.putSequencePreset({ ...current(), actions: captured() });
    });
    button('Load preset into source for editing', () => {
      if (!current() || !source()) return false;
      return state.setRuleActions(node, sourceRuleId, current().actions);
    });
    button('Delete preset', () => { if (!current()) return false;
      const result = state.deleteSequencePreset(focusedPreset);
      if (!result.deleted) throw new Error(result.reason);
    });
    const help = doc.createElement('p'); help.textContent = 'Edit actions in a source rule below, then Create or Update. Load makes an explicit inline editing copy. Run preset rules keep shared identity. Referenced deletion and nesting are blocked.';
    panel.append(help, receipt); inspector.parentElement.insertBefore(panel, inspector);
  }

  // Refresh computed diagnostics after accepted edits without remounting the
  // focused input. Rebuild this list with the inspector, never with play data.
  const massReadouts=[];
  function massDiagnostic(element,node,suffix='') {
    const update=()=>{ element.textContent=massCenterReadout(node)+suffix; };
    massReadouts.push(update);update();
  }
  function syncMassReadouts() { for(const update of massReadouts)update(); }
  let focusedPreset = null;
  let sourceRuleId = null;

  /**
   * A small explicit door into compound data, backed by the public state API.
   * Numeric edits validate the entire replacement before writing. No half-valid
   * part list reaches physics or autosave. Parts affect contact, not artwork.
   * Each optional sensor checkbox edits only its own part through the same
   * atomic setter as code; body sensor overrides it without erasing the choice.
   * One-way part is an explicit override of the body default, including false.
   */
  function renderCollisionParts(node) {
    const panel = doc.createElement('fieldset'), title = doc.createElement('legend');
    title.textContent = 'Collision sub-shapes'; panel.append(title);
    const help = doc.createElement('p');
    const comReadout = doc.createElement('p');
    massDiagnostic(comReadout,node); panel.append(comReadout);
    help.textContent = 'Local rectangles replace collision only. Empty uses the visible shape. Sensor part detects without response. One-way part exposes local top only, sides and below pass. Body one-way is the default until a part overrides it. Code: state.setCollisionParts(node, [{x:0,y:0,w:100,h:64,oneWay:true,layer:"Shield",mass:10}]); Omit layer or mass to inherit the body. Part mass weights contact correction and angular inertia; optional Center of mass also uses it for the computed pivot. Gravity stays torque-free; joint translation uses body mass. Unknown part names fail closed and warn above.';
    panel.append(help);
    const parts = node.collisionParts ?? [];
    parts.forEach((part,index) => {
      const row = doc.createElement('fieldset'), legend = doc.createElement('legend');
      legend.textContent = 'Part ' + (index+1); row.append(legend);
      for (const [key,name] of [['x','X offset'],['y','Y offset'],['w','Width'],['h','Height']]) {
        const label = doc.createElement('label'), input = doc.createElement('input');
        input.type = 'number'; input.step = 'any'; input.value = part[key];
        input.setAttribute('aria-label','Part '+(index+1)+' '+name);
        input.oninput = () => {
          if (playing) return;
          const next = structuredClone(node.collisionParts);
          next[index][key] = input.valueAsNumber;
          const ok = state.setCollisionParts(node,next);
          input.setCustomValidity(ok ? '' : 'Offsets must be finite; dimensions must be positive.');
          if (ok) syncMassReadouts();
        };
        label.append(name,input); row.append(label);
      }
      // Blank deletes the override instead of freezing today's inherited value.
      const massLabel = doc.createElement('label'), mass = doc.createElement('input');
      mass.type = 'number'; mass.step = 'any'; mass.placeholder = 'Inherit body mass';
      mass.value = part.mass ?? '';
      mass.setAttribute('aria-label','Part '+(index+1)+' mass');
      mass.oninput = () => {
        if (playing) return;
        const next = structuredClone(node.collisionParts);
        if (mass.value === '') delete next[index].mass;
        else next[index].mass = mass.valueAsNumber;
        const ok = state.setCollisionParts(node,next);
        mass.setCustomValidity(ok ? '' : 'Mass must be positive and finite, or blank to inherit.');
        if (ok) syncMassReadouts();
        if (ok) assetHooks.changed?.();
      };
      massLabel.append('Part mass (blank inherits body)',mass); row.append(massLabel);
      // Blank is inheritance, not an explicit Default, so old projects stay sparse.
      const layerLabel = doc.createElement('label'), layer = doc.createElement('select');
      layer.setAttribute('aria-label','Part '+(index+1)+' layer');
      const inherit = doc.createElement('option'); inherit.value = ''; inherit.textContent = 'Inherit body layer';
      layer.append(inherit);
      const names = copyCollisionLayers(state.root.collisionLayers);
      if (part.layer !== undefined && !names.includes(part.layer)) names.push(part.layer);
      for (const name of names) {
        const option = doc.createElement('option'); option.value = name; option.textContent = name;
        layer.append(option);
      }
      layer.value = part.layer ?? '';
      layerLabel.append('Part layer',layer); row.append(layerLabel);
      layer.onchange = () => {
        if (playing) return;
        const next = structuredClone(node.collisionParts);
        if (layer.value) next[index].layer = layer.value;
        else delete next[index].layer;
        state.setCollisionParts(node,next); refresh(); assetHooks.changed?.();
      };
      // One part can detect freely while its siblings continue to support weight.
      const sensorLabel = doc.createElement('label'), sensor = doc.createElement('input');
      sensor.type = 'checkbox'; sensor.checked = part.sensor === true;
      sensorLabel.append('Sensor part',sensor); row.append(sensorLabel);
      sensor.onchange = () => {
        if (playing) return;
        const next = structuredClone(node.collisionParts);
        next[index].sensor = sensor.checked;
        state.setCollisionParts(node,next); assetHooks.changed?.();
      };
      // An explicit false is meaningful when the body default is one-way.
      const oneWayLabel = doc.createElement('label'), oneWay = doc.createElement('input');
      oneWay.type = 'checkbox';
      oneWay.checked = (part.oneWay ?? node.behaviors?.physics?.oneWay) === true;
      oneWay.setAttribute('aria-label','Part '+(index+1)+' one-way');
      oneWayLabel.append('One-way part',oneWay); row.append(oneWayLabel);
      oneWay.onchange = () => {
        if (playing) return;
        const next = structuredClone(node.collisionParts);
        next[index].oneWay = oneWay.checked;
        state.setCollisionParts(node,next); assetHooks.changed?.();
      };
      const remove = doc.createElement('button'); remove.type = 'button';
      remove.textContent = 'Remove part '+(index+1);
      remove.onclick = () => {
        if (playing) return;
        state.setCollisionParts(node,(node.collisionParts ?? []).filter((_,i)=>i!==index));
        refresh(); assetHooks.changed?.();
      };
      row.append(remove); panel.append(row);
    });
    const add = doc.createElement('button'); add.type = 'button'; add.textContent = 'Add collision part';
    add.onclick = () => {
      if (playing) return;
      const shape = node.shape;
      state.setCollisionParts(node,[...(node.collisionParts ?? []),{x:0,y:0,
        w:shape?.w ?? (shape?.r ? 2*shape.r : 100),h:shape?.h ?? (shape?.r ? 2*shape.r : 64)}]);
      refresh(); assetHooks.changed?.();
    };
    panel.append(add); inspector.append(panel);
  }

  function refresh() {
    massReadouts.length=0;
    renderPresetCatalog();
    renderAssets();
    renderVariables();
    renderTree();
    inspector.replaceChildren();
    // Project physics stays available even with no selected node. These controls
    // use the same atomic state API as code, autosave and workspace history.
    const physicsPanel = doc.createElement('fieldset');
    const physicsTitle = doc.createElement('legend');
    physicsTitle.textContent = 'Project physics'; physicsPanel.append(physicsTitle);
    for (const axis of ['x','y']) {
      const label = doc.createElement('label'), input = doc.createElement('input');
      input.type = 'number'; input.step = 'any';
      input.value = state.root.gravity?.[axis] ?? 0;
      label.append('Gravity '+axis.toUpperCase(),input); physicsPanel.append(label);
      input.onchange = () => {
        if (playing || !Number.isFinite(input.valueAsNumber)) return;
        state.setGravity({x:state.root.gravity?.x ?? 0,y:state.root.gravity?.y ?? 0,
          [axis]:input.valueAsNumber});
      };
    }
    // Keep layer management visible with no selection. Default is permanent.
    const layers = copyCollisionLayers(state.root.collisionLayers);
    const layerPanel = doc.createElement('fieldset'), layerTitle = doc.createElement('legend');
    layerTitle.textContent = 'Collision layers'; layerPanel.append(layerTitle);
    const addName = doc.createElement('input'), addLayer = doc.createElement('button');
    addName.setAttribute('aria-label','New collision layer'); addLayer.textContent = 'Add collision layer';
    addLayer.onclick = () => { if (!playing && state.addCollisionLayer(addName.value)) refresh(); };
    layerPanel.append(addName,addLayer);
    for (const name of layers) {
      const row = doc.createElement('div'), input = doc.createElement('input');
      input.value = name; input.setAttribute('aria-label','Rename layer '+name);
      input.disabled = name === 'Default' || playing;
      input.onchange = () => { if (!playing) { state.renameCollisionLayer(name,input.value); refresh(); } };
      row.append(input);
      if (name !== 'Default') {
        const remove = doc.createElement('button'); remove.textContent = 'Remove layer '+name;
        remove.onclick = () => { if (!playing && state.removeCollisionLayer(name)) refresh(); };
        row.append(remove);
      }
      layerPanel.append(row);
    }
    for (const warning of collisionLayerWarnings(state.root)) {
      const text = doc.createElement('p'); text.textContent = warning; text.setAttribute('role','status'); layerPanel.append(text);
    }
    const layerHelp = doc.createElement('p');
    layerHelp.textContent = 'Mutual permission is required. Empty means all. Unknown names interact with nothing. Code: state.addCollisionLayer(name); state.renameCollisionLayer(from,to); state.removeCollisionLayer(name); state.setCollisionFilter(node, {collisionLayer:"Default",collidesWithLayers:[]});';
    layerPanel.append(layerHelp); inspector.append(physicsPanel,layerPanel);
    const node = state.selection;
    if (!node) { const note = doc.createElement('p'); note.textContent = 'Select a shape to edit it.'; inspector.append(note); return; }
    // Walls and sensors have the same body-level filter door as physics bodies.
    if (node.shape && ['rect','circle'].includes(node.shape.kind)) {
      const panel = doc.createElement('fieldset'), title = doc.createElement('legend');
      title.textContent = 'Body collision filter'; panel.append(title);
      select(panel,'Collision layer', [...new Set([...layers,node.collisionLayer ?? 'Default'])].map(name=>[name,name]),
        node.collisionLayer ?? 'Default', collisionLayer => state.setCollisionFilter(node,{...node,collisionLayer}));
      const label = doc.createElement('label'), choices = doc.createElement('select');
      choices.multiple = true; choices.setAttribute('aria-label','Collides with layers');
      for (const name of [...new Set([...layers,...(node.collidesWithLayers ?? [])])]) {
        const option = doc.createElement('option'); option.value = name; option.textContent = name;
        option.selected = (node.collidesWithLayers ?? []).includes(name); choices.append(option);
      }
      choices.onchange = () => { if (!playing) state.setCollisionFilter(node,{...node,
        collidesWithLayers:Array.from(choices.options).filter(option=>option.selected).map(option=>option.value)}); };
      label.append('Collides with layers (empty means all)',choices); panel.append(label); inspector.append(panel);
    }
    const targets = state.selectionNodes.map(item => item.id);
    const group = targets.length > 1;
    if (group) {
      const note = doc.createElement('p');
      note.textContent = 'Group inspector: relative moves shift outer selected roots in parent-local coordinates. Typed deltas are exact; Move gestures use project snapping. Shared visual fields edit all selected nodes. Logic is a union: behaviors match by kind and rules by array slot. Logic fields show the first available copy, not necessarily a shared value. Edits change only edited settings on existing copies; missing items are skipped. Attach buttons replace that behavior on all nodes; Add rule appends one independent rule to each. Crowd names are numbered in tree order.';
      inspector.append(note);
    }
    if (!group) renderCollisionParts(node);
    const pos = node.transform.position;
    function field(label, type, value, apply, panel = inspector) {
      const wrapper = doc.createElement('label');
      const input = doc.createElement('input');
      input.type = type;
      if (type === 'number') input.step = 'any';
      input.value = value;
      // Update the model without replacing the focused field on every keystroke.
      input.oninput = () => {
        if (playing) return;
        apply(type === 'number' ? input.valueAsNumber : input.value);
        syncMassReadouts();
      };
      wrapper.append(label, input);
      panel.append(wrapper);
    }
    if (!group) {
    // The camera is a scene-wide choice; only the last selected node is edited.
    const followLabel = doc.createElement('label');
    const follow = doc.createElement('input');
    follow.type = 'checkbox';
    follow.checked = state.root.cameraTargetId === node.id;
    follow.onchange = () => {
      if (playing) return;
      if (follow.checked) state.setCameraTarget(node.id);
      else state.clearCameraTarget(node.id);
    };
    followLabel.append(follow, ' Camera follows this in play (one target only)');
    inspector.append(followLabel);
    field('Name', 'text', node.name, value => { state.renameNode(node, value); renderTree(); });
    }

    /** One completed crowd field edit is one history entry through shared state. */
    if (group) {
      const label = doc.createElement('label'), input = doc.createElement('input');
      input.type = 'text'; input.placeholder = 'Base name'; input.setAttribute('aria-label', 'Selection base name');
      input.onchange = () => { if (!playing) { state.renameSelection(input.value, targets); refresh(); } };
      label.append('Selection base name', input); inspector.append(label);
    }
    const tags = doc.createElement('fieldset'), legend = doc.createElement('legend');
    legend.textContent = 'Tag selection'; tags.append(legend);
    let proposedTag = '';
    field('Tag name', 'text', '', value => { proposedTag = value; }, tags);
    for (const [text, remove] of [['Add to selection', false], ['Remove from selection', true]]) {
      const button = doc.createElement('button'); button.type = 'button'; button.textContent = text;
      button.onclick = () => { if (!playing) { state.paintTag(proposedTag, remove, targets); refresh(); } };
      tags.append(button);
    }
    const tagHelp = doc.createElement('p');
    tagHelp.textContent = 'Case-sensitive tags. No outer spaces, braces or line breaks. Existing adds and absent removals do nothing.';
    tags.append(tagHelp); inspector.append(tags);
    const align = doc.createElement('fieldset'), alignTitle = doc.createElement('legend');
    alignTitle.textContent = 'Align'; align.append(alignTitle);
    for (const [mode, text] of [['left','Align left'], ['centerX','Align center X'], ['right','Align right'],
      ['top','Align top'], ['middleY','Align middle Y'], ['bottom','Align bottom'],
      ['horizontal','Distribute horizontally'], ['vertical','Distribute vertically']]) {
      const button = doc.createElement('button'); button.type = 'button'; button.textContent = text;
      button.disabled = targets.length < (['horizontal','vertical'].includes(mode) ? 3 : 2);
      button.onclick = () => {
        if (playing) return;
        const metrics = new Map(entries().filter(row => row.bounds).map(row => [row.node, row.bounds]));
        state.alignSelection(mode, targets, metrics); refresh();
      };
      align.append(button);
    }
    inspector.append(align);
    if (group) {
      // Relative fields avoid presenting the last node's coordinates as a group point.
      for (const axis of ['x', 'y']) {
        const label = doc.createElement('label');
        const input = doc.createElement('input');
        input.type = 'number'; input.step = 'any'; input.value = '0';
        input.onchange = () => {
          if (!playing) state.shiftSelection({ x: 0, y: 0, [axis]: input.valueAsNumber });
          input.value = '0';
        };
        label.append('Move group ' + axis.toUpperCase() + ' by', input);
        inspector.append(label);
      }
    } else {
      field('X', 'number', pos.x, x => state.moveNode(node, { x, y: pos.y }));
      field('Y', 'number', pos.y, y => state.moveNode(node, { x: pos.x, y }));
    }
    /**
     * Bind one shared field to the headless inspector operation.
     * @param {string} key Core property key.
     * @param {string} label Visible and accessible field label.
     * @param {string} type Input type when the values agree.
     */
    function groupField(key, label, type) {
      const current = state.readInspectorProperty(targets, key);
      if (!current.supported) return;
      const wrapper = doc.createElement('label');
      const input = doc.createElement('input');
      // A native color input cannot display an empty mixed value.
      input.type = current.mixed && type === 'color' ? 'text' : type;
      if (type === 'number') input.step = 'any';
      input.value = current.mixed ? '' : current.value;
      input.placeholder = current.mixed ? 'Mixed' : '';
      const caption = doc.createElement('span');
      caption.textContent = label + (current.mixed ? ' (mixed)' : '');
      // Commit on change rather than each keystroke so one field edit is one undo step.
      input.onchange = () => {
        if (playing) return;
        state.applyInspectorProperty(targets, key, type === 'number' ? input.valueAsNumber : input.value);
        const updated = state.readInspectorProperty(targets, key);
        caption.textContent = label + (updated.mixed ? ' (mixed)' : '');
        input.placeholder = updated.mixed ? 'Mixed' : '';
        input.value = updated.mixed ? '' : updated.value;
      };
      wrapper.append(caption, input);
      inspector.append(wrapper);
    }
    if (group) {
      groupField('rotation', 'Rotation (deg)', 'number');
      groupField('scaleX', 'Scale X', 'number');
      groupField('scaleY', 'Scale Y', 'number');
      for (const [key, label, type] of [['w', 'Width', 'number'], ['h', 'Height', 'number'],
        ['r', 'Radius', 'number'], ['color', 'Color', 'color']]) groupField(key, label, type);
    } else {
      const { rotation, scale } = node.transform;
      field('Rotation (deg)', 'number', rotation.z * 180 / Math.PI, value => state.rotateNode(node, value));
      field('Scale X', 'number', scale.x, value => state.scaleNode(node, value, scale.y));
      field('Scale Y', 'number', scale.y, value => state.scaleNode(node, scale.x, value));

      for (const [key, label] of [['w', 'Width'], ['h', 'Height'], ['r', 'Radius'], ['color', 'Color']]) {
        if (node.shape && Object.hasOwn(node.shape, key)) field(label, key === 'color' ? 'color' : 'number', node.shape[key],
          value => state.setShapeProperty(node, key, value));
      }
    }
    if (!group && node.shape?.kind === 'text') {
      field('Text template', 'text', node.shape.template, value => state.setTextTemplate(node, value));
      field('Font size', 'number', node.shape.fontSize, value => state.setShapeProperty(node, 'fontSize', value));
    }
    if (!group && node.shape?.kind !== 'text') select(inspector, 'Appearance', [['', 'Plain shape'], ...listAssets(state.root).map(asset => [asset.id, asset.name])],
      node.assetId ?? '', value => {
        if (!assignAsset(state.root, node, value || null)) return false;
        assetHooks.changed?.();
        return true;
      });
    if (group) renderGroupLogic(targets, node, field);
    else {
      renderBehaviors(node, field);
      field('Queue depth limit (blank means unlimited)', 'text', node.queueDepthLimit ?? '', value => {
        try { state.setQueueDepthLimit(node, value === '' ? undefined : Number(value)); }
        catch (error) { assetHooks.error?.(error.message); }
        refresh();
      });
      renderRules(node, field);
    }
  }
  /**
   * Adapt the existing single-node logic panels to one atomic group API call.
   * Union representatives are session-only, never attached to the scene.
   * Each completed field change is one history step, not one step per node.
   * @param {string[]} ids Explicit selected IDs for behavior and rule edits.
   * @param {object} focus Last selected node, used only for default appearance.
   * @param {Function} field Existing inspector input builder.
   */
  function renderGroupLogic(ids, focus, field) {
    const sample = { ...focus, ...state.readInspectorGroup(ids), group: true };
    const api = Object.create(state);
    function edit(operation, key, value, before) {
      const accepted = state.editInspectorGroup(ids, operation, key, value, before);
      if (accepted) Object.assign(sample, state.readInspectorGroup(ids));
      return accepted;
    }
    api.attachBehavior = (_, value) => edit('editBehavior', value.kind, value, sample.behaviors[value.kind]);
    api.detachBehavior = (_, kind) => edit('removeBehavior', kind);
    api.addRule = (_, value) => value.id?.startsWith('slot:')
      ? edit('editRule', Number(value.id.slice(5)), value, sample.rules.find(rule => rule.id === value.id))
      : edit('addRule', null, value);
    api.removeRule = (_, id) => edit('removeRule', Number(id.slice(5)));
    api.makeSpawnAction = (node, options) => state.makeSpawnAction(node === sample ? focus : node, options);
    // Preserve familiar fields while committing group settings only on change.
    const groupField = (label, type, value, apply, panel) => {
      field(label, type, value, apply, panel);
      const input = panel.lastElementChild?.querySelector('input') ?? panel.children[panel.children.length - 1].querySelector('input');
      input.onchange = input.oninput;
      input.oninput = null;
    };
    const library = [
      // Shared plain-data defaults feed both single and group inspector APIs.
      ['Physics', { kind: 'physics', mass: 1, bounce: 0, friction: 0, gravityScale: 1 }],
      ['Drift', { kind: 'drift', vx: 80, vy: 45 }], ['Bounce', { kind: 'bounce', vx: 80, vy: 45 }],
      ['Wander', { kind: 'wander', speed: 80, turn: 1 }], ['Seek', { kind: 'seek', speed: 80, target: '' }],
      ['Follow', { kind: 'follow', speed: 80, target: '', distance: 60 }], ['Pulse', { kind: 'pulse', speed: 0.5, amount: 0.2 }],
    ];
    for (const [label, value] of library) {
      const button = doc.createElement('button');
      button.type = 'button'; button.textContent = 'Attach ' + label + ' to all';
      button.onclick = () => { if (!playing && edit('addBehavior', value.kind, value)) refresh(); };
      inspector.append(button);
    }
    renderBehaviors(sample, groupField, api);
    renderRules(sample, groupField, api);
  }
  function select(panel, label, choices, value, apply) {
    const wrapper = doc.createElement('label');
    const control = doc.createElement('select');
    for (const [key, text] of choices) {
      const option = doc.createElement('option');
      option.value = key;
      option.textContent = text;
      control.append(option);
    }
    control.value = value;
    control.onchange = () => { if (!playing && apply(control.value)) refresh(); };
    wrapper.append(label, control);
    panel.append(wrapper);
  }

  /**
   * Render editable library settings for the selected node. All changes go
   * through the same attach and detach methods available to scripts.
   * @param {object} node Selected editable scene node.
   * @param {Function} field Shared inspector field builder.
   */
  function renderBehaviors(node, field, api = state) {
    const section = doc.createElement('section');
    section.className = 'behaviors';
    const title = doc.createElement('h3');
    title.textContent = 'Behaviors';
    section.append(title);
    if (!node.behaviors) {
      const empty = doc.createElement('p');
      empty.textContent = 'No behavior attached.';
      section.append(empty);
    }
    function button(label, action) {
      const control = doc.createElement('button');
      control.type = 'button';
      control.textContent = label;
      control.onclick = () => { if (!playing && action()) refresh(); };
      section.append(control);
    }
    const library = [
      // Shared plain-data defaults feed both single and group inspector APIs.
      ['Physics', { kind: 'physics', mass: 1, bounce: 0, friction: 0, gravityScale: 1 }],
      ['Drift', { kind: 'drift', vx: 80, vy: 45 }],
      ['Bounce', { kind: 'bounce', vx: 80, vy: 45 }],
      ['Wander', { kind: 'wander', speed: 80, turn: 1 }],
      ['Seek', { kind: 'seek', speed: 80, target: '' }],
      ['Follow', { kind: 'follow', speed: 80, target: '', distance: 60 }],
      ['Pulse', { kind: 'pulse', speed: 0.5, amount: 0.2 }],
    ];
    for (const [label, defaults] of library) {
      const { kind } = defaults;
      const behavior = node.behaviors?.[kind];
      if (!behavior) {
        if (!node.group) button('Attach ' + label, () => api.attachBehavior(node, defaults));
        continue;
      }
      if (Object.hasOwn(defaults, 'target')) {
        const others = api.listNodes().map(row => row.node).filter(other => other !== node);
        const choices = [['', 'None'], ...others.map((other, i) => [String(i), other.name])];
        const selected = others.findIndex(other => other.id === behavior.target);
        // Assign an ID only when a creator chooses a target, as with rules.
        if (behavior.target && selected < 0) choices.push(['missing', 'Missing node']);
        select(section, label + ' target', choices,
          selected >= 0 ? String(selected) : behavior.target ? 'missing' : '', value => {
            if (value === 'missing') return false;
            const other = value === '' ? null : others[Number(value)];
            if (other) other.id ??= crypto.randomUUID();
            return api.attachBehavior(node, { ...node.behaviors[kind], target: other?.id ?? '' });
          });
      }
      // The optional body flag overrides all parts, using the same validated API.
      if (kind === 'physics') {
        // Authoring policy only. Runtime sleep belongs to the disposable preview.
        const sleep = behavior.sleep && behavior.sleep !== true ? behavior.sleep : SLEEP_DEFAULTS;
        const sleepLabel=doc.createElement('label'), sleepToggle=doc.createElement('input');
        sleepToggle.type='checkbox'; sleepToggle.checked=!!behavior.sleep && sleep.enabled !== false;
        sleepToggle.setAttribute('aria-label','Sleep enabled'); sleepToggle.disabled=playing;
        sleepLabel.append('Sleep enabled',sleepToggle); section.append(sleepLabel);
        sleepToggle.onchange=()=>{
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],sleep:sleepToggle.checked ? {...sleep,enabled:true}:false});
          refresh();
        };
        if (sleepToggle.checked) for (const [key,label] of [['linearThreshold','Sleep linear threshold'],['angularThreshold','Sleep angular threshold'],['seconds','Sleep rest seconds']]) {
          field(label,'number',sleep[key],value=>api.attachBehavior(node,{...node.behaviors[kind],sleep:{...sleep,[key]:value}}),section);
        }
        const sleepHelp=doc.createElement('p');
        sleepHelp.textContent='Optional rest policy. Defaults: 0.01 world units/s, 0.001 rad/s, continuously for 0.5 simulation seconds. Gravity resting on collision counts. Active servo, glides, behaviors and awake joint partners prevent sleep. Movement sleeps; rules and obstacles remain. Play shows a display-only cyan rest readout. Code: state.attachBehavior(node,{...node.behaviors.physics,sleep:{enabled:true,linearThreshold:0.01,angularThreshold:0.001,seconds:0.5}}). Read readSleepState(node) from src/sleep.js. Play edits are disabled.';
        section.append(sleepHelp);

        // Plain nested data, shared with attachBehavior and project validation.
        // Read the latest record on every edit: sibling fields remain mounted.
        const servo = behavior.positionServo ?? {enabled:false,target:{x:0,y:0},speed:120,strength:360};
        const servoLabel = doc.createElement('label'), servoToggle = doc.createElement('input');
        servoToggle.type = 'checkbox'; servoToggle.checked = servo.enabled;
        servoToggle.setAttribute('aria-label','Position servo'); servoToggle.disabled = playing;
        servoLabel.textContent = 'Position servo'; servoLabel.append(servoToggle); section.append(servoLabel);
        servoToggle.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],positionServo:{...(node.behaviors[kind].positionServo ?? servo),enabled:servoToggle.checked}});
          refresh();
        };
        if (behavior.positionServo) {
          // A selector changes interpretation only, never silently converts coordinates.
          select(section,'Servo target space',[['world','World'],['local','Local']],
            servo.targetSpace ?? 'world',targetSpace => {
              const accepted=api.attachBehavior(node,{...node.behaviors[kind],
                positionServo:{...node.behaviors[kind].positionServo,targetSpace}});
              refresh(); return accepted;
            });
          // Anchor selects the aimed body point, independently of target space.
          select(section,'Servo target anchor',[['origin','Origin'],['com','Center of mass']],
            servo.targetAnchor ?? 'origin',targetAnchor => {
              const accepted=api.attachBehavior(node,{...node.behaviors[kind],
                positionServo:{...node.behaviors[kind].positionServo,targetAnchor}});
              refresh(); return accepted;
            });
          for (const axis of ['x','y']) field('Servo target '+axis.toUpperCase()+' '+(servo.targetSpace ?? 'world'), 'number', servo.target[axis], value =>
            api.attachBehavior(node,{...node.behaviors[kind],positionServo:{...node.behaviors[kind].positionServo,target:{...node.behaviors[kind].positionServo.target,[axis]:value}}}),section);
          for (const key of ['speed','strength']) field('Servo '+key,'number',servo[key],value =>
            api.attachBehavior(node,{...node.behaviors[kind],positionServo:{...node.behaviors[kind].positionServo,[key]:value}}),section);
        }
        const servoHelp = doc.createElement('p');
        servoHelp.textContent = 'Target in transform units: Origin aims the origin; Center of mass aims the active COM, or origin when COM is off. Space and anchor are independent. The cyan target is the destination of the chosen point; the COM crosshair shows the current COM. World is fixed; Local uses the full parent frame (rotation and scale included). Parentless Local equals World. Changing space reinterprets the same numbers. Speed in units per second (120), strength in units per second squared (360). A moving parent carries the child first; the servo corrects relative Drift within its caps. A fast parent is not clamped by servo speed. Excess pushes yield then return. No torque. Position glides win. Code: state.attachBehavior(node, {...node.behaviors.physics, positionServo:{enabled:true,target:{x:300,y:200},targetSpace:"local",speed:120,strength:360}}); The selected target marker is display-only, like hinge gizmos.';
        section.append(servoHelp);
        // Both authoring doors replace the same validated behavior atomically.
        const angularLabel = doc.createElement('label'), angular = doc.createElement('input');
        angular.type = 'checkbox'; angular.checked = behavior.angularResponse === true;
        angularLabel.append('Angular response',angular); section.append(angularLabel);
        angular.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],angularResponse:angular.checked});
        };
        // A boolean selects the pivot; computed coordinates are never authored.
        const comLabel = doc.createElement('label'), com = doc.createElement('input');
        com.type = 'checkbox'; com.checked = behavior.centerOfMass === true;
        com.setAttribute('aria-label','Center of mass'); com.disabled = playing;
        comLabel.append('Center of mass',com); section.append(comLabel);
        com.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],centerOfMass:com.checked});
          refresh();
        };
        const comHelp = doc.createElement('p');
        massDiagnostic(comHelp,node,' Requires Angular response. Base mass at local zero plus each part mass at its X,Y center, no area weighting. Marker is display-only. Code: state.attachBehavior(node, {...node.behaviors.physics, angularResponse:true, centerOfMass:true}); Read: centerOfMass(node) from src/mass-properties.js.');
        section.append(comHelp);
        // Traction uses the same validator as scripted authoring and codecs.
        const tractionLabel = doc.createElement('label'), traction = doc.createElement('input');
        traction.type = 'checkbox'; traction.checked = behavior.traction === true;
        tractionLabel.append('Traction',traction); section.append(tractionLabel);
        traction.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],traction:traction.checked});
        };
        const tractionHelp = doc.createElement('p');
        tractionHelp.textContent = 'Traction couples spin and Drift at solid contacts. Requires Angular response and friction. Code: state.attachBehavior(node, {kind:"physics", angularResponse:true, traction:true, friction:1, spin:1}); Active pivot arms determine rolling speed. Gravity is torque-free; hinges can apply torque.';
        section.append(tractionHelp);

        /** Rolling resistance is optional plain physics data, never a rule action. */
        const rollingLabel = doc.createElement('label'), rolling = doc.createElement('input');
        rolling.type = 'checkbox'; rolling.checked = behavior.rollingResistance > 0;
        rollingLabel.append('Rolling resistance',rolling); section.append(rollingLabel);
        rolling.onchange = () => {
          // Read current siblings: changing traction must not reset the coefficient.
          if (!playing && api.attachBehavior(node,{...node.behaviors[kind],
            rollingResistance:rolling.checked ? 12 : false})) refresh();
        };
        if (behavior.rollingResistance > 0) field('Rolling deceleration','number',
          behavior.rollingResistance,value=>api.attachBehavior(node,{...node.behaviors[kind],
            rollingResistance:value}),section);
        const rollingHelp = doc.createElement('p');
        rollingHelp.textContent = 'Needs active Traction, Angular response and nonzero friction at a solid contact. Resists matched rolling, not sliding. Deceleration is world units per second squared; default 12 gently stops a 60 units/s roll in 5 seconds. Larger stops faster; capped at rest without reversal. Code: state.attachBehavior(node, {...node.behaviors.physics, rollingResistance:12}); False or absent is off. No new rules action.';
        section.append(rollingHelp);


        field('Spin (rad/s)', 'number', behavior.spin ?? 0, value =>
          api.attachBehavior(node,{...node.behaviors[kind],spin:value}),section);
        const angularHelp = doc.createElement('p');
        angularHelp.textContent = 'Origin-based by default; Center of mass opts into the computed pivot. Opt in for spin and impact torque. Code: state.attachBehavior(node, {kind:"physics", angularResponse:true, spin:1}); Spin is radians per second; gravity applies no torque; hinges may apply torque.';
        section.append(angularHelp);
        const wrapper = doc.createElement('label'), input = doc.createElement('input');
        input.type = 'checkbox'; input.checked = behavior.sensor === true;
        wrapper.append('Physics sensor',input); section.append(wrapper);
        input.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],sensor:input.checked});
        };
        const help = doc.createElement('p');
        help.textContent = 'Sensor detects without response. Code: state.attachBehavior(node, {kind:"physics", sensor:true}); Parts: state.setCollisionParts(node, [{x:0,y:0,w:100,h:64,sensor:true}]);';
        section.append(help);
        const oneWayLabel = doc.createElement('label'), oneWay = doc.createElement('input');
        oneWay.type = 'checkbox'; oneWay.checked = behavior.oneWay === true;
        oneWayLabel.append('One-way physics body',oneWay); section.append(oneWayLabel);
        oneWay.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],oneWay:oneWay.checked});
        };
        const oneWayHelp = doc.createElement('p');
        oneWayHelp.textContent = 'Only composed local top supports a landing. Sides and below pass with detection. Sensors remain pure detection. Code: state.attachBehavior(node, {kind:"physics", oneWay:true}); Part override: state.setCollisionParts(node, [{x:0,y:0,w:100,h:64,oneWay:false}]); Use a Drop through one-way platforms rule to deliberately pass.';
        section.append(oneWayHelp);
      }
      for (const axis of Object.keys(defaults).filter(key => typeof defaults[key] === 'number')) {
        // Read the latest data so editing the second axis keeps the first edit.
        field(label + ' ' + axis, 'number', behavior[axis] ?? defaults[axis], value =>
          api.attachBehavior(node, { ...node.behaviors[kind], [axis]: value }), section);
      }
      button('Remove ' + label, () => api.detachBehavior(node, kind));
    }
    inspector.append(section);
  }
  /** Capture only while the binder owns focus, without a global editor listener.
   * @param {HTMLButtonElement} control Capture button for one rule.
   * @param {Function} save Accept the physical code and display label.
   */
  function bindKey(control, save) {
    const original = control.textContent;
    let active = false;
    control.onclick = () => {
      if (playing) return;
      active = !active;
      control.focus();
      control.textContent = active ? 'Press a key now (or click to cancel)' : original;
    };
    control.onblur = () => {
      active = false;
      control.textContent = original;
    };
    control.onkeydown = event => {
      if (!active || playing || !event.code || event.code === 'Unidentified') return;
      event.preventDefault();
      event.stopPropagation();
      // Ignore the activation key's repeats. A fresh press can bind any code.
      if (event.repeat) return;
      active = false;
      const labels = { ' ': 'Space', ArrowUp: 'Up Arrow', ArrowDown: 'Down Arrow',
        ArrowLeft: 'Left Arrow', ArrowRight: 'Right Arrow' };
      const visible = event.key && !['Unidentified', 'Dead', 'Process'].includes(event.key);
      const label = labels[event.key] ?? (visible ? event.key : event.code.replace(/([a-z])([A-Z])/g, '$1 $2'));
      // Physical code, not the layout-dependent label, is the matching identity.
      if (save(event.code, label)) refresh();
      else control.textContent = original;
    };
  }

  /** Render attached rules and preserve focus during inline parameter edits.
   * @param {object} node Selected scene node.
   * @param {Function} field Shared inspector input builder.
   */
  // UI-only choice, never a saved action flag. Unequal factors always show both axes.
  const separateScaleFactors = new Set();
  /**
   * Render visual rules against the shared authoring API. Scale by defaults to
   * one shared factor; separate factors expose the existing XY scale shape.
   * @param {object} node Selected scene node.
   * @param {Function} field Inspector field builder.
   * @param {object} api Shared scene editing operations.
   */
  function renderRules(node, field, api = state) {
    const section = doc.createElement('section');
    section.className = 'behaviors';
    const title = doc.createElement('h3');
    title.textContent = 'Rules';
    section.append(title);
    // Focus supplies Copy; Paste always appends to all explicit selected nodes.
    for (const [text, operation] of [['Copy rules', 'copyRules'], ['Paste rules', 'pasteRules']]) {
      const button = doc.createElement('button'); button.type = 'button'; button.textContent = text;
      button.disabled = operation === 'pasteRules' && !state.canPasteRules;
      button.onclick = () => { if (!playing) { state[operation](); refresh(); } };
      section.append(button);
    }
    const actions = [['setServoSpeed', 'Set servo speed'], ['setServoStrength', 'Set servo strength'], ['setServoTarget', 'Set servo target'], ['changeColor', 'Change color'], ['destroy', 'Destroy'], ['dropThroughOneWay', 'Drop through one-way platforms'], ['setJointMotorSpeed', 'Set joint motor speed'], ['stop', 'Stop'],
      ['reverse', 'Reverse'], ['push', 'Push'], ['spawn', 'Spawn'], ['moveBy', 'Move by'], ['moveTo', 'Move to'],
      ['rotateBy', 'Rotate by'], ['rotateTo', 'Rotate to'], ['scaleTo', 'Scale to'], ['scaleBy', 'Scale by'], ['cancelQueuedByLabel', 'Cancel queued by label'], ['runPreset', 'Run preset'],
      ['setVariable', 'Set variable'], ['changeVariable', 'Change variable'], ['appendVariable', 'Append to variable']];
    // Numeric-only actions never offer string targets. A rejected edit restores the UI.
    const definitions = api.listVariables();
    const typeOf = name => definitions.find(v => v.name === name)?.type ?? 'number';
    const literal = name => typeOf(name) === 'string' ? '' : 0;
    const firstVariable = kind => definitions.find(v => kind !== 'changeVariable' || (v.type ?? 'number') === 'number')?.name ?? 'missing';
    const defaultCondition = variable => ({ kind: typeOf(variable) === 'string' ? 'isExactly' : 'exactly', variable, value: literal(variable) });
    const sounds = listSounds(api.root);
    if (sounds.length || node.rules?.some(rule => rule.then.kind === 'playSound')) actions.push(['playSound', 'Play sound']);
    const others = api.listNodes().map(row => row.node).filter(other => other !== node);
    function button(panel, label, apply) {
      const control = doc.createElement('button');
      control.type = 'button';
      control.textContent = label;
      control.onclick = () => { if (!playing && apply()) refresh(); };
      panel.append(control);
    }

    /** Share selector controls between edge events and persistent state tests. */
    function overlapFilter(panel, value, update) {
      const filter = value.filter ?? 'name';
      select(panel, 'Overlap filter', [['any', 'Any node'], ['name', 'Exact node name'], ['tag', 'Tag']],
        filter, filter => update({ filter, name: '', tag: '' }));
      // Collision targets offer existing names and tags as a working picker.
      // The text field remains available for a target that will be spawned later.
      if (['collidesWith','separatesFrom'].includes(value.kind) && filter !== 'any') {
        const key = filter === 'tag' ? 'tag' : 'name';
        const values = [...new Set(others.flatMap(other => key === 'tag' ? other.tags ?? [] : [other.name]))];
        const current = value[key] ?? '';
        if (current && !values.includes(current)) values.push(current);
        select(panel,'Collision target',[['','Any body'],...values.filter(Boolean).map(text => [text,text])],
          current,text => update({[key]:text}));
      }
      if (filter === 'name') field('Other node name (blank means any)', 'text', value.name ?? '', name => update({ name }), panel);
      if (filter === 'tag') field('Other node tag (blank means any)', 'text', value.tag ?? '', tag => update({ tag }), panel);
    }

      function variableChoices(name, numbersOnly = false, stringsOnly = false) {
        const variables = definitions.filter(v => (!numbersOnly || (v.type ?? 'number') === 'number') && (!stringsOnly || v.type === 'string')).map(v => [v.name, v.name]);
        return variables.some(([key]) => key === name) ? variables : [...variables, [name, '(missing or incompatible) ' + name]];
      }

    /** Render leaf action fields once for both legacy actions and ordered sequences. */
    function actionEditor(panel, rule, current, edit) {
      select(panel, 'Then', actions, rule.then.kind, kind => edit({ then: kind === 'spawn' ? api.makeSpawnAction(node)
        : kind === 'setServoSpeed' ? setServoSpeedAction(120)
        : kind === 'setServoStrength' ? setServoStrengthAction(360)
        : kind === 'setServoTarget' ? setServoTargetAction({x:700,y:300})
        : kind === 'setJointMotorSpeed' ? jointMotorSpeedAction(90)
        : kind === 'playSound' ? { kind, soundId: sounds[0]?.id ?? 'missing' }
        : ['setVariable', 'changeVariable', 'appendVariable'].includes(kind) ? { kind, variable: firstVariable(kind), value: literal(firstVariable(kind)) }
        : kind === 'moveBy' ? { kind, dx: 0, dy: 0, seconds: 1, easing: 'linear' }
        : kind === 'moveTo' ? { kind, x: 0, y: 0, seconds: 1, easing: 'linear' }
        : kind === 'rotateBy' || kind === 'rotateTo' ? { kind, degrees: 0, seconds: 1, easing: 'linear' }
        : kind === 'scaleTo' || kind === 'scaleBy' ? { kind, x: 1, y: 1, seconds: 1, easing: 'linear' }
        : kind === 'cancelQueuedByLabel' ? { kind, label: 'sequence' }
        : kind === 'runPreset' ? { kind, presetId: listSequencePresets(state.root)[0]?.id ?? 'missing' }
        : kind === 'push' ? { kind, vx: 0, vy: 0 }
        : kind === 'changeColor' ? { kind, color: node.shape?.color ?? '#000000' } : { kind } }));
      // Blank editor text removes the selector, preserving legacy owner behavior.
      // Keep a not-yet-filled selector kind in the control, not in project data.
      if (rule.then && !['setJointMotorSpeed','setServoTarget','setServoSpeed','setServoStrength'].includes(rule.then.kind)) {
        let targetKind = rule.then.target?.kind ?? 'name';
        select(panel, 'Target matching', [['name', 'Exact node name'], ['tag', 'Node tag']], targetKind, kind => {
          targetKind = kind;
          if (current().then.target) edit({ then: { ...current().then,
            target: { kind, value: current().then.target.value } } });
        });
        field('Target (blank means this node)', 'text', rule.then.target?.value ?? '', value => {
          const { target, ...then } = current().then;
          edit({ then: value === '' ? then : { ...then, target: { kind: targetKind, value } } });
        }, panel);
      }
      if (['setServoSpeed','setServoStrength'].includes(rule.then.kind)) {
        // Both controls build the same validated leaf used by code and presets.
        const speed = rule.then.kind === 'setServoSpeed';
        const build = speed ? setServoSpeedAction : setServoStrengthAction;
        const label = speed ? 'Servo speed' : 'Servo strength';
        select(panel,label+' write',[['unchanged','Leave unchanged'],['set','Set value']],
          rule.then.value === undefined ? 'unchanged' : 'set',value =>
            edit({then:build(value === 'unchanged' ? undefined : speed ? 120 : 360)}));
        if (rule.then.value !== undefined) field(label,'number',rule.then.value,value => {
          if (!Number.isFinite(value) || value <= 0) return;
          edit({then:build(value)});
        },panel);
        const help = doc.createElement('p');
        help.textContent = 'Tunes this node own existing position servo, even when off. Positive finite '+
          (speed ? 'world units per second.' : 'world units per second squared.')+
          ' Leave unchanged writes nothing. Keeps target, target space, enabled state and Drift. No wake from tuning alone. Steering uses the new cap next movement pass. Play writes affect only the preview; Stop keeps authored tuning. A live serialized snapshot retains its tuning, like setServoTarget.';
        panel.append(help);
        const code = doc.createElement('pre');
        const name = speed ? 'setServoSpeedAction' : 'setServoStrengthAction';
        code.textContent = 'import { '+name+' } from "./src/servo-actions.js";\nstate.addRule(node, {when:{kind:"key",code:"KeyT",label:"t",mode:"tapped"}, then:'+name+'('+
          (rule.then.value === undefined ? '' : rule.then.value)+')});';
        panel.append(code);
      }
      if (rule.then.kind === 'setServoTarget') {
        // Coordinates belong to this actor, never the generic recipient selector.
        select(panel,'Servo action target space',[['unchanged','Leave unchanged'],['world','World'],['local','Local']],
          rule.then.targetSpace ?? 'unchanged',value => {
            const leaf=current().then;
            return edit({then:setServoTargetAction(leaf.target,{on:leaf.on,targetAnchor:leaf.targetAnchor,
              ...(value !== 'unchanged' && {targetSpace:value})})});
          });
        select(panel,'Servo action target anchor',[['unchanged','Leave unchanged'],['origin','Origin'],['com','Center of mass']],
          rule.then.targetAnchor ?? 'unchanged',value => {
            const leaf=current().then;
            return edit({then:setServoTargetAction(leaf.target,{on:leaf.on,targetSpace:leaf.targetSpace,
              ...(value !== 'unchanged' && {targetAnchor:value})})});
          });
        for (const axis of ['x','y']) field('Servo target '+axis.toUpperCase()+' '+(rule.then.targetSpace ?? 'unchanged space'), 'number', rule.then.target[axis], value => {
          if (!Number.isFinite(value)) return;
          const leaf = current().then;
          edit({then:setServoTargetAction({...leaf.target,[axis]:value},{on:leaf.on,targetSpace:leaf.targetSpace,targetAnchor:leaf.targetAnchor})});
        }, panel);
        select(panel, 'Servo on', [['unchanged','Leave unchanged'],['on','On'],['off','Off']],
          rule.then.on === undefined ? 'unchanged' : rule.then.on ? 'on' : 'off', value =>
            edit({then:setServoTargetAction(current().then.target,
              {targetSpace:current().then.targetSpace,targetAnchor:current().then.targetAnchor,...(value === 'unchanged' ? {} : {on:value === 'on'})})}));
        const help = doc.createElement('p');
        help.textContent = 'Sets this node own position servo target. Anchor is Origin or Center of mass, independent of space. Leave unchanged preserves anchor, defaulting to Origin on first use. COM-off uses origin. Anchor-only tuning never wakes. World is fixed; Local composes through the full parent frame and parentless Local equals World. Leave unchanged preserves the existing space, defaulting to World on first use. Requires Physics. First use creates enabled true, speed 120 and strength 360 unless Off is selected, which is a harmless no-op without a servo. Unchanged preserves an existing enabled state. Existing speed, strength and omitted targetSpace survive. Rules steer next movement pass. Off releases immediately with Drift retained. The servo owns immovable warnings.';
        panel.append(help);
        const code = doc.createElement('pre');
        code.textContent = 'import { setServoTargetAction } from "./src/servo-actions.js";\nstate.addRule(node, {when:{kind:"key",code:"KeyT",label:"t",mode:"tapped"}, then:setServoTargetAction('
          + JSON.stringify(rule.then.target) + ',' + JSON.stringify({...(rule.then.on !== undefined && {on:rule.then.on}),...(rule.then.targetSpace !== undefined && {targetSpace:rule.then.targetSpace}),...(rule.then.targetAnchor !== undefined && {targetAnchor:rule.then.targetAnchor})}) + ')});';
        panel.append(code);
      }
      if (rule.then.kind === 'setJointMotorSpeed') {
        // Explicit kind keeps linear world units separate from legacy hinge degrees.
        const linear=rule.then.jointKind==='SLIDER',factor=linear?1:180/Math.PI;
        const authorSpeed=()=>current().then.speed*(current().then.jointKind==='SLIDER'?1:180/Math.PI);
        select(panel,'Motor joint kind',[['HINGE','Hinge'],['SLIDER','Slider']],
          rule.then.jointKind??'HINGE',jointKind=>edit({then:jointMotorSpeedAction(authorSpeed(),
            {jointKind,on:current().then.on,jointName:current().then.jointName})}));
        field(linear?'Motor speed (units/s)':'Motor speed (degrees/s)', 'number', rule.then.speed*factor, speed =>
          Number.isFinite(speed) && edit({then:jointMotorSpeedAction(speed,
            {on:current().then.on,jointKind:current().then.jointKind,jointName:current().then.jointName})}), panel);
        // Three states preserve absence rather than silently enabling an old motor.
        select(panel, 'Motor on', [['unchanged','Leave unchanged'],['on','On'],['off','Off']],
          rule.then.on === undefined ? 'unchanged' : rule.then.on ? 'on' : 'off', value =>
            edit({then:jointMotorSpeedAction(authorSpeed(),{jointKind:current().then.jointKind,jointName:current().then.jointName,
              ...(value !== 'unchanged' && {on:value === 'on'})})}));
        // Use project names, retaining a stale selection visibly like other selectors.
        const names=(state.root.joints??[]).filter(j=>j.name?.trim()).map(j=>[j.name,j.name]);
        if(rule.then.jointName && !names.some(([name])=>name===rule.then.jointName))
          names.push([rule.then.jointName,rule.then.jointName+' (missing joint)']);
        select(panel,'Motor joint name',[['','All attached of selected kind'],...names],
          rule.then.jointName??'',jointName=>edit({then:jointMotorSpeedAction(authorSpeed(),
            {jointKind:current().then.jointKind,on:current().then.on,...(jointName && {jointName})})}));
        const help = doc.createElement('p');
        help.textContent = 'Sets every live joint of the selected kind attached to this node at either endpoint, or only the exact named joint when selected. Kind must still match to preserve units. A plain joint gets an enabled motor and default strength 360 in authoring units. No match warns once. Rules affect the next movement pass. Zero with the motor on brakes relative velocity to zero and holds. Off stores speed for later; unchanged preserves an existing enabled state. Sliders use B minus A world units/s, hinges degrees/s.';
        panel.append(help);
        const code = doc.createElement('pre');
        code.textContent = 'import { jointMotorSpeedAction } from "./src/joints.js";\nstate.addRule(node, {when:{kind:"key",code:"KeyO",label:"o",mode:"tapped"}, then:jointMotorSpeedAction('
          + (rule.then.speed*factor) + ', ' + JSON.stringify({jointKind:rule.then.jointKind,on:rule.then.on,jointName:rule.then.jointName}) + ')});';
        panel.append(code);
      }
      if (rule.then.kind === 'dropThroughOneWay') {
        // Explain the exact shared command where creators choose the action.
        const help = doc.createElement('p');
        help.textContent = 'Refresh one runtime pass for at most thirty collision frames, ending earlier when fully clear. No impulse; gravity or Drift must carry the fall. Solids still block. Code: dropThroughOneWay(world, ownerId, {target:{kind:"tag",value:"players"}}); Omit options for self. Optional queued:true waits in the capped position FIFO; no looping.';
        panel.append(help);
      }
      if (rule.then.kind === 'runPreset') {
        const presets = listSequencePresets(state.root).map(preset => [preset.id, preset.name]);
        if (!presets.some(([id]) => id === rule.then.presetId)) presets.push([rule.then.presetId, '(missing preset)']);
        select(panel, 'Sequence preset', presets, rule.then.presetId,
          presetId => edit({ then: { ...current().then, presetId } }));
      }
      if (['setVariable', 'changeVariable', 'appendVariable'].includes(rule.then.kind)) {
        select(panel, 'Variable', variableChoices(rule.then.variable, rule.then.kind === 'changeVariable'), rule.then.variable,
          variable => edit({ then: { ...current().then, variable, value: literal(variable) } }));
        const text = typeOf(rule.then.variable) === 'string';
        field(rule.then.kind === 'appendVariable' ? 'Append template' : text ? 'Text literal' : 'Number', text || rule.then.kind === 'appendVariable' ? 'text' : 'number', rule.then.value, value => edit({ then: { ...current().then, value } }), panel);
      }
      if (rule.then.kind === 'changeColor') field('Color', 'color', rule.then.color,
        color => edit({ then: { ...current().then, kind: 'changeColor', color } }), panel);
      if (rule.then.kind === 'push') for (const axis of ['vx', 'vy']) {
        field(axis, 'number', rule.then[axis], value => edit({ then: { ...current().then, [axis]: value } }), panel);
      }
      // Reuse inspector fields so inline edits keep the latest sibling values.
      if (['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy'].includes(rule.then.kind)) {
        const axes = rule.then.kind === 'moveBy' ? [['dx', 'Delta X'], ['dy', 'Delta Y']]
          : rule.then.kind.startsWith('rotate') ? [['degrees', 'Degrees']]
          : rule.then.kind === 'scaleTo' ? [['x', 'Scale X'], ['y', 'Scale Y']]
          : [['x', 'X'], ['y', 'Y']];
        if (rule.then.kind === 'scaleBy') {
          const separate = separateScaleFactors.has(rule.id) || rule.then.x !== rule.then.y;
          const label = doc.createElement('label');
          const toggle = doc.createElement('input');
          toggle.type = 'checkbox'; toggle.checked = separate;
          toggle.addEventListener('change', () => {
            if (toggle.checked) { separateScaleFactors.add(rule.id); refresh(); }
            else {
              separateScaleFactors.delete(rule.id);
              if (edit({ then: { ...current().then, y: current().then.x } })) refresh();
            }
          });
          const caption = doc.createElement('span'); caption.textContent = 'Separate factors';
          label.append(toggle, caption); panel.append(label);
          if (!separate) {
            field('Factor', 'number', rule.then.x, value =>
              edit({ then: { ...current().then, x: value, y: value } }), panel);
            axes.length = 0;
          } else axes.splice(0, axes.length, ['x', 'Factor X'], ['y', 'Factor Y']);
        }
        for (const [key, label] of [...axes, ['seconds', 'Seconds']]) {
          field(label, 'number', rule.then[key], value =>
            edit({ then: { ...current().then, [key]: value } }), panel);
        }
        select(panel, 'Easing', [['linear', 'Linear'], ['ease-in', 'Ease in'],
          ['ease-out', 'Ease out'], ['smooth', 'Smooth (ease in out)']], rule.then.easing,
          easing => edit({ then: { ...current().then, easing } }));
      }
      if (['dropThroughOneWay', 'moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy'].includes(rule.then.kind)) {
        // Drop uses the position FIFO without becoming a transform or loop.
        // Use the same validated action edit path as numeric and easing fields.
        const label = doc.createElement('label');
        const wait = doc.createElement('input');
        wait.type = 'checkbox';
        wait.checked = rule.then.queued === true;
        wait.onchange = () => {
          const then = { ...current().then };
          if (wait.checked) then.queued = true;
          else { delete then.queued; delete then.label; delete then.loop; }
          // Queueing changes which metadata controls exist, not just values.
          if (edit({ then })) refresh();
        };
        const channelName = rule.then.kind === 'dropThroughOneWay' || rule.then.kind.startsWith('move') ? 'move'
          : rule.then.kind.startsWith('rotate') ? 'rotation' : 'scale';
        label.append(wait, 'Wait for the current ' + channelName + ' to finish');
        panel.append(label);
        // Metadata is stored only on queued actions, never on a hidden plan.
        if (rule.then.queued) {
          field('Queue label (optional)', 'text', rule.then.label ?? '', value => {
            const then = { ...current().then };
            if (value === '') delete then.label;
            else then.label = value;
            edit({ then });
          }, panel);
          if (rule.then.kind !== 'dropThroughOneWay') {
          const loopLabel = doc.createElement('label');
          const loop = doc.createElement('input');
          loop.type = 'checkbox';
          loop.checked = rule.then.loop === true;
          loop.onchange = () => {
            const then = { ...current().then };
            if (loop.checked) then.loop = true;
            else delete then.loop;
            edit({ then });
          };
          loopLabel.append(loop, 'Loop at the back of this channel queue');
          panel.append(loopLabel);
          }
        }
      }
      if (rule.then.kind === 'cancelQueuedByLabel') {
        field('Queue label to cancel', 'text', rule.then.label,
          label => edit({ then: { ...current().then, label } }), panel);
      }
      if (rule.then.kind === 'playSound') {
        const choices = sounds.map(sound => [sound.id, sound.name]);
        if (!sounds.some(sound => sound.id === rule.then.soundId)) choices.unshift([rule.then.soundId, '(missing sound)']);
        select(panel, 'Sound', choices, rule.then.soundId, soundId => edit({ then: { ...current().then, soundId } }));
        field('Sound cooldown (ms)', 'number', rule.then.cooldown ?? (rule.when.kind === 'touch' ? TOUCH_SPAWN_COOLDOWN : 0),
          cooldown => edit({ then: { ...current().then, cooldown: Number.isNaN(cooldown) ? undefined : cooldown } }), panel);
      }
      if (rule.then.kind === 'spawn') {
        // The saved capture is authoritative; source edits require recapture.
        const recipeInfo = doc.createElement('p');
        const recipeCount = rule.then.template.jointRecipes?.length ?? 0;
        recipeInfo.textContent = 'Captured joints: '+recipeCount
          +'. Internal links rebind to each newborn assembly. External links are not captured.';
        panel.append(recipeInfo);
        // One space controls both offset and birth velocity, never two hidden modes.
        select(panel, 'Spawn origin', [['', 'Legacy anchor'], ['owner', 'Acting node world position']],
          rule.then.atOwner ? 'owner' : '', value => {
            const { atOwner, ...then } = current().then;
            return edit({ then: value === 'owner' ? { ...then, atOwner: true } : then });
          });
        select(panel, 'Spawn space', [['', 'Legacy placement'], ['world', 'World'], ['local', 'Owner local']],
          rule.then.space ?? '', value => {
            const { space, ...then } = current().then;
            return edit({ then: value ? { ...then, space: value } : then });
          });
        select(panel, 'Initial velocity', [['', 'Template Drift unchanged'], ['set', 'Set Drift at birth']],
          rule.then.initialVelocity ? 'set' : '', value => {
            const { initialVelocity, ...then } = current().then;
            return edit({ then: value ? { ...then, initialVelocity: { x: 0, y: 0 } } : then });
          });
        if (rule.then.initialVelocity) for (const axis of ['x', 'y']) {
          field('Initial velocity ' + axis.toUpperCase(), 'number', rule.then.initialVelocity[axis], value =>
            edit({ then: { ...current().then, initialVelocity: { ...current().then.initialVelocity, [axis]: value } } }), panel);
        }
        // Parent selectors use the same plain data and controls as action targets.
        // Blank removes the field entirely so old root spawning stays unchanged.
        let parentKind = rule.then.parent?.kind ?? 'name';
        select(panel, 'Parent matching', [['name', 'Exact node name'], ['tag', 'Node tag']], parentKind, kind => {
          parentKind = kind;
          if (current().then.parent) edit({ then: { ...current().then,
            parent: { kind, value: current().then.parent.value } } });
        });
        field('Parent (blank means scene root)', 'text', rule.then.parent?.value ?? '', value => {
          const { parent, ...then } = current().then;
          edit({ then: value === '' ? then : { ...then, parent: { kind: parentKind, value } } });
        }, panel);
        // Replacing the source takes a new snapshot; ordinary edits never recapture it.
        const sources = api.listNodes().map(row => row.node);
        select(panel, 'Spawn source', [['', 'Snapshot: ' + rule.then.template.name],
          ...sources.map((source, i) => [String(i), source.name])], '', value => value !== ''
          && edit({ then: api.makeSpawnAction(sources[Number(value)], current().then) }));
        for (const [key, label] of [['x', 'Spawn X offset'], ['y', 'Spawn Y offset'], ['cooldown', 'Spawn cooldown (ms)']]) {
          const fallback = key === 'cooldown' && rule.when.kind === 'touch' ? TOUCH_SPAWN_COOLDOWN : 0;
          field(label, 'number', rule.then[key] ?? fallback, value => {
            const then = { ...current().then };
            if (Number.isNaN(value)) delete then[key];
            else then[key] = value;
            return edit({ then });
          }, panel);
        }
      }
    }

    // Drag state is editor-local. The drop calls the exact same public move as code.
    let dragging = null;
    function dragHandle(host, label, payload) {
      if (node.group) return;
      const handle = doc.createElement('button');
      handle.type = 'button'; handle.textContent = label; handle.draggable = true;
      handle.ondragstart = event => {
        if (playing) { event.preventDefault(); return; }
        event.stopPropagation(); dragging = payload;
        event.dataTransfer?.setData('text/plain', label);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      };
      handle.ondragend = () => { dragging = null; };
      host.append(handle);
    }
    function dropTarget(host, label, type, apply) {
      if (node.group) return;
      const target = doc.createElement('div');
      target.className = 'rule-drop'; target.textContent = label;
      target.setAttribute('aria-label', label);
      target.style.borderTop = '1px dashed currentColor';
      target.ondragover = event => {
        if (!playing && dragging?.type === type) { event.preventDefault(); event.stopPropagation(); }
      };
      target.ondrop = event => {
        event.preventDefault(); event.stopPropagation();
        const payload = dragging; dragging = null;
        if (!playing && payload?.type === type && apply(payload)) refresh();
      };
      host.append(target);
    }

    for (const [ruleIndex, rule] of (node.rules ?? []).entries()) {
      dropTarget(section, 'Drop rule before ' + (ruleIndex + 1), 'rule', payload => api.moveRule(node, payload.index, ruleIndex));
      const panel = doc.createElement('fieldset');
      if (node.group) { const legend = doc.createElement('legend'); legend.textContent = 'Rule slot ' + (Number(rule.id.slice(5)) + 1) + ' (first available copy)'; panel.append(legend); }
      dragHandle(panel, 'Drag rule ' + (ruleIndex + 1), { type: 'rule', index: ruleIndex });
      const current = () => node.rules.find(entry => entry.id === rule.id);
      const edit = patch => {
        const noNumberTarget = patch.then?.kind === 'changeVariable' && !definitions.some(v => (v.type ?? 'number') === 'number');
        const noStringTarget = patch.then?.kind === 'appendVariable' && !definitions.length;
        const accepted = !noNumberTarget && !noStringTarget && api.addRule(node, { ...current(), ...patch });
        if (!accepted) {
          const attempted = patch.then ?? current().then;
          assetHooks.error?.(queueActionError(attempted) || attempted.kind === 'scaleBy' && scaleByError(attempted)
            || 'Invalid rule: use matching literal types. Change variable and numeric comparisons require numbers. Append requires text for strings or a finite number or template for numbers.');
          refresh();
        }
        return accepted;
      };
      select(panel, 'When', [['collidesWith', 'Collides with'], ['separatesFrom', 'Separates from'], ['overlapBegins', 'Overlap begins'], ['overlapEnds', 'Overlap ends'], ['touch', 'Touches'], ['worldStart', 'When the world starts'], ['key', 'Key press'],
        ['every', 'Every N seconds'], ['after', 'Once after N seconds']], rule.when.kind,
        kind => edit({ when: ['overlapBegins', 'overlapEnds', 'collidesWith', 'separatesFrom'].includes(kind) ? { kind, name: '' }
          : kind === 'touch' ? { kind, target: 'anything' }
          : kind === 'key' ? { kind, mode: 'held', code: '', label: '' }
          : ['every', 'after'].includes(kind) ? { kind, seconds: 2 } : { kind } }));
      if (['every', 'after'].includes(rule.when.kind)) {
        field('Interval seconds', 'number', rule.when.seconds,
          seconds => edit({ when: { ...current().when, seconds } }), panel);
      }
      if (['overlapBegins', 'overlapEnds', 'collidesWith', 'separatesFrom'].includes(rule.when.kind)) {
        overlapFilter(panel, rule.when, patch => edit({ when: { ...current().when, ...patch } }));
      }
      if (rule.when.kind === 'collidesWith') {
        const label = doc.createElement('label'), input = doc.createElement('input');
        input.type = 'number'; input.min = '0'; input.step = 'any';
        input.value = rule.when.minImpactSpeed ?? '';
        input.setAttribute('aria-label','Minimum impact speed');
        label.append('Minimum impact speed (blank means any)',input); panel.append(label);
        input.onchange = () => {
          const {minImpactSpeed: removed,...when} = current().when;
          if (input.value !== '') when.minImpactSpeed = input.valueAsNumber;
          edit({when});
        };
      }
      if (rule.when.kind === 'touch') {
        const target = rule.when.target;
        const index = others.findIndex(other => other.id === target);
        const selected = target === 'anything' ? 'anything' : index < 0 ? 'missing' : String(index);
        const choices = [['anything', 'anything'], ...others.map((other, i) => [String(i), other.name || '(unnamed)'])];
        if (selected === 'missing') choices.push(['missing', '(missing target)']);
        select(panel, 'Target', choices, selected, value => {
          if (value === 'missing') return false;
          const other = others[Number(value)];
          // Give a referenced node a stable ID only when needed, then save both in one edit.
          if (other) other.id ??= crypto.randomUUID();
          return edit({ when: { kind: 'touch', target: other?.id ?? 'anything' } });
        });
      }
      if (rule.when.kind === 'key') {
        const binder = doc.createElement('button');
        binder.type = 'button';
        binder.textContent = rule.when.label ? 'Recapture key: ' + rule.when.label : 'Press a key';
        const updateKey = patch => edit({ when: { ...current().when, ...patch } });
        bindKey(binder, (code, label) => updateKey({ code, label }));
        panel.append(binder);
        select(panel, 'Key mode', [['held', 'Held'], ['tapped', 'Tapped']],
          rule.when.mode, mode => updateKey({ mode }));
        if (rule.when.code) button(panel, 'Clear key', () => updateKey({ code: '', label: '' }));
      }
      // The outer mode combines group results and lone entries in list order.
      select(panel, 'Condition mode', [['ALL', 'ALL conditions'], ['ANY', 'ANY condition']],
        rule.conditionMode ?? 'ALL', conditionMode => edit({ conditionMode }));
      /**
       * Render recursive paths, not array slots captured from only one level.
       * Content edits clone through addRule; position edits use shared moves.
       * Removing a last member prunes empty ancestors in the same transaction.
       * @param {HTMLElement} host Container. @param {object[]} entries Ordered data.
       * @param {number[]} path Ancestor group indices, outer list by default.
       */
      function conditionRows(host, entries, path = []) {
        const save = change => {
          const conditions = JSON.parse(JSON.stringify(current().conditions ?? []));
          let list = conditions;
          for (const index of path) list = list[index].conditions;
          change(conditions, list);
          return edit({ conditions: pruneEmptyGroups(conditions) });
        };
        const move = (from, parent, to) => api.moveCondition(node, rule.id, from, parent, to);
        for (const [index, condition] of entries.entries()) {
          const here = [...path, index];
          dropTarget(host, 'Drop entry before ' + here.map(part => part + 1).join('.'), 'condition', payload =>
            payload.ruleId === rule.id && move(payload.path, path, index));
          const row = doc.createElement('div');
          row.className = 'rule-condition';
          row.style.marginLeft = '12px';
          row.style.borderLeft = '2px solid currentColor';
          dragHandle(row, 'Drag entry ' + here.map(part => part + 1).join('.'), { type: 'condition', ruleId: rule.id, path: here });
          if (condition.kind === 'group') {
            const heading = doc.createElement('strong');
            heading.textContent = 'Condition group ' + here.map(part => part + 1).join('.') + ' (depth ' + here.length + ')';
            row.append(heading);
            select(row, 'Group mode', [['ALL', 'ALL in group'], ['ANY', 'ANY in group']],
              condition.mode ?? 'ALL', mode => save((all, list) => { list[index].mode = mode; }));
            conditionRows(row, condition.conditions, here);
            button(row, 'Add variable condition to group', () => save((all, list) => {
              list[index].conditions.push(defaultCondition(firstVariable('setVariable')));
            }));
            for (const kind of ['isTouching', 'isNotTouching']) button(row,
              kind === 'isTouching' ? 'Add is touching to group' : 'Add is not touching to group',
              () => save((all, list) => { list[index].conditions.push({ kind, filter: 'any' }); }));
            if (here.length < 8) button(row, 'Add nested group', () => save((all, list) => {
              list[index].conditions.push({ kind: 'group', mode: 'ALL', conditions: [{ kind: 'isTouching', filter: 'any' }] });
            }));
            button(row, 'Remove group', () => save((all, list) => { list.splice(index, 1); }));
          } else {
            const update = patch => save((all, list) => { list[index] = { ...list[index], ...patch }; });
            if (['isTouching', 'isNotTouching'].includes(condition.kind)) {
              select(row, 'Touch test', [['isTouching', 'is touching'], ['isNotTouching', 'is not touching']],
                condition.kind, kind => update({ kind }));
              overlapFilter(row, condition, update);
            } else {
              select(row, 'If variable', variableChoices(condition.variable), condition.variable,
                variable => update(defaultCondition(variable)));
              const text = typeOf(condition.variable) === 'string';
              select(row, 'Comparison', text ? [['isExactly', 'is exactly'], ['isNotExactly', 'is not exactly']] : [['exactly', 'is exactly'], ['atLeast', 'is at least'], ['atMost', 'is at most']],
                condition.kind, kind => update({ kind }));
              field(text ? 'Compare text' : 'Compare number', text ? 'text' : 'number', condition.value, value => update({ value }), row);
            }
            button(row, 'Remove condition', () => save((all, list) => { list.splice(index, 1); }));
          }
          if (!node.group) {
            if (path.length) button(row, 'Move out of group', () => move(here, path.slice(0, -1), path.at(-1) + 1));
            entries.forEach((entry, destination) => {
              if (entry.kind === 'group' && destination !== index) button(row, 'Move into group ' + (destination + 1),
                () => move(here, [...path, destination], entry.conditions.length));
            });
          }
          host.append(row);
        }
        dropTarget(host, 'Drop entry at end of ' + (path.length ? path.map(part => part + 1).join('.') : 'conditions'), 'condition', payload =>
          payload.ruleId === rule.id && move(payload.path, path, entries.length));
      }
      conditionRows(panel, rule.conditions ?? []);
      button(panel, 'Add variable condition', () => edit({ conditions: [...(current().conditions ?? []),
        defaultCondition(firstVariable('setVariable'))] }));
      for (const kind of ['isTouching', 'isNotTouching']) button(panel,
        kind === 'isTouching' ? 'Add is touching condition' : 'Add is not touching condition',
        () => edit({ conditions: [...(current().conditions ?? []), { kind, filter: 'any' }] }));
      button(panel, 'Add condition group', () => edit({ conditions: [...(current().conditions ?? []),
        { kind: 'group', mode: 'ALL', conditions: [{ kind: 'isTouching', filter: 'any' }] }] }));
      // Legacy single actions stay single until a maker adds another action.
      const leaves = actionEntries(rule.then);
      leaves.forEach((action, index) => {
        dropTarget(panel, 'Drop action before ' + (index + 1), 'action', payload =>
          payload.ruleId === rule.id && api.moveAction(node, rule.id, payload.index, index));
        const actionHost = doc.createElement('div');
        actionHost.className = 'rule-action';
        dragHandle(actionHost, 'Drag action ' + (index + 1), { type: 'action', ruleId: rule.id, index });
        const actionCurrent = () => ({ ...current(), then: actionEntries(current().then)[index] });
        const actionEdit = patch => {
          if (rule.then.kind !== 'sequence') return edit(patch);
          const actions = actionEntries(current().then).slice();
          actions[index] = patch.then;
          return edit({ then: { kind: 'sequence', actions } });
        };
        actionEditor(actionHost, { ...rule, then: action }, actionCurrent, actionEdit);
        if (leaves.length > 1) button(actionHost, 'Remove action ' + (index + 1), () => {
          const actions = actionEntries(current().then).filter((entry, at) => at !== index);
          return edit({ then: { kind: 'sequence', actions } });
        });
        panel.append(actionHost);
      });
      dropTarget(panel, 'Drop action at end', 'action', payload =>
        payload.ruleId === rule.id && api.moveAction(node, rule.id, payload.index, leaves.length));
      button(panel, 'Add action', () => edit({ then: { kind: 'sequence', actions: [
        ...actionEntries(current().then), { kind: 'changeColor', color: node.shape?.color ?? '#000000' }] } }));
      button(panel, 'Remove rule', () => api.removeRule(node, rule.id));
      section.append(panel);
    }
    dropTarget(section, 'Drop rule at end', 'rule', payload => api.moveRule(node, payload.index, node.rules.length));
    button(section, 'Add rule', () => api.addRule(node, {
      when: { kind: 'touch', target: 'anything' },
      then: { kind: 'changeColor', color: node.shape?.color ?? '#000000' },
    }));
    inspector.append(section);
  }

  palette.addEventListener('pointerdown', e => {
    if (playing) return;
    const button = e.target.closest('[data-shape]');
    if (!button || drag || e.button !== 0) return;
    button.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, kind: button.dataset.shape };
  });
  // Wheel zoom is anchored to the pointer. Shift-wheel translates the view.
  canvas.addEventListener('wheel', e => {
    if (playing) return;
    e.preventDefault();
    if (drag) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.height : 1;
    if (e.shiftKey) {
      view.x -= (e.deltaX || e.deltaY) * unit;
      if (e.deltaX) view.y -= e.deltaY * unit;
    } else Object.assign(view, zoomAt(view, screen(e), Math.exp(-e.deltaY * unit * .002)));
  }, { passive: false });
  canvas.addEventListener('pointerdown', e => {
    if (playing) return;
    if (drag) return;
    if (e.button === 1) {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, pan: screen(e) };
      return;
    }
    if (e.button !== 0) return;
    canvas.focus({ preventScroll: true });
    const p = point(e);
    const row = hitTest(view, screen(e), entries());
    if (!row) {
      state.selectNode(null);
      if (tool === 'select') {
        canvas.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, marquee: { start: p, end: p }, screenStart: screen(e) };
      }
      refresh();
      return;
    }
    if (tool === 'select') {
      if (e.shiftKey) state.toggleNode(row.node);
      else state.selectNode(row.node);
      refresh();
      return;
    }
    // Alt is sampled at pointerdown; this gesture never changes position.
    if (tool === 'move' && e.altKey) {
      e.preventDefault();
      state.selectNode(row.node);
      canvas.setPointerCapture(e.pointerId);
      assetHooks.beginGesture?.();
      drag = { id: e.pointerId, child: row.node, screenStart: screen(e), target: null };
      refresh();
      return;
    }
    if (!state.selectionNodes.includes(row.node)) state.selectNode(row.node);
    refresh();
    const chosen = new Set(state.selectionNodes);
    const roots = new Set(state.selectedRoots().map(entry => entry.node));
    const rows = entries();
    const pivot = chosen.size === 1 ? { x: row.matrix.e, y: row.matrix.f }
      : groupCenter(rows.filter(entry => chosen.has(entry.node)));
    const poses = rows.filter(entry => roots.has(entry.node)).map(entry => ({ ...entry,
      rotation: entry.node.transform.rotation.z, scale: { ...entry.node.transform.scale } }));
    const radius = Math.hypot(p.x - pivot.x, p.y - pivot.y);
    if (tool !== 'move' && radius < 1e-6) return;
    canvas.setPointerCapture(e.pointerId);
    assetHooks.beginGesture?.();
    drag = { id: e.pointerId, poses, pivot, start: p, radius };
  });
  /** True only inside the viewport, even while it holds pointer capture. */
  const inside = p => p.x >= 0 && p.y >= 0 && p.x < canvas.width && p.y < canvas.height;
  /** Apply a Move sample from the original pose, never from accumulated deltas. */
  function moveSample(e) {
    const p = point(e);
    const { start, pivot, poses } = drag;
    const delta = { x: p.x - start.x, y: p.y - start.y };
    // Freeze target matrices before this sample. Both code and pointer use the
    // same placement resolver, inside the already-open workspace transaction.
    transformGroup(state, poses, pivot, { dx: delta.x, dy: delta.y,
      placement: { suppressed: !!e.ctrlKey, entries: entries(), excludedRoots: poses.map(pose => pose.node) } });
  }
  doc.addEventListener('pointermove', e => {
    if (playing || drag?.id !== e.pointerId) return;
    if (drag.pan) {
      const next = screen(e);
      view.x += next.x - drag.pan.x;
      view.y += next.y - drag.pan.y;
      drag.pan = next;
      return;
    }
    if (drag.marquee) { drag.marquee.end = point(e); return; }
    if (drag.child) {
      const p = screen(e);
      drag.target = inside(p) ? hitTest(view, p, entries())?.node ?? null : null;
      drag.cursor = inside(p) ? p : null;
      return;
    }
    if (!drag.poses) return;
    if (tool === 'move') {
      drag.moved = true;
      moveSample(e);
      refresh();
      return;
    }
    const { poses, pivot, start, radius } = drag;
    const p = point(e);
    const change = tool === 'rotate' ? { angle: Math.atan2(p.y - pivot.y, p.x - pivot.x)
        - Math.atan2(start.y - pivot.y, start.x - pivot.x) }
        : { factor: Math.max(.01, Math.hypot(p.x - pivot.x, p.y - pivot.y) / radius) };
    // Exact inspector angles never pass this gestural flag.
    transformGroup(state, poses, pivot, { ...change, rotationGesture: tool === 'rotate' });
    refresh();
  });
  doc.addEventListener('pointerup', e => {
    if (playing) return;
    if (drag?.id !== e.pointerId) return;
    const { kind, marquee, screenStart, child } = drag;
    if (child) {
      const p = screen(e);
      let result;
      if (inside(p) && Math.hypot(p.x - screenStart.x, p.y - screenStart.y) >= 3) {
        const target = hitTest(view, p, entries())?.node ?? null;
        result = state.reparentSelection(child, target);
        refresh();
      }
      drag = null;
      assetHooks.endGesture?.();
      if (result && !result.changed) {
        console.info(result.reason);
        assetHooks.error?.(result.reason);
      }
      return;
    }
    if (tool === 'move' && drag.poses && drag.moved) {
      moveSample(e);
      refresh();
    }
    if (marquee) {
      const end = screen(e);
      if (Math.hypot(end.x - screenStart.x, end.y - screenStart.y) >= 3) {
        state.selectNodes(marqueeNodes(entries(), marquee.start, point(e)));
      }
      refresh();
    }
    drag = null;
    assetHooks.endGesture?.();
    if (!kind) return;
    const p = screen(e);
    if (p.x < 0 || p.y < 0 || p.x >= canvas.width || p.y >= canvas.height) return;
    state.selectNode(state.addNode(kind, screenToWorld(view, p), state.root, { suppressed: !!e.ctrlKey }));
    refresh();
    canvas.focus({ preventScroll: true });
  });
  for (const type of ['pointercancel', 'lostpointercapture']) doc.addEventListener(type, e => {
    if (playing) return;
    if (drag?.id === e.pointerId) {
      drag = null;
      assetHooks.endGesture?.();
    }
  });
  // Keyboard activation is an alternative to dragging from the palette.
  palette.addEventListener('click', e => {
    if (playing) return;
    const kind = e.target.closest('[data-shape]')?.dataset.shape;
    if (!kind || e.detail !== 0) return;
    state.selectNode(state.addNode(kind, screenToWorld(view, { x: canvas.width / 2, y: canvas.height / 2 })));
    refresh();
    canvas.focus({ preventScroll: true });
  });
  /** Route toolbar and shortcuts through the same state operations. */
  function command(key) {
    if (playing || drag || painter.active) return false;
    const offset = parent => {
      const rows = entries();
      const matrix = rows.find(row => row.node === parent)?.matrix ?? rows[0]?.parent;
      return matrix ? parentDelta(matrix, 20, 20) ?? { x: 0, y: 0 } : { x: 20, y: 20 };
    };
    if (key === 'a') state.selectAll();
    else if (key === 'c') state.copySelection();
    else {
      assetHooks.beginGesture?.();
      try {
        if (key === 'x') state.cutSelection();
        if (key === 'v') state.pasteSelection(offset);
        if (key === 'd') state.duplicateSelection(offset);
        if (key === 'Delete') state.deleteSelection();
      } finally { assetHooks.endGesture?.(); }
    }
    refresh();
    return true;
  }
  for (const [key, label] of [['a', 'Select all'], ['x', 'Cut'], ['c', 'Copy'], ['v', 'Paste'], ['d', 'Duplicate']]) {
    let button = toolbar.querySelector('#selection-' + key);
    if (!button) {
      button = doc.createElement('button');
      button.id = 'selection-' + key;
      button.type = 'button';
      button.textContent = label;
      toolbar.append(button);
    }
    button.title = label + ' (Ctrl+' + key.toUpperCase() + ')';
    button.onclick = () => command(key);
  }
  doc.addEventListener('keydown', e => {
    if (playing || drag || painter.active || e.defaultPrevented || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (!e.shiftKey && ['a', 'x', 'c', 'v', 'd'].includes(key) && command(key)) e.preventDefault();
      return;
    }
    if (e.key === 'Delete' && state.selection) {
      if (command('Delete')) e.preventDefault();
      return;
    }
    const node = state.selection;
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!node || !delta) return;
    const { x, y } = node.transform.position;
    state.moveNode(node, { x: x + delta[0], y: y + delta[1] });
    e.preventDefault();
    refresh();
  });
  refresh();
  return {
    /** Lock controls and drop any unfinished drag while the live world plays. */
    refresh,
    painter,
    /** Detached observations of the mounted gesture, for tests and tooling. */
    get snapEvidence() { return { active: !!drag?.poses && tool === 'move', guides: drag?.poses && tool === 'move' ? state.snapGuides : [] }; },
    setPlaying(value) {
      painter.setPlaying(value);
      playing = value;
      drag = null;
      // The canvas stays visible, but its pointer and keyboard handlers ignore play.
      for (const panel of [tree, inspector, palette]) panel.inert = value;
      doc.querySelector('#variables-panel').disabled = value;
      if (!value) refresh();
      else refreshTools();
    },
    /** Paint the selection after the scene so the outline stays visible. */
    drawSelection(ctx) {
      const settings = state.readEditorSettings();
      // Square retains its existing uncluttered view. Diamond lines are an
      // authoring overlay only, never runtime rendering or exported geometry.
      if (settings.gridType === 'isometric') {
        drawIsometricGrid(ctx, canvas, view, settings.gridSize);
      }
      if (drag?.poses && tool === 'move') {
        ctx.save(); ctx.strokeStyle = '#83f6ef'; ctx.lineWidth = 1;
        for (const guide of state.snapGuides) {
          ctx.beginPath();
          if (guide.axis === 'x') {
            const x = worldToScreen(view, { x: guide.value, y: 0 }).x;
            ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height);
          } else {
            const y = worldToScreen(view, { x: 0, y: guide.value }).y;
            ctx.moveTo(0, y); ctx.lineTo(canvas.width, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
      if (drag?.marquee) {
        const a = worldToScreen(view, drag.marquee.start);
        const b = worldToScreen(view, drag.marquee.end);
        ctx.save();
        ctx.fillStyle = 'rgba(255, 224, 166, .12)';
        ctx.strokeStyle = '#ffe0a6';
        ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.restore();
      }
      // The drag marker follows the pointer while the actual child stays put.
      if (drag?.cursor) {
        ctx.save();
        ctx.strokeStyle = '#83f6ef';
        ctx.lineWidth = 2;
        ctx.strokeRect(drag.cursor.x + 8, drag.cursor.y + 8, 14, 14);
        ctx.restore();
      }
      const chosen = new Set(state.selectionNodes);
      const target = drag?.target;
      for (const row of entries().filter(entry => chosen.has(entry.node) || entry.node === target)) {
      const s = row?.node.shape;
      if (!s) continue;
      ctx.save();
      const { a, b, c, d, e, f } = row.matrix;
      const origin = worldToScreen(view, { x: e, y: f });
      ctx.transform(a * view.zoom, b * view.zoom, c * view.zoom, d * view.zoom, origin.x, origin.y);
      ctx.strokeStyle = row.node === target ? '#83f6ef' : '#ffe0a6';
      ctx.lineWidth = row.node === target ? 4 : 2;
      if (s.kind === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, s.r + 3, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const box = row.bounds ?? s;
        ctx.strokeRect(-box.w / 2 - 3, -box.h / 2 - 3, box.w + 6, box.h + 6);
      }
      ctx.restore();
      if (row.node.behaviors?.physics) drawMassCenter(ctx,row.node,row.matrix,view);
      }
    },
  };
}

/**
 * Draw both families of diamond lines in screen space. The visible lattice
 * range comes from inverse camera corners, so pan and zoom never move anchors.
 * Very dense views sample lines to bound drawing work, not snapping precision.
 * @param {object} ctx Canvas context. @param {object} canvas Pixel dimensions.
 * @param {object} view Editor camera. @param {number} size World cell size.
 */
export function drawIsometricGrid(ctx, canvas, view, size) {
  const corners = [[0,0], [canvas.width,0], [0,canvas.height], [canvas.width,canvas.height]]
    .map(([x,y]) => worldToLattice(screenToWorld(view, { x,y }), size));
  const lowU = Math.floor(Math.min(...corners.map(p => p.u))), highU = Math.ceil(Math.max(...corners.map(p => p.u)));
  const lowV = Math.floor(Math.min(...corners.map(p => p.v))), highV = Math.ceil(Math.max(...corners.map(p => p.v)));
  const stride = Math.max(1, Math.ceil(Math.max(highU-lowU, highV-lowV) / 500));
  const line = (a,b) => {
    a = worldToScreen(view, latticeToWorld(a,size)); b = worldToScreen(view, latticeToWorld(b,size));
    ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y);
  };
  ctx.save(); ctx.strokeStyle = 'rgba(131,246,239,.16)'; ctx.lineWidth = 1; ctx.beginPath();
  for (let u = Math.ceil(lowU/stride)*stride; u <= highU; u += stride) line({ u,v:lowV },{ u,v:highV });
  for (let v = Math.ceil(lowV/stride)*stride; v <= highV; v += stride) line({ u:lowU,v },{ u:highU,v });
  ctx.stroke(); ctx.restore();
}


/**
 * The inspector cancellation door is deliberately the existing core operation.
 * Running matches finish and only their loop re-entry is suppressed. Exported
 * for deterministic headless parity tests and tools, without a second policy.
 * @param {object} node Live recipient. @param {string} label Exact label.
 * @returns {boolean} Whether the live recipient accepted the cancellation.
 */
export function cancelInspectorQueue(node, label) {
  return cancelQueuedOnNode(node, label);
}

/**
 * Mount the same read-only queue inspector in either player. Its own rendering
 * clock never advances simulation, so pause freezes times but not inspection or
 * cancellation feedback. No private queue records are read here: every displayed
 * value comes from readQueueState. The only mutation offered is label cancel.
 * @param {Document} doc DOM factory. @param {Element} host Non-inert panel host.
 * @param {object} options Root and selection getters plus optional frame seam.
 * @returns {object} Refresh, detached inspect, and disposal lifecycle methods.
 */
export function mountQueueInspector(doc, host, { getRoot, getSelectedId = () => null,
  requestFrame = callback => requestAnimationFrame(callback),
  cancelFrame = handle => cancelAnimationFrame(handle) }) {
  const panel = doc.createElement('section'); panel.id = 'queue-inspector';
  panel.setAttribute('aria-label', 'Live queue inspector');
  panel.setAttribute('style', 'overflow-wrap:anywhere; min-width:0;');
  const title = doc.createElement('h3'); title.textContent = 'Live queues';
  const nodeLabel = doc.createElement('label'); nodeLabel.textContent = 'Inspect node';
  const picker = doc.createElement('select'); picker.setAttribute('aria-label', 'Inspect node'); nodeLabel.append(picker);
  const cancelLabel = doc.createElement('label'); cancelLabel.textContent = 'Cancel queue label';
  const label = doc.createElement('input'); label.setAttribute('aria-label', 'Cancel queue label'); cancelLabel.append(label);
  const cancel = doc.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel by label';
  const status = doc.createElement('p'); status.setAttribute('role', 'status');
  const content = doc.createElement('div');
  panel.append(title, nodeLabel, cancelLabel, cancel, status, content); host.append(panel);
  let selected = null, external = null, signature = '', snapshot = null, frame, disposed = false;
  const nodes = () => {
    const rows = [];
    function visit(node) { if (!node) return; if (node.id) rows.push(node); for (const child of node.children ?? []) visit(child); }
    visit(getRoot()); return rows;
  };
  const describe = action => action ? JSON.stringify({ ...action, label: action.label ?? '', loop: action.loop ?? false }) : 'Idle';
  function refresh() {
    if (disposed) return;
    const rows = nodes(), nextExternal = getSelectedId();
    if (nextExternal !== external) { external = nextExternal; selected = external; }
    if (!rows.some(node => node.id === selected)) selected = rows[0]?.id ?? null;
    const nextSignature = JSON.stringify(rows.map(node => [node.id, node.name]));
    if (signature !== nextSignature) {
      signature = nextSignature; picker.replaceChildren();
      for (const node of rows) { const option = doc.createElement('option'); option.value = node.id;
        option.textContent = node.name || node.id; picker.append(option); }
    }
    picker.value = selected ?? '';
    const node = rows.find(entry => entry.id === selected);
    snapshot = node ? readQueueState(node) : null;
    // Detached DOM evidence also works when automation uses an isolated realm.
    panel.dataset.snapshot = JSON.stringify(snapshot);
    cancel.disabled = !node;
    content.replaceChildren();
    if (!snapshot) { content.textContent = 'Select a node to inspect its live queues.'; return; }
    const limit = doc.createElement('p'); limit.textContent = 'Waiting cap per channel: ' + (snapshot.limit ?? 'unlimited'); content.append(limit);
    for (const [channel, queue] of Object.entries(snapshot.channels)) {
      const section = doc.createElement('section'); section.dataset.channel = channel;
      const heading = doc.createElement('h4'); heading.textContent = channel; section.append(heading);
      const running = doc.createElement('p');
      running.textContent = queue.running ? 'Running ' + describe(queue.running.action) +
        ' | elapsed ' + queue.running.elapsed.toFixed(3) + ' s | remaining ' + queue.running.remaining.toFixed(3) + ' s' : 'Idle';
      const progress = doc.createElement('progress'); progress.max = 1; progress.value = queue.running?.progress ?? 0;
      progress.setAttribute('aria-label', channel + ' progress');
      const list = doc.createElement('ol');
      for (const action of queue.queued) { const item = doc.createElement('li'); item.textContent = describe(action); list.append(item); }
      section.append(running, progress, list);
      if (snapshot.rejections[channel]) { const rejection = doc.createElement('p'); rejection.textContent = 'Last rejected: ' + snapshot.rejections[channel].reason; section.append(rejection); }
      content.append(section);
    }
  }
  picker.addEventListener('change', () => { selected = picker.value; refresh(); });
  cancel.addEventListener('click', () => {
    const node = nodes().find(entry => entry.id === selected);
    status.textContent = cancelInspectorQueue(node, label.value)
      ? 'Matching waiting entries removed; matching active loop will finish without re-entry.' : 'Choose a node and a nonblank exact label.';
    refresh();
  });
  function tick() { if (disposed) return; refresh(); frame = requestFrame(tick); }
  tick();
  return { refresh, inspect: () => snapshot ? JSON.parse(JSON.stringify(snapshot)) : null,
    dispose() { disposed = true; cancelFrame(frame); panel.remove(); } };
}

/**
 * Shared diagnostic text for the mass authoring and angular physics panels.
 * Reading coordinates neither enables physics nor writes phantom project data.
 * @param {object} node Body. @returns {string} Local coordinates and mass basis.
 */
export function massCenterReadout(node) {
  const c=centerOfMass(node);
  return 'Computed COM local X '+c.x+', Y '+c.y+'; distribution mass '+c.mass+'.';
}

/**
 * Selected-body crosshair in the house diagnostic color, with fixed pixel size.
 * The full affine matrix composes the local COM through moving parents. Like
 * the hinge wedge and servo target, this is display-only, not a draggable input.
 * @param {object} ctx Canvas context. @param {object} node Selected body.
 * @param {object} matrix Composed {a,b,c,d,e,f}. @param {object} view Camera.
 */
export function drawMassCenter(ctx,node,matrix,view) {
  const c=centerOfMass(node),m=matrix;
  const p=worldToScreen(view,{x:m.e+m.a*c.x+m.c*c.y,y:m.f+m.b*c.x+m.d*c.y});
  ctx.save(); ctx.strokeStyle='#83f6ef'; ctx.lineWidth=2; ctx.beginPath();
  ctx.moveTo(p.x-7,p.y); ctx.lineTo(p.x+7,p.y);
  ctx.moveTo(p.x,p.y-7); ctx.lineTo(p.x,p.y+7); ctx.stroke(); ctx.restore();import { SLEEP_DEFAULTS } from '../../src/sleep.js';
import { centerOfMass } from '../../src/mass-properties.js';
import { setServoTargetAction, setServoSpeedAction, setServoStrengthAction } from '../../src/servo-actions.js';
import { jointMotorSpeedAction } from '../../src/joints.js';
import { copyCollisionLayers, collisionLayerWarnings } from '../../src/collision-layers.js';
import { mountCreationPainter } from './creation-painter.js';
import { actionEntries, pruneEmptyGroups, listSequencePresets } from '../../src/rule-authoring.js';
import { scaleByError, queueActionError, readQueueState, cancelQueuedOnNode } from '../../src/systems/movement.js';
import { TARGETED_ACTIONS } from '../../src/systems/action-targets.js';
import { interpolateText } from '../../src/variables.js';
import { listSounds } from '../../src/sounds.js';
import { TOUCH_SPAWN_COOLDOWN } from '../../src/systems/rules.js';
import { groupCenter, hitTest, marqueeNodes, parentDelta, transformGroup, screenToWorld, worldToScreen, zoomAt, worldToLattice, latticeToWorld } from './workspace-tools.js';
import { assignAsset, importAsset, listAssets, removeAsset, renameAsset, replaceAsset, listAssetVersions, restoreAssetVersion } from '../../src/assets.js';

/**
 * Convert two canvas points into a shape definition. Filled shapes use the
 * normalized drag bounds; lines retain the original endpoint order.
 * @param {'Rectangle'|'Ellipse'|'Line'} tool Shape tool.
 * @param {{x:number,y:number}} start Pointer-down point.
 * @param {{x:number,y:number}} end Current pointer point.
 * @returns {object} Geometry in canvas backing pixels.
 */
export function drawingGeometry(tool, start, end) {
  if (tool === 'Line') return { x: start.x, y: start.y, endX: end.x, endY: end.y };
  const x = Math.min(start.x, end.x), y = Math.min(start.y, end.y);
  const w = Math.abs(end.x - start.x), h = Math.abs(end.y - start.y);
  if (tool === 'Ellipse') return { x: x + w / 2, y: y + h / 2, rx: w / 2, ry: h / 2 };
  return { x, y, w, h };
}

/**
 * Keep one bitmap per edit behind the painter's canvas seam.
 * @param {CanvasRenderingContext2D} ctx Painter context or a test double.
 */
export function drawingHistory(ctx) {
  const entries = [];
  return {
    get length() { return entries.length; },
    capture() { return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height); },
    restore(bitmap) { ctx.putImageData(bitmap, 0, 0); },
    remember(bitmap = this.capture()) {
      entries.push(bitmap);
      if (entries.length > 8) entries.shift();
    },
    undo() { if (entries.length) this.restore(entries.pop()); },
    clear() { entries.length = 0; },
  };
}

/**
 * Render one shape on a browser canvas. The same operation draws previews
 * and committed shapes; the caller owns bitmap restoration and history.
 * @param {CanvasRenderingContext2D} ctx Painter context or a test double.
 * @param {object} drag Captured tool, start point, color and width.
 * @param {{x:number,y:number}} end Current or final pointer point.
 */
export function drawPainterShape(ctx, drag, end) {
  const g = drawingGeometry(drag.tool, drag.start, end);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = ctx.strokeStyle = drag.color;
  if (drag.tool === 'Rectangle') ctx.fillRect(g.x, g.y, g.w, g.h);
  if (drag.tool === 'Ellipse' && g.rx && g.ry) {
    ctx.beginPath();
    ctx.ellipse(g.x, g.y, g.rx, g.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (drag.tool === 'Line') {
    ctx.lineWidth = drag.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    ctx.lineTo(g.endX, g.endY);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Identify PNG assets that can be offered to the painter. Decoding and the
 * native size check are deferred until the creator asks to open the image.
 * @param {object} asset Project asset record.
 * @returns {boolean} Whether the asset carries an inline PNG.
 */
export function canOpenPainterDraft(asset) {
  return typeof asset?.dataURL === 'string' && asset.dataURL.startsWith('data:image/png;base64,');
}

/**
 * Load a PNG into a fresh drawing session without mutating the project.
 * @param {CanvasRenderingContext2D} ctx Canvas context or a test double.
 * @param {object} history Session bitmap history.
 * @param {object} asset Original asset.
 * @param {Function} decode Takes a data URL and resolves a drawable image.
 * @param {Function} active Checks that the caller still owns the session.
 * @returns {Promise<{size:number,name:string}|null>} Draft controls, or null if superseded.
 */
export async function openPainterDraft(ctx, history, asset, decode, active = () => true) {
  if (!canOpenPainterDraft(asset)) throw new Error('Choose a PNG image.');
  const image = await decode(asset.dataURL);
  const size = image.naturalWidth;
  if (size !== image.naturalHeight || ![64, 128, 256, 512].includes(size)) {
    throw new Error('Choose a square PNG at a supported canvas size.');
  }
  if (!active()) return null;
  // Resizing resets the backing bitmap before copying the source at native size.
  ctx.canvas.width = ctx.canvas.height = size;
  ctx.drawImage(image, 0, 0);
  history.clear();
  return { size, name: asset.name + ' edit' };
}

/**
 * Encode detached painter pixels and explicitly update an identity or import.
 * Opening and closing a canvas never calls this function.
 * @param {object} root Project root.
 * @param {HTMLCanvasElement} canvas Draft canvas or a test double.
 * @param {string} name Creator's chosen asset name.
 * @param {string|null} [id] Existing identity for an in-place save.
 * @param {boolean} [copy] Import under a unique edit-suffixed name instead.
 * @returns {object} Detached saved asset record.
 */
export function savePainterDraft(root, canvas, name, id = null, copy = false) {
  const dataURL = canvas.toDataURL('image/png');
  if (id !== null && !copy) return replaceAsset(root, id, dataURL, name);
  if (copy) {
    if (typeof name !== 'string' || !name.trim()) throw new Error('Expected an asset name.');
    const base = name.trim() + ' edit';
    name = base;
    let suffix = 2;
    // Preserve the established edit suffix while avoiding ambiguous copy names.
    while (root.assets?.some(asset => asset.name === name)) name = base + ' ' + suffix++;
  }
  return importAsset(root, name, dataURL);
}

/** Commit the final preview as one edit, keeping its pre-drag bitmap for undo. */
export function commitPainterShape(ctx, history, drag, end) {
  history.restore(drag.before);
  drawPainterShape(ctx, drag, end);
  history.remember(drag.before);
}

/**
 * Bind the scene panels to the headless editor API. The view maps world units
 * to canvas backing pixels before CSS scales them. Pointer capture keeps
 * a drag alive while the pointer crosses panel boundaries.
 * @param {Document} doc Editor document.
 * @param {ReturnType<import('./editor-state.js').createEditorState>} state Scene API.
 */
export function createEditorUI(doc, state, assetHooks = {}) {
  const canvas = doc.querySelector('#viewport');
  const tree = doc.querySelector('#tree');
  const inspector = doc.querySelector('#inspector');
  const palette = doc.querySelector('#palette');
  const assetList = doc.querySelector('#asset-list');
  const assetFile = doc.querySelector('#asset-file');
  const assetImport = doc.querySelector('#asset-import');
  const toolbar = doc.querySelector('.toolbar');
  // The toolbar outlives workspace mounts. Reuse controls and replace their handlers.
  let toggle = toolbar.querySelector('#move-snap');
  let spacing = toolbar.querySelector('#move-snap-size');
  if (!toggle) {
    toggle = doc.createElement('button');
    toggle.id = 'move-snap';
    toggle.type = 'button';
    toggle.textContent = 'Snap';
    spacing = doc.createElement('input');
    spacing.id = 'move-snap-size';
    spacing.type = 'number';
    spacing.step = 'any';
    spacing.style.width = '5em';
    spacing.setAttribute('aria-label', 'Grid size in pixels');
    spacing.title = 'Project grid size in pixels, positive numbers only';
    spacing.setAttribute('list', 'move-snap-sizes');
    const sizes = doc.createElement('datalist');
    sizes.id = 'move-snap-sizes';
    for (const size of [5, 10, 20, 32]) {
      const option = doc.createElement('option');
      option.value = size;
      sizes.append(option);
    }
    toolbar.append(toggle, spacing, sizes);
  }
  // Reuse toolbar nodes, but bind them to this project's model after every restore.
  let rotationStep = toolbar.querySelector('#rotation-snap-step');
  if (!rotationStep) {
    rotationStep = doc.createElement('input');
    rotationStep.id = 'rotation-snap-step';
    rotationStep.type = 'number';
    rotationStep.min = '0';
    rotationStep.step = 'any';
    rotationStep.style.width = '5em';
    rotationStep.setAttribute('aria-label', 'Rotation snap step in degrees');
    rotationStep.title = 'Project rotation step in degrees, 0 disables rotation snap';
    toolbar.append(rotationStep);
  }
  // These are project data, not view preferences. Changing them never moves nodes.
  let gridType = toolbar.querySelector('#grid-type');
  if (!gridType) {
    gridType = doc.createElement('select'); gridType.id = 'grid-type';
    gridType.setAttribute('aria-label', 'Grid type');
    for (const value of ['square', 'isometric']) {
      const option = doc.createElement('option'); option.value = value; option.textContent = value;
      gridType.append(option);
    }
    toolbar.append(gridType);
  }
  let threshold = toolbar.querySelector('#node-snap-threshold');
  if (!threshold) {
    threshold = doc.createElement('input'); threshold.id = 'node-snap-threshold'; threshold.type = 'number';
    threshold.min = '0'; threshold.step = 'any'; threshold.style.width = '5em';
    threshold.setAttribute('aria-label', 'Node snap threshold in world units');
    threshold.title = 'Node attraction in world units, 0 disables; hold Control to suppress';
    toolbar.append(threshold);
  }
  gridType.onchange = () => { if (!playing && !drag) state.setEditorSettings({ gridType: gridType.value }); refreshTools(); };
  threshold.onchange = () => { if (!playing && !drag) state.setEditorSettings({ nodeSnapThreshold: threshold.valueAsNumber }); refreshTools(); };
  toggle.title = 'Project snapping for creation, Move, paste and Rotate gestures';
  toggle.onclick = () => {
    if (!playing && !drag) state.setEditorSettings({ snapEnabled: !state.readEditorSettings().snapEnabled });
    refreshTools();
  };
  spacing.onchange = () => {
    if (!playing && !drag) state.setEditorSettings({ gridSize: spacing.valueAsNumber });
    refreshTools();
  };
  rotationStep.onchange = () => {
    if (!playing && !drag) state.setEditorSettings({ rotationStep: rotationStep.valueAsNumber });
    refreshTools();
  };
  const status = doc.querySelector('#tool-status');
  const help = doc.querySelector('#help');
  const tools = { select: 'Click or Shift-click shapes, or drag empty space to select by rectangle.', move: 'Drag a shape to move it. Alt-drag to change its parent. Hold Control to suppress node snapping.',
    rotate: 'Drag a selection around its shared center to rotate it.', scale: 'Drag toward or away from the selection center to resize it.' };
  let tool = 'select';
  /** Keep toolbar, instructions and selection name in sync. */
  function refreshTools() {
    for (const button of toolbar.querySelectorAll('[data-tool]')) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
      button.disabled = playing;
    }
    const settings = state.readEditorSettings();
    toggle.setAttribute('aria-pressed', String(settings.snapEnabled));
    spacing.value = settings.gridSize;
    gridType.value = settings.gridType; threshold.value = settings.nodeSnapThreshold;
    gridType.disabled = threshold.disabled = playing;
    rotationStep.value = settings.rotationStep;
    toggle.disabled = spacing.disabled = rotationStep.disabled = playing;
    const label = tool[0].toUpperCase() + tool.slice(1);
    status.textContent = label + ' | ' + (state.selectionNodes.length > 1 ? state.selectionNodes.length + ' selected' : state.selection ? state.selection.name || '(unnamed)' : 'No selection');
    help.textContent = playing ? 'Stop the preview to edit.' : tools[tool] + ' Drag shapes in from Palette. Arrow keys nudge; Delete removes.';
  }
  // Delegate through the mount scope so a new project removes old listeners.
  doc.addEventListener('click', e => {
    const chosen = e.target.closest('.toolbar [data-tool]')?.dataset.tool;
    if (playing || drag || !Object.hasOwn(tools, chosen)) return;
    tool = chosen;
    refreshTools();
  });
  let drag = null;
  let playing = false;
  const view = assetHooks.view ?? { x: 0, y: 0, zoom: 1 };
  const screen = e => {
    const box = canvas.getBoundingClientRect();
    return { x: (e.clientX - box.left) * canvas.width / box.width,
      y: (e.clientY - box.top) * canvas.height / box.height };
  };
  const point = e => screenToWorld(view, screen(e));
  /** Compose exactly the same local matrices as the canvas renderer. */
  function entries() {
    function local(parent, node) {
      const { position, rotation, scale } = node.transform;
      return parent.translate(position.x, position.y).rotate(rotation.z * 180 / Math.PI).scale(scale.x, scale.y);
    }
    const matrices = new Map([[state.root, local(new DOMMatrix(), state.root)]]);
    return state.listNodes().map(row => {
      const parent = matrices.get(row.parent);
      const matrix = local(parent, row.node);
      matrices.set(row.node, matrix);
      let bounds;
      if (row.node.shape?.kind === 'text') {
        const ctx = canvas.getContext('2d'), shape = row.node.shape;
        ctx.save();
        ctx.font = shape.fontSize + 'px sans-serif';
        bounds = { w: Math.max(12, ctx.measureText(interpolateText(shape.template, state.root)).width), h: shape.fontSize * 1.2 };
        ctx.restore();
      }
      return { ...row, parent, matrix, bounds };
    });
  }
  function renderTree() {
    refreshTools();
    tree.replaceChildren();
    for (const { node, depth } of state.listNodes()) {
      const row = doc.createElement('li');
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = node.name || '(unnamed)';
      button.style.paddingInlineStart = (10 + depth * 16) + 'px';
      button.setAttribute('aria-pressed', String(state.selectionNodes.includes(node)));
      button.onclick = event => {
        if (event.shiftKey) state.toggleNode(node);
        else state.selectNode(node);
        refresh();
      };
      row.append(button);
      tree.append(row);
    }
  }
  let reopenDrawing;
  /** Render the catalog and route mutations through the shared headless API. */
  function renderAssets() {
    if (!assetList) return;
    assetList.replaceChildren();
    for (const asset of listAssets(state.root)) {
      const row = doc.createElement('li');
      const label = doc.createElement('label');
      const name = doc.createElement('input');
      name.type = 'text';
      name.value = asset.name;
      label.append('Name ', name);
      name.onchange = () => {
        if (!playing && renameAsset(state.root, asset.id, name.value)) assetHooks.changed?.();
        refresh();
      };
      const remove = doc.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove ' + asset.name;
      remove.onclick = () => {
        if (!playing && removeAsset(state.root, asset.id)) {
          assetHooks.changed?.();
          refresh();
        }
      };
      row.append(label);
      if (reopenDrawing && canOpenPainterDraft(asset)) {
        const edit = doc.createElement('button');
        edit.type = 'button';
        edit.textContent = 'Open in painter: ' + asset.name;
        edit.onclick = () => reopenDrawing(asset);
        row.append(edit);
      }
      const versions = listAssetVersions(state.root, asset.id);
      const history = doc.createElement('details');
      const heading = doc.createElement('summary'); heading.textContent = 'History: ' + versions.length + ' snapshots (maximum 10)';
      history.append(heading);
      versions.forEach((snapshot, index) => {
        const restore = doc.createElement('button'); restore.type = 'button';
        restore.textContent = 'Restore snapshot ' + (index + 1) + ': ' + snapshot.name;
        restore.disabled = playing || painter.active;
        restore.onclick = () => {
          if (playing || painter.active) return;
          // One ordinary workspace edit; the history API preserves current content first.
          if (restoreAssetVersion(state.root, asset.id, index)) { assetHooks.changed?.(); refresh(); }
        };
        history.append(restore);
      });
      row.append(history, remove);
      assetList.append(row);
    }
  }

  // Decode before storing so a renamed or corrupt file does not become an asset.
  if (assetImport && assetFile) {
    assetImport.onclick = () => { if (!playing) assetFile.click(); };
    assetFile.onchange = async () => {
      const file = assetFile.files[0];
      assetFile.value = '';
      if (!file || playing) return;
      try {
        const type = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', svg: 'svg+xml' }[file.name.split('.').pop().toLowerCase()];
        if (!type) throw new Error('Choose a PNG, JPEG, GIF, WebP, or SVG file.');
        const dataURL = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('The image could not be read.'));
          reader.readAsDataURL(new Blob([file], { type: 'image/' + type }));
        });
        const image = doc.createElement('img');
        image.src = dataURL;
        await image.decode();
        if (playing || assetHooks.active?.() === false) return;
        importAsset(state.root, file.name, dataURL);
        assetHooks.changed?.();
        refresh();
      } catch (error) {
        if (!playing && assetHooks.active?.() !== false) assetHooks.error?.('Could not import image: ' + error.message);
      }
    };
  }

  /** Both visual doors share retained records and the existing history hooks. */
  const painter = mountCreationPainter(doc, state, { ...assetHooks, refresh });
  reopenDrawing = painter.openAsset;
  /**
   * Author fixed-type definitions using literal text or numeric inputs.
   * No parsing of text as numbers is permitted. Existing types are read-only.
   * @returns {void}
   */
  function renderVariables() {
    doc.querySelector('#variables-panel')?.remove();
    const panel = doc.createElement('fieldset');
    panel.id = 'variables-panel';
    panel.className = 'behaviors';
    const title = doc.createElement('legend');
    title.textContent = 'Variables';
    panel.append(title);
    const hint = doc.createElement('p');
    hint.textContent = 'Numbers and strings. Type is fixed at creation. Names are case-sensitive, nonempty, with no outer spaces, braces or line breaks.';
    panel.append(hint);
    function input(parent, label, type, value) {
      const wrapper = doc.createElement('label'), control = doc.createElement('input');
      control.type = type;
      control.value = value;
      if (type === 'number') control.step = 'any';
      wrapper.append(label, control);
      parent.append(wrapper);
      return control;
    }
    function button(parent, label, action) {
      const control = doc.createElement('button');
      control.type = 'button';
      control.textContent = label;
      control.onclick = () => {
        if (playing) return;
        if (action()) refresh();
        else assetHooks.error?.('Use a unique legal variable name and a matching starting value.');
      };
      parent.append(control);
    }
    for (const entry of state.listVariables()) {
      const row = doc.createElement('fieldset');
      const name = input(row, 'Variable name', 'text', entry.name);
      name.onchange = () => {
        if (!playing && state.renameVariable(entry.name, name.value)) refresh();
        else { name.value = entry.name; assetHooks.error?.('Name already exists or is not legal.'); }
      };
      const type = entry.type ?? 'number';
      const label = doc.createElement('p');
      label.textContent = 'Type: ' + type + ' (fixed)';
      row.append(label);
      const start = input(row, 'Starting value', type === 'string' ? 'text' : 'number', entry.start);
      start.onchange = () => {
        if (!playing && state.setVariableStart(entry.name, type === 'string' ? start.value : start.valueAsNumber)) refresh();
        else start.value = entry.start;
      };
      button(row, 'Remove variable', () => state.removeVariable(entry.name));
      panel.append(row);
    }
    const name = input(panel, 'New variable name', 'text', '');
    // Changing the creation draft type resets its literal, never an existing definition.
    const wrapper = doc.createElement('label'), type = doc.createElement('select');
    for (const value of ['number', 'string']) {
      const option = doc.createElement('option'); option.value = value; option.textContent = value;
      type.append(option);
    }
    wrapper.append('New variable type', type); panel.append(wrapper);
    const start = input(panel, 'New variable starting value', 'number', 0);
    type.onchange = () => { start.type = type.value === 'string' ? 'text' : 'number'; start.value = type.value === 'string' ? '' : '0'; };
    button(panel, 'Add variable', () => state.createVariable(name.value,
      type.value === 'string' ? start.value : start.valueAsNumber, type.value));
    inspector.parentElement.insertBefore(panel, inspector);
    panel.disabled = playing;
  }


  /**
   * Project catalog controls reuse the selected rule's visual action editor.
   * Capturing writes a shared definition; loading copies leaves into that rule
   * as an explicit editing draft. No hidden JSON editor or live queue edits.
   */
  function renderPresetCatalog() {
    doc.querySelector('#sequence-presets-panel')?.remove();
    const panel = doc.createElement('fieldset'); panel.id = 'sequence-presets-panel';
    panel.disabled = playing;
    const title = doc.createElement('legend'); title.textContent = 'Sequence presets'; panel.append(title);
    const presets = state.listSequencePresets();
    if (!presets.some(preset => preset.id === focusedPreset)) focusedPreset = presets[0]?.id ?? null;
    select(panel, 'Preset', presets.map(preset => [preset.id, preset.name]), focusedPreset,
      id => { focusedPreset = id; refresh(); });
    const node = state.selection;
    const rules = node?.rules ?? [];
    if (!rules.some(rule => rule.id === sourceRuleId)) sourceRuleId = rules[0]?.id ?? null;
    select(panel, 'Source rule on selected node', rules.map((rule, i) => [rule.id, 'Rule ' + (i + 1)]), sourceRuleId,
      id => { sourceRuleId = id; refresh(); });
    const source = () => rules.find(rule => rule.id === sourceRuleId);
    const current = () => state.listSequencePresets().find(preset => preset.id === focusedPreset);
    const label = doc.createElement('label'); label.textContent = 'Preset name';
    const name = doc.createElement('input'); name.value = current()?.name ?? 'New sequence'; label.append(name); panel.append(label);
    const receipt = doc.createElement('p'); receipt.setAttribute('role', 'status');
    function button(text, run) {
      const control = doc.createElement('button'); control.type = 'button'; control.textContent = text;
      control.onclick = () => {
        if (playing) return;
        try { const result = run(); if (result === false) return;
          refresh(); assetHooks.changed?.();
        } catch (error) { receipt.textContent = error.message; assetHooks.error?.(error.message); }
      };
      panel.append(control);
    }
    const captured = () => structuredClone(source() ? actionEntries(source().then)
      : [{ kind: 'moveBy', dx: 0, dy: 0, seconds: 1, easing: 'linear', queued: true }]);
    button('Create preset from source', () => {
      const id = crypto.randomUUID(); state.putSequencePreset({ id, name: name.value, actions: captured() }); focusedPreset = id;
    });
    button('Rename preset', () => { if (!current()) return false; state.putSequencePreset({ ...current(), name: name.value }); });
    button('Duplicate preset', () => { if (!current()) return false;
      const id = crypto.randomUUID(); state.putSequencePreset({ ...current(), id, name: name.value + ' copy' }); focusedPreset = id;
    });
    button('Update preset from source', () => { if (!current() || !source()) return false;
      state.putSequencePreset({ ...current(), actions: captured() });
    });
    button('Load preset into source for editing', () => {
      if (!current() || !source()) return false;
      return state.setRuleActions(node, sourceRuleId, current().actions);
    });
    button('Delete preset', () => { if (!current()) return false;
      const result = state.deleteSequencePreset(focusedPreset);
      if (!result.deleted) throw new Error(result.reason);
    });
    const help = doc.createElement('p'); help.textContent = 'Edit actions in a source rule below, then Create or Update. Load makes an explicit inline editing copy. Run preset rules keep shared identity. Referenced deletion and nesting are blocked.';
    panel.append(help, receipt); inspector.parentElement.insertBefore(panel, inspector);
  }

  // Refresh computed diagnostics after accepted edits without remounting the
  // focused input. Rebuild this list with the inspector, never with play data.
  const massReadouts=[];
  function massDiagnostic(element,node,suffix='') {
    const update=()=>{ element.textContent=massCenterReadout(node)+suffix; };
    massReadouts.push(update);update();
  }
  function syncMassReadouts() { for(const update of massReadouts)update(); }
  let focusedPreset = null;
  let sourceRuleId = null;

  /**
   * A small explicit door into compound data, backed by the public state API.
   * Numeric edits validate the entire replacement before writing. No half-valid
   * part list reaches physics or autosave. Parts affect contact, not artwork.
   * Each optional sensor checkbox edits only its own part through the same
   * atomic setter as code; body sensor overrides it without erasing the choice.
   * One-way part is an explicit override of the body default, including false.
   */
  function renderCollisionParts(node) {
    const panel = doc.createElement('fieldset'), title = doc.createElement('legend');
    title.textContent = 'Collision sub-shapes'; panel.append(title);
    const help = doc.createElement('p');
    const comReadout = doc.createElement('p');
    massDiagnostic(comReadout,node); panel.append(comReadout);
    help.textContent = 'Local rectangles replace collision only. Empty uses the visible shape. Sensor part detects without response. One-way part exposes local top only, sides and below pass. Body one-way is the default until a part overrides it. Code: state.setCollisionParts(node, [{x:0,y:0,w:100,h:64,oneWay:true,layer:"Shield",mass:10}]); Omit layer or mass to inherit the body. Part mass weights contact correction and angular inertia; optional Center of mass also uses it for the computed pivot. Gravity stays torque-free; joint translation uses body mass. Unknown part names fail closed and warn above.';
    panel.append(help);
    const parts = node.collisionParts ?? [];
    parts.forEach((part,index) => {
      const row = doc.createElement('fieldset'), legend = doc.createElement('legend');
      legend.textContent = 'Part ' + (index+1); row.append(legend);
      for (const [key,name] of [['x','X offset'],['y','Y offset'],['w','Width'],['h','Height']]) {
        const label = doc.createElement('label'), input = doc.createElement('input');
        input.type = 'number'; input.step = 'any'; input.value = part[key];
        input.setAttribute('aria-label','Part '+(index+1)+' '+name);
        input.oninput = () => {
          if (playing) return;
          const next = structuredClone(node.collisionParts);
          next[index][key] = input.valueAsNumber;
          const ok = state.setCollisionParts(node,next);
          input.setCustomValidity(ok ? '' : 'Offsets must be finite; dimensions must be positive.');
          if (ok) syncMassReadouts();
        };
        label.append(name,input); row.append(label);
      }
      // Blank deletes the override instead of freezing today's inherited value.
      const massLabel = doc.createElement('label'), mass = doc.createElement('input');
      mass.type = 'number'; mass.step = 'any'; mass.placeholder = 'Inherit body mass';
      mass.value = part.mass ?? '';
      mass.setAttribute('aria-label','Part '+(index+1)+' mass');
      mass.oninput = () => {
        if (playing) return;
        const next = structuredClone(node.collisionParts);
        if (mass.value === '') delete next[index].mass;
        else next[index].mass = mass.valueAsNumber;
        const ok = state.setCollisionParts(node,next);
        mass.setCustomValidity(ok ? '' : 'Mass must be positive and finite, or blank to inherit.');
        if (ok) syncMassReadouts();
        if (ok) assetHooks.changed?.();
      };
      massLabel.append('Part mass (blank inherits body)',mass); row.append(massLabel);
      // Blank is inheritance, not an explicit Default, so old projects stay sparse.
      const layerLabel = doc.createElement('label'), layer = doc.createElement('select');
      layer.setAttribute('aria-label','Part '+(index+1)+' layer');
      const inherit = doc.createElement('option'); inherit.value = ''; inherit.textContent = 'Inherit body layer';
      layer.append(inherit);
      const names = copyCollisionLayers(state.root.collisionLayers);
      if (part.layer !== undefined && !names.includes(part.layer)) names.push(part.layer);
      for (const name of names) {
        const option = doc.createElement('option'); option.value = name; option.textContent = name;
        layer.append(option);
      }
      layer.value = part.layer ?? '';
      layerLabel.append('Part layer',layer); row.append(layerLabel);
      layer.onchange = () => {
        if (playing) return;
        const next = structuredClone(node.collisionParts);
        if (layer.value) next[index].layer = layer.value;
        else delete next[index].layer;
        state.setCollisionParts(node,next); refresh(); assetHooks.changed?.();
      };
      // One part can detect freely while its siblings continue to support weight.
      const sensorLabel = doc.createElement('label'), sensor = doc.createElement('input');
      sensor.type = 'checkbox'; sensor.checked = part.sensor === true;
      sensorLabel.append('Sensor part',sensor); row.append(sensorLabel);
      sensor.onchange = () => {
        if (playing) return;
        const next = structuredClone(node.collisionParts);
        next[index].sensor = sensor.checked;
        state.setCollisionParts(node,next); assetHooks.changed?.();
      };
      // An explicit false is meaningful when the body default is one-way.
      const oneWayLabel = doc.createElement('label'), oneWay = doc.createElement('input');
      oneWay.type = 'checkbox';
      oneWay.checked = (part.oneWay ?? node.behaviors?.physics?.oneWay) === true;
      oneWay.setAttribute('aria-label','Part '+(index+1)+' one-way');
      oneWayLabel.append('One-way part',oneWay); row.append(oneWayLabel);
      oneWay.onchange = () => {
        if (playing) return;
        const next = structuredClone(node.collisionParts);
        next[index].oneWay = oneWay.checked;
        state.setCollisionParts(node,next); assetHooks.changed?.();
      };
      const remove = doc.createElement('button'); remove.type = 'button';
      remove.textContent = 'Remove part '+(index+1);
      remove.onclick = () => {
        if (playing) return;
        state.setCollisionParts(node,(node.collisionParts ?? []).filter((_,i)=>i!==index));
        refresh(); assetHooks.changed?.();
      };
      row.append(remove); panel.append(row);
    });
    const add = doc.createElement('button'); add.type = 'button'; add.textContent = 'Add collision part';
    add.onclick = () => {
      if (playing) return;
      const shape = node.shape;
      state.setCollisionParts(node,[...(node.collisionParts ?? []),{x:0,y:0,
        w:shape?.w ?? (shape?.r ? 2*shape.r : 100),h:shape?.h ?? (shape?.r ? 2*shape.r : 64)}]);
      refresh(); assetHooks.changed?.();
    };
    panel.append(add); inspector.append(panel);
  }

  function refresh() {
    massReadouts.length=0;
    renderPresetCatalog();
    renderAssets();
    renderVariables();
    renderTree();
    inspector.replaceChildren();
    // Project physics stays available even with no selected node. These controls
    // use the same atomic state API as code, autosave and workspace history.
    const physicsPanel = doc.createElement('fieldset');
    const physicsTitle = doc.createElement('legend');
    physicsTitle.textContent = 'Project physics'; physicsPanel.append(physicsTitle);
    for (const axis of ['x','y']) {
      const label = doc.createElement('label'), input = doc.createElement('input');
      input.type = 'number'; input.step = 'any';
      input.value = state.root.gravity?.[axis] ?? 0;
      label.append('Gravity '+axis.toUpperCase(),input); physicsPanel.append(label);
      input.onchange = () => {
        if (playing || !Number.isFinite(input.valueAsNumber)) return;
        state.setGravity({x:state.root.gravity?.x ?? 0,y:state.root.gravity?.y ?? 0,
          [axis]:input.valueAsNumber});
      };
    }
    // Keep layer management visible with no selection. Default is permanent.
    const layers = copyCollisionLayers(state.root.collisionLayers);
    const layerPanel = doc.createElement('fieldset'), layerTitle = doc.createElement('legend');
    layerTitle.textContent = 'Collision layers'; layerPanel.append(layerTitle);
    const addName = doc.createElement('input'), addLayer = doc.createElement('button');
    addName.setAttribute('aria-label','New collision layer'); addLayer.textContent = 'Add collision layer';
    addLayer.onclick = () => { if (!playing && state.addCollisionLayer(addName.value)) refresh(); };
    layerPanel.append(addName,addLayer);
    for (const name of layers) {
      const row = doc.createElement('div'), input = doc.createElement('input');
      input.value = name; input.setAttribute('aria-label','Rename layer '+name);
      input.disabled = name === 'Default' || playing;
      input.onchange = () => { if (!playing) { state.renameCollisionLayer(name,input.value); refresh(); } };
      row.append(input);
      if (name !== 'Default') {
        const remove = doc.createElement('button'); remove.textContent = 'Remove layer '+name;
        remove.onclick = () => { if (!playing && state.removeCollisionLayer(name)) refresh(); };
        row.append(remove);
      }
      layerPanel.append(row);
    }
    for (const warning of collisionLayerWarnings(state.root)) {
      const text = doc.createElement('p'); text.textContent = warning; text.setAttribute('role','status'); layerPanel.append(text);
    }
    const layerHelp = doc.createElement('p');
    layerHelp.textContent = 'Mutual permission is required. Empty means all. Unknown names interact with nothing. Code: state.addCollisionLayer(name); state.renameCollisionLayer(from,to); state.removeCollisionLayer(name); state.setCollisionFilter(node, {collisionLayer:"Default",collidesWithLayers:[]});';
    layerPanel.append(layerHelp); inspector.append(physicsPanel,layerPanel);
    const node = state.selection;
    if (!node) { const note = doc.createElement('p'); note.textContent = 'Select a shape to edit it.'; inspector.append(note); return; }
    // Walls and sensors have the same body-level filter door as physics bodies.
    if (node.shape && ['rect','circle'].includes(node.shape.kind)) {
      const panel = doc.createElement('fieldset'), title = doc.createElement('legend');
      title.textContent = 'Body collision filter'; panel.append(title);
      select(panel,'Collision layer', [...new Set([...layers,node.collisionLayer ?? 'Default'])].map(name=>[name,name]),
        node.collisionLayer ?? 'Default', collisionLayer => state.setCollisionFilter(node,{...node,collisionLayer}));
      const label = doc.createElement('label'), choices = doc.createElement('select');
      choices.multiple = true; choices.setAttribute('aria-label','Collides with layers');
      for (const name of [...new Set([...layers,...(node.collidesWithLayers ?? [])])]) {
        const option = doc.createElement('option'); option.value = name; option.textContent = name;
        option.selected = (node.collidesWithLayers ?? []).includes(name); choices.append(option);
      }
      choices.onchange = () => { if (!playing) state.setCollisionFilter(node,{...node,
        collidesWithLayers:Array.from(choices.options).filter(option=>option.selected).map(option=>option.value)}); };
      label.append('Collides with layers (empty means all)',choices); panel.append(label); inspector.append(panel);
    }
    const targets = state.selectionNodes.map(item => item.id);
    const group = targets.length > 1;
    if (group) {
      const note = doc.createElement('p');
      note.textContent = 'Group inspector: relative moves shift outer selected roots in parent-local coordinates. Typed deltas are exact; Move gestures use project snapping. Shared visual fields edit all selected nodes. Logic is a union: behaviors match by kind and rules by array slot. Logic fields show the first available copy, not necessarily a shared value. Edits change only edited settings on existing copies; missing items are skipped. Attach buttons replace that behavior on all nodes; Add rule appends one independent rule to each. Crowd names are numbered in tree order.';
      inspector.append(note);
    }
    if (!group) renderCollisionParts(node);
    const pos = node.transform.position;
    function field(label, type, value, apply, panel = inspector) {
      const wrapper = doc.createElement('label');
      const input = doc.createElement('input');
      input.type = type;
      if (type === 'number') input.step = 'any';
      input.value = value;
      // Update the model without replacing the focused field on every keystroke.
      input.oninput = () => {
        if (playing) return;
        apply(type === 'number' ? input.valueAsNumber : input.value);
        syncMassReadouts();
      };
      wrapper.append(label, input);
      panel.append(wrapper);
    }
    if (!group) {
    // The camera is a scene-wide choice; only the last selected node is edited.
    const followLabel = doc.createElement('label');
    const follow = doc.createElement('input');
    follow.type = 'checkbox';
    follow.checked = state.root.cameraTargetId === node.id;
    follow.onchange = () => {
      if (playing) return;
      if (follow.checked) state.setCameraTarget(node.id);
      else state.clearCameraTarget(node.id);
    };
    followLabel.append(follow, ' Camera follows this in play (one target only)');
    inspector.append(followLabel);
    field('Name', 'text', node.name, value => { state.renameNode(node, value); renderTree(); });
    }

    /** One completed crowd field edit is one history entry through shared state. */
    if (group) {
      const label = doc.createElement('label'), input = doc.createElement('input');
      input.type = 'text'; input.placeholder = 'Base name'; input.setAttribute('aria-label', 'Selection base name');
      input.onchange = () => { if (!playing) { state.renameSelection(input.value, targets); refresh(); } };
      label.append('Selection base name', input); inspector.append(label);
    }
    const tags = doc.createElement('fieldset'), legend = doc.createElement('legend');
    legend.textContent = 'Tag selection'; tags.append(legend);
    let proposedTag = '';
    field('Tag name', 'text', '', value => { proposedTag = value; }, tags);
    for (const [text, remove] of [['Add to selection', false], ['Remove from selection', true]]) {
      const button = doc.createElement('button'); button.type = 'button'; button.textContent = text;
      button.onclick = () => { if (!playing) { state.paintTag(proposedTag, remove, targets); refresh(); } };
      tags.append(button);
    }
    const tagHelp = doc.createElement('p');
    tagHelp.textContent = 'Case-sensitive tags. No outer spaces, braces or line breaks. Existing adds and absent removals do nothing.';
    tags.append(tagHelp); inspector.append(tags);
    const align = doc.createElement('fieldset'), alignTitle = doc.createElement('legend');
    alignTitle.textContent = 'Align'; align.append(alignTitle);
    for (const [mode, text] of [['left','Align left'], ['centerX','Align center X'], ['right','Align right'],
      ['top','Align top'], ['middleY','Align middle Y'], ['bottom','Align bottom'],
      ['horizontal','Distribute horizontally'], ['vertical','Distribute vertically']]) {
      const button = doc.createElement('button'); button.type = 'button'; button.textContent = text;
      button.disabled = targets.length < (['horizontal','vertical'].includes(mode) ? 3 : 2);
      button.onclick = () => {
        if (playing) return;
        const metrics = new Map(entries().filter(row => row.bounds).map(row => [row.node, row.bounds]));
        state.alignSelection(mode, targets, metrics); refresh();
      };
      align.append(button);
    }
    inspector.append(align);
    if (group) {
      // Relative fields avoid presenting the last node's coordinates as a group point.
      for (const axis of ['x', 'y']) {
        const label = doc.createElement('label');
        const input = doc.createElement('input');
        input.type = 'number'; input.step = 'any'; input.value = '0';
        input.onchange = () => {
          if (!playing) state.shiftSelection({ x: 0, y: 0, [axis]: input.valueAsNumber });
          input.value = '0';
        };
        label.append('Move group ' + axis.toUpperCase() + ' by', input);
        inspector.append(label);
      }
    } else {
      field('X', 'number', pos.x, x => state.moveNode(node, { x, y: pos.y }));
      field('Y', 'number', pos.y, y => state.moveNode(node, { x: pos.x, y }));
    }
    /**
     * Bind one shared field to the headless inspector operation.
     * @param {string} key Core property key.
     * @param {string} label Visible and accessible field label.
     * @param {string} type Input type when the values agree.
     */
    function groupField(key, label, type) {
      const current = state.readInspectorProperty(targets, key);
      if (!current.supported) return;
      const wrapper = doc.createElement('label');
      const input = doc.createElement('input');
      // A native color input cannot display an empty mixed value.
      input.type = current.mixed && type === 'color' ? 'text' : type;
      if (type === 'number') input.step = 'any';
      input.value = current.mixed ? '' : current.value;
      input.placeholder = current.mixed ? 'Mixed' : '';
      const caption = doc.createElement('span');
      caption.textContent = label + (current.mixed ? ' (mixed)' : '');
      // Commit on change rather than each keystroke so one field edit is one undo step.
      input.onchange = () => {
        if (playing) return;
        state.applyInspectorProperty(targets, key, type === 'number' ? input.valueAsNumber : input.value);
        const updated = state.readInspectorProperty(targets, key);
        caption.textContent = label + (updated.mixed ? ' (mixed)' : '');
        input.placeholder = updated.mixed ? 'Mixed' : '';
        input.value = updated.mixed ? '' : updated.value;
      };
      wrapper.append(caption, input);
      inspector.append(wrapper);
    }
    if (group) {
      groupField('rotation', 'Rotation (deg)', 'number');
      groupField('scaleX', 'Scale X', 'number');
      groupField('scaleY', 'Scale Y', 'number');
      for (const [key, label, type] of [['w', 'Width', 'number'], ['h', 'Height', 'number'],
        ['r', 'Radius', 'number'], ['color', 'Color', 'color']]) groupField(key, label, type);
    } else {
      const { rotation, scale } = node.transform;
      field('Rotation (deg)', 'number', rotation.z * 180 / Math.PI, value => state.rotateNode(node, value));
      field('Scale X', 'number', scale.x, value => state.scaleNode(node, value, scale.y));
      field('Scale Y', 'number', scale.y, value => state.scaleNode(node, scale.x, value));

      for (const [key, label] of [['w', 'Width'], ['h', 'Height'], ['r', 'Radius'], ['color', 'Color']]) {
        if (node.shape && Object.hasOwn(node.shape, key)) field(label, key === 'color' ? 'color' : 'number', node.shape[key],
          value => state.setShapeProperty(node, key, value));
      }
    }
    if (!group && node.shape?.kind === 'text') {
      field('Text template', 'text', node.shape.template, value => state.setTextTemplate(node, value));
      field('Font size', 'number', node.shape.fontSize, value => state.setShapeProperty(node, 'fontSize', value));
    }
    if (!group && node.shape?.kind !== 'text') select(inspector, 'Appearance', [['', 'Plain shape'], ...listAssets(state.root).map(asset => [asset.id, asset.name])],
      node.assetId ?? '', value => {
        if (!assignAsset(state.root, node, value || null)) return false;
        assetHooks.changed?.();
        return true;
      });
    if (group) renderGroupLogic(targets, node, field);
    else {
      renderBehaviors(node, field);
      field('Queue depth limit (blank means unlimited)', 'text', node.queueDepthLimit ?? '', value => {
        try { state.setQueueDepthLimit(node, value === '' ? undefined : Number(value)); }
        catch (error) { assetHooks.error?.(error.message); }
        refresh();
      });
      renderRules(node, field);
    }
  }
  /**
   * Adapt the existing single-node logic panels to one atomic group API call.
   * Union representatives are session-only, never attached to the scene.
   * Each completed field change is one history step, not one step per node.
   * @param {string[]} ids Explicit selected IDs for behavior and rule edits.
   * @param {object} focus Last selected node, used only for default appearance.
   * @param {Function} field Existing inspector input builder.
   */
  function renderGroupLogic(ids, focus, field) {
    const sample = { ...focus, ...state.readInspectorGroup(ids), group: true };
    const api = Object.create(state);
    function edit(operation, key, value, before) {
      const accepted = state.editInspectorGroup(ids, operation, key, value, before);
      if (accepted) Object.assign(sample, state.readInspectorGroup(ids));
      return accepted;
    }
    api.attachBehavior = (_, value) => edit('editBehavior', value.kind, value, sample.behaviors[value.kind]);
    api.detachBehavior = (_, kind) => edit('removeBehavior', kind);
    api.addRule = (_, value) => value.id?.startsWith('slot:')
      ? edit('editRule', Number(value.id.slice(5)), value, sample.rules.find(rule => rule.id === value.id))
      : edit('addRule', null, value);
    api.removeRule = (_, id) => edit('removeRule', Number(id.slice(5)));
    api.makeSpawnAction = (node, options) => state.makeSpawnAction(node === sample ? focus : node, options);
    // Preserve familiar fields while committing group settings only on change.
    const groupField = (label, type, value, apply, panel) => {
      field(label, type, value, apply, panel);
      const input = panel.lastElementChild?.querySelector('input') ?? panel.children[panel.children.length - 1].querySelector('input');
      input.onchange = input.oninput;
      input.oninput = null;
    };
    const library = [
      // Shared plain-data defaults feed both single and group inspector APIs.
      ['Physics', { kind: 'physics', mass: 1, bounce: 0, friction: 0, gravityScale: 1 }],
      ['Drift', { kind: 'drift', vx: 80, vy: 45 }], ['Bounce', { kind: 'bounce', vx: 80, vy: 45 }],
      ['Wander', { kind: 'wander', speed: 80, turn: 1 }], ['Seek', { kind: 'seek', speed: 80, target: '' }],
      ['Follow', { kind: 'follow', speed: 80, target: '', distance: 60 }], ['Pulse', { kind: 'pulse', speed: 0.5, amount: 0.2 }],
    ];
    for (const [label, value] of library) {
      const button = doc.createElement('button');
      button.type = 'button'; button.textContent = 'Attach ' + label + ' to all';
      button.onclick = () => { if (!playing && edit('addBehavior', value.kind, value)) refresh(); };
      inspector.append(button);
    }
    renderBehaviors(sample, groupField, api);
    renderRules(sample, groupField, api);
  }
  function select(panel, label, choices, value, apply) {
    const wrapper = doc.createElement('label');
    const control = doc.createElement('select');
    for (const [key, text] of choices) {
      const option = doc.createElement('option');
      option.value = key;
      option.textContent = text;
      control.append(option);
    }
    control.value = value;
    control.onchange = () => { if (!playing && apply(control.value)) refresh(); };
    wrapper.append(label, control);
    panel.append(wrapper);
  }

  /**
   * Render editable library settings for the selected node. All changes go
   * through the same attach and detach methods available to scripts.
   * @param {object} node Selected editable scene node.
   * @param {Function} field Shared inspector field builder.
   */
  function renderBehaviors(node, field, api = state) {
    const section = doc.createElement('section');
    section.className = 'behaviors';
    const title = doc.createElement('h3');
    title.textContent = 'Behaviors';
    section.append(title);
    if (!node.behaviors) {
      const empty = doc.createElement('p');
      empty.textContent = 'No behavior attached.';
      section.append(empty);
    }
    function button(label, action) {
      const control = doc.createElement('button');
      control.type = 'button';
      control.textContent = label;
      control.onclick = () => { if (!playing && action()) refresh(); };
      section.append(control);
    }
    const library = [
      // Shared plain-data defaults feed both single and group inspector APIs.
      ['Physics', { kind: 'physics', mass: 1, bounce: 0, friction: 0, gravityScale: 1 }],
      ['Drift', { kind: 'drift', vx: 80, vy: 45 }],
      ['Bounce', { kind: 'bounce', vx: 80, vy: 45 }],
      ['Wander', { kind: 'wander', speed: 80, turn: 1 }],
      ['Seek', { kind: 'seek', speed: 80, target: '' }],
      ['Follow', { kind: 'follow', speed: 80, target: '', distance: 60 }],
      ['Pulse', { kind: 'pulse', speed: 0.5, amount: 0.2 }],
    ];
    for (const [label, defaults] of library) {
      const { kind } = defaults;
      const behavior = node.behaviors?.[kind];
      if (!behavior) {
        if (!node.group) button('Attach ' + label, () => api.attachBehavior(node, defaults));
        continue;
      }
      if (Object.hasOwn(defaults, 'target')) {
        const others = api.listNodes().map(row => row.node).filter(other => other !== node);
        const choices = [['', 'None'], ...others.map((other, i) => [String(i), other.name])];
        const selected = others.findIndex(other => other.id === behavior.target);
        // Assign an ID only when a creator chooses a target, as with rules.
        if (behavior.target && selected < 0) choices.push(['missing', 'Missing node']);
        select(section, label + ' target', choices,
          selected >= 0 ? String(selected) : behavior.target ? 'missing' : '', value => {
            if (value === 'missing') return false;
            const other = value === '' ? null : others[Number(value)];
            if (other) other.id ??= crypto.randomUUID();
            return api.attachBehavior(node, { ...node.behaviors[kind], target: other?.id ?? '' });
          });
      }
      // The optional body flag overrides all parts, using the same validated API.
      if (kind === 'physics') {
        // Authoring policy only. Runtime sleep belongs to the disposable preview.
        const sleep = behavior.sleep && behavior.sleep !== true ? behavior.sleep : SLEEP_DEFAULTS;
        const sleepLabel=doc.createElement('label'), sleepToggle=doc.createElement('input');
        sleepToggle.type='checkbox'; sleepToggle.checked=!!behavior.sleep && sleep.enabled !== false;
        sleepToggle.setAttribute('aria-label','Sleep enabled'); sleepToggle.disabled=playing;
        sleepLabel.append('Sleep enabled',sleepToggle); section.append(sleepLabel);
        sleepToggle.onchange=()=>{
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],sleep:sleepToggle.checked ? {...sleep,enabled:true}:false});
          refresh();
        };
        if (sleepToggle.checked) for (const [key,label] of [['linearThreshold','Sleep linear threshold'],['angularThreshold','Sleep angular threshold'],['seconds','Sleep rest seconds']]) {
          field(label,'number',sleep[key],value=>api.attachBehavior(node,{...node.behaviors[kind],sleep:{...sleep,[key]:value}}),section);
        }
        const sleepHelp=doc.createElement('p');
        sleepHelp.textContent='Optional rest policy. Defaults: 0.01 world units/s, 0.001 rad/s, continuously for 0.5 simulation seconds. Gravity resting on collision counts. Active servo, glides, behaviors and awake joint partners prevent sleep. Movement sleeps; rules and obstacles remain. Play shows a display-only cyan rest readout. Code: state.attachBehavior(node,{...node.behaviors.physics,sleep:{enabled:true,linearThreshold:0.01,angularThreshold:0.001,seconds:0.5}}). Read readSleepState(node) from src/sleep.js. Play edits are disabled.';
        section.append(sleepHelp);

        // Plain nested data, shared with attachBehavior and project validation.
        // Read the latest record on every edit: sibling fields remain mounted.
        const servo = behavior.positionServo ?? {enabled:false,target:{x:0,y:0},speed:120,strength:360};
        const servoLabel = doc.createElement('label'), servoToggle = doc.createElement('input');
        servoToggle.type = 'checkbox'; servoToggle.checked = servo.enabled;
        servoToggle.setAttribute('aria-label','Position servo'); servoToggle.disabled = playing;
        servoLabel.textContent = 'Position servo'; servoLabel.append(servoToggle); section.append(servoLabel);
        servoToggle.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],positionServo:{...(node.behaviors[kind].positionServo ?? servo),enabled:servoToggle.checked}});
          refresh();
        };
        if (behavior.positionServo) {
          // A selector changes interpretation only, never silently converts coordinates.
          select(section,'Servo target space',[['world','World'],['local','Local']],
            servo.targetSpace ?? 'world',targetSpace => {
              const accepted=api.attachBehavior(node,{...node.behaviors[kind],
                positionServo:{...node.behaviors[kind].positionServo,targetSpace}});
              refresh(); return accepted;
            });
          // Anchor selects the aimed body point, independently of target space.
          select(section,'Servo target anchor',[['origin','Origin'],['com','Center of mass']],
            servo.targetAnchor ?? 'origin',targetAnchor => {
              const accepted=api.attachBehavior(node,{...node.behaviors[kind],
                positionServo:{...node.behaviors[kind].positionServo,targetAnchor}});
              refresh(); return accepted;
            });
          for (const axis of ['x','y']) field('Servo target '+axis.toUpperCase()+' '+(servo.targetSpace ?? 'world'), 'number', servo.target[axis], value =>
            api.attachBehavior(node,{...node.behaviors[kind],positionServo:{...node.behaviors[kind].positionServo,target:{...node.behaviors[kind].positionServo.target,[axis]:value}}}),section);
          for (const key of ['speed','strength']) field('Servo '+key,'number',servo[key],value =>
            api.attachBehavior(node,{...node.behaviors[kind],positionServo:{...node.behaviors[kind].positionServo,[key]:value}}),section);
        }
        const servoHelp = doc.createElement('p');
        servoHelp.textContent = 'Target in transform units: Origin aims the origin; Center of mass aims the active COM, or origin when COM is off. Space and anchor are independent. The cyan target is the destination of the chosen point; the COM crosshair shows the current COM. World is fixed; Local uses the full parent frame (rotation and scale included). Parentless Local equals World. Changing space reinterprets the same numbers. Speed in units per second (120), strength in units per second squared (360). A moving parent carries the child first; the servo corrects relative Drift within its caps. A fast parent is not clamped by servo speed. Excess pushes yield then return. No torque. Position glides win. Code: state.attachBehavior(node, {...node.behaviors.physics, positionServo:{enabled:true,target:{x:300,y:200},targetSpace:"local",speed:120,strength:360}}); The selected target marker is display-only, like hinge gizmos.';
        section.append(servoHelp);
        // Both authoring doors replace the same validated behavior atomically.
        const angularLabel = doc.createElement('label'), angular = doc.createElement('input');
        angular.type = 'checkbox'; angular.checked = behavior.angularResponse === true;
        angularLabel.append('Angular response',angular); section.append(angularLabel);
        angular.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],angularResponse:angular.checked});
        };
        // A boolean selects the pivot; computed coordinates are never authored.
        const comLabel = doc.createElement('label'), com = doc.createElement('input');
        com.type = 'checkbox'; com.checked = behavior.centerOfMass === true;
        com.setAttribute('aria-label','Center of mass'); com.disabled = playing;
        comLabel.append('Center of mass',com); section.append(comLabel);
        com.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],centerOfMass:com.checked});
          refresh();
        };
        const comHelp = doc.createElement('p');
        massDiagnostic(comHelp,node,' Requires Angular response. Base mass at local zero plus each part mass at its X,Y center, no area weighting. Marker is display-only. Code: state.attachBehavior(node, {...node.behaviors.physics, angularResponse:true, centerOfMass:true}); Read: centerOfMass(node) from src/mass-properties.js.');
        section.append(comHelp);
        // Traction uses the same validator as scripted authoring and codecs.
        const tractionLabel = doc.createElement('label'), traction = doc.createElement('input');
        traction.type = 'checkbox'; traction.checked = behavior.traction === true;
        tractionLabel.append('Traction',traction); section.append(tractionLabel);
        traction.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],traction:traction.checked});
        };
        const tractionHelp = doc.createElement('p');
        tractionHelp.textContent = 'Traction couples spin and Drift at solid contacts. Requires Angular response and friction. Code: state.attachBehavior(node, {kind:"physics", angularResponse:true, traction:true, friction:1, spin:1}); Active pivot arms determine rolling speed. Gravity is torque-free; hinges can apply torque.';
        section.append(tractionHelp);

        /** Rolling resistance is optional plain physics data, never a rule action. */
        const rollingLabel = doc.createElement('label'), rolling = doc.createElement('input');
        rolling.type = 'checkbox'; rolling.checked = behavior.rollingResistance > 0;
        rollingLabel.append('Rolling resistance',rolling); section.append(rollingLabel);
        rolling.onchange = () => {
          // Read current siblings: changing traction must not reset the coefficient.
          if (!playing && api.attachBehavior(node,{...node.behaviors[kind],
            rollingResistance:rolling.checked ? 12 : false})) refresh();
        };
        if (behavior.rollingResistance > 0) field('Rolling deceleration','number',
          behavior.rollingResistance,value=>api.attachBehavior(node,{...node.behaviors[kind],
            rollingResistance:value}),section);
        const rollingHelp = doc.createElement('p');
        rollingHelp.textContent = 'Needs active Traction, Angular response and nonzero friction at a solid contact. Resists matched rolling, not sliding. Deceleration is world units per second squared; default 12 gently stops a 60 units/s roll in 5 seconds. Larger stops faster; capped at rest without reversal. Code: state.attachBehavior(node, {...node.behaviors.physics, rollingResistance:12}); False or absent is off. No new rules action.';
        section.append(rollingHelp);


        field('Spin (rad/s)', 'number', behavior.spin ?? 0, value =>
          api.attachBehavior(node,{...node.behaviors[kind],spin:value}),section);
        const angularHelp = doc.createElement('p');
        angularHelp.textContent = 'Origin-based by default; Center of mass opts into the computed pivot. Opt in for spin and impact torque. Code: state.attachBehavior(node, {kind:"physics", angularResponse:true, spin:1}); Spin is radians per second; gravity applies no torque; hinges may apply torque.';
        section.append(angularHelp);
        const wrapper = doc.createElement('label'), input = doc.createElement('input');
        input.type = 'checkbox'; input.checked = behavior.sensor === true;
        wrapper.append('Physics sensor',input); section.append(wrapper);
        input.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],sensor:input.checked});
        };
        const help = doc.createElement('p');
        help.textContent = 'Sensor detects without response. Code: state.attachBehavior(node, {kind:"physics", sensor:true}); Parts: state.setCollisionParts(node, [{x:0,y:0,w:100,h:64,sensor:true}]);';
        section.append(help);
        const oneWayLabel = doc.createElement('label'), oneWay = doc.createElement('input');
        oneWay.type = 'checkbox'; oneWay.checked = behavior.oneWay === true;
        oneWayLabel.append('One-way physics body',oneWay); section.append(oneWayLabel);
        oneWay.onchange = () => {
          if (!playing) api.attachBehavior(node,{...node.behaviors[kind],oneWay:oneWay.checked});
        };
        const oneWayHelp = doc.createElement('p');
        oneWayHelp.textContent = 'Only composed local top supports a landing. Sides and below pass with detection. Sensors remain pure detection. Code: state.attachBehavior(node, {kind:"physics", oneWay:true}); Part override: state.setCollisionParts(node, [{x:0,y:0,w:100,h:64,oneWay:false}]); Use a Drop through one-way platforms rule to deliberately pass.';
        section.append(oneWayHelp);
      }
      for (const axis of Object.keys(defaults).filter(key => typeof defaults[key] === 'number')) {
        // Read the latest data so editing the second axis keeps the first edit.
        field(label + ' ' + axis, 'number', behavior[axis] ?? defaults[axis], value =>
          api.attachBehavior(node, { ...node.behaviors[kind], [axis]: value }), section);
      }
      button('Remove ' + label, () => api.detachBehavior(node, kind));
    }
    inspector.append(section);
  }
  /** Capture only while the binder owns focus, without a global editor listener.
   * @param {HTMLButtonElement} control Capture button for one rule.
   * @param {Function} save Accept the physical code and display label.
   */
  function bindKey(control, save) {
    const original = control.textContent;
    let active = false;
    control.onclick = () => {
      if (playing) return;
      active = !active;
      control.focus();
      control.textContent = active ? 'Press a key now (or click to cancel)' : original;
    };
    control.onblur = () => {
      active = false;
      control.textContent = original;
    };
    control.onkeydown = event => {
      if (!active || playing || !event.code || event.code === 'Unidentified') return;
      event.preventDefault();
      event.stopPropagation();
      // Ignore the activation key's repeats. A fresh press can bind any code.
      if (event.repeat) return;
      active = false;
      const labels = { ' ': 'Space', ArrowUp: 'Up Arrow', ArrowDown: 'Down Arrow',
        ArrowLeft: 'Left Arrow', ArrowRight: 'Right Arrow' };
      const visible = event.key && !['Unidentified', 'Dead', 'Process'].includes(event.key);
      const label = labels[event.key] ?? (visible ? event.key : event.code.replace(/([a-z])([A-Z])/g, '$1 $2'));
      // Physical code, not the layout-dependent label, is the matching identity.
      if (save(event.code, label)) refresh();
      else control.textContent = original;
    };
  }

  /** Render attached rules and preserve focus during inline parameter edits.
   * @param {object} node Selected scene node.
   * @param {Function} field Shared inspector input builder.
   */
  // UI-only choice, never a saved action flag. Unequal factors always show both axes.
  const separateScaleFactors = new Set();
  /**
   * Render visual rules against the shared authoring API. Scale by defaults to
   * one shared factor; separate factors expose the existing XY scale shape.
   * @param {object} node Selected scene node.
   * @param {Function} field Inspector field builder.
   * @param {object} api Shared scene editing operations.
   */
  function renderRules(node, field, api = state) {
    const section = doc.createElement('section');
    section.className = 'behaviors';
    const title = doc.createElement('h3');
    title.textContent = 'Rules';
    section.append(title);
    // Focus supplies Copy; Paste always appends to all explicit selected nodes.
    for (const [text, operation] of [['Copy rules', 'copyRules'], ['Paste rules', 'pasteRules']]) {
      const button = doc.createElement('button'); button.type = 'button'; button.textContent = text;
      button.disabled = operation === 'pasteRules' && !state.canPasteRules;
      button.onclick = () => { if (!playing) { state[operation](); refresh(); } };
      section.append(button);
    }
    const actions = [['setServoSpeed', 'Set servo speed'], ['setServoStrength', 'Set servo strength'], ['setServoTarget', 'Set servo target'], ['changeColor', 'Change color'], ['destroy', 'Destroy'], ['dropThroughOneWay', 'Drop through one-way platforms'], ['setJointMotorSpeed', 'Set joint motor speed'], ['stop', 'Stop'],
      ['reverse', 'Reverse'], ['push', 'Push'], ['spawn', 'Spawn'], ['moveBy', 'Move by'], ['moveTo', 'Move to'],
      ['rotateBy', 'Rotate by'], ['rotateTo', 'Rotate to'], ['scaleTo', 'Scale to'], ['scaleBy', 'Scale by'], ['cancelQueuedByLabel', 'Cancel queued by label'], ['runPreset', 'Run preset'],
      ['setVariable', 'Set variable'], ['changeVariable', 'Change variable'], ['appendVariable', 'Append to variable']];
    // Numeric-only actions never offer string targets. A rejected edit restores the UI.
    const definitions = api.listVariables();
    const typeOf = name => definitions.find(v => v.name === name)?.type ?? 'number';
    const literal = name => typeOf(name) === 'string' ? '' : 0;
    const firstVariable = kind => definitions.find(v => kind !== 'changeVariable' || (v.type ?? 'number') === 'number')?.name ?? 'missing';
    const defaultCondition = variable => ({ kind: typeOf(variable) === 'string' ? 'isExactly' : 'exactly', variable, value: literal(variable) });
    const sounds = listSounds(api.root);
    if (sounds.length || node.rules?.some(rule => rule.then.kind === 'playSound')) actions.push(['playSound', 'Play sound']);
    const others = api.listNodes().map(row => row.node).filter(other => other !== node);
    function button(panel, label, apply) {
      const control = doc.createElement('button');
      control.type = 'button';
      control.textContent = label;
      control.onclick = () => { if (!playing && apply()) refresh(); };
      panel.append(control);
    }

    /** Share selector controls between edge events and persistent state tests. */
    function overlapFilter(panel, value, update) {
      const filter = value.filter ?? 'name';
      select(panel, 'Overlap filter', [['any', 'Any node'], ['name', 'Exact node name'], ['tag', 'Tag']],
        filter, filter => update({ filter, name: '', tag: '' }));
      // Collision targets offer existing names and tags as a working picker.
      // The text field remains available for a target that will be spawned later.
      if (['collidesWith','separatesFrom'].includes(value.kind) && filter !== 'any') {
        const key = filter === 'tag' ? 'tag' : 'name';
        const values = [...new Set(others.flatMap(other => key === 'tag' ? other.tags ?? [] : [other.name]))];
        const current = value[key] ?? '';
        if (current && !values.includes(current)) values.push(current);
        select(panel,'Collision target',[['','Any body'],...values.filter(Boolean).map(text => [text,text])],
          current,text => update({[key]:text}));
      }
      if (filter === 'name') field('Other node name (blank means any)', 'text', value.name ?? '', name => update({ name }), panel);
      if (filter === 'tag') field('Other node tag (blank means any)', 'text', value.tag ?? '', tag => update({ tag }), panel);
    }

      function variableChoices(name, numbersOnly = false, stringsOnly = false) {
        const variables = definitions.filter(v => (!numbersOnly || (v.type ?? 'number') === 'number') && (!stringsOnly || v.type === 'string')).map(v => [v.name, v.name]);
        return variables.some(([key]) => key === name) ? variables : [...variables, [name, '(missing or incompatible) ' + name]];
      }

    /** Render leaf action fields once for both legacy actions and ordered sequences. */
    function actionEditor(panel, rule, current, edit) {
      select(panel, 'Then', actions, rule.then.kind, kind => edit({ then: kind === 'spawn' ? api.makeSpawnAction(node)
        : kind === 'setServoSpeed' ? setServoSpeedAction(120)
        : kind === 'setServoStrength' ? setServoStrengthAction(360)
        : kind === 'setServoTarget' ? setServoTargetAction({x:700,y:300})
        : kind === 'setJointMotorSpeed' ? jointMotorSpeedAction(90)
        : kind === 'playSound' ? { kind, soundId: sounds[0]?.id ?? 'missing' }
        : ['setVariable', 'changeVariable', 'appendVariable'].includes(kind) ? { kind, variable: firstVariable(kind), value: literal(firstVariable(kind)) }
        : kind === 'moveBy' ? { kind, dx: 0, dy: 0, seconds: 1, easing: 'linear' }
        : kind === 'moveTo' ? { kind, x: 0, y: 0, seconds: 1, easing: 'linear' }
        : kind === 'rotateBy' || kind === 'rotateTo' ? { kind, degrees: 0, seconds: 1, easing: 'linear' }
        : kind === 'scaleTo' || kind === 'scaleBy' ? { kind, x: 1, y: 1, seconds: 1, easing: 'linear' }
        : kind === 'cancelQueuedByLabel' ? { kind, label: 'sequence' }
        : kind === 'runPreset' ? { kind, presetId: listSequencePresets(state.root)[0]?.id ?? 'missing' }
        : kind === 'push' ? { kind, vx: 0, vy: 0 }
        : kind === 'changeColor' ? { kind, color: node.shape?.color ?? '#000000' } : { kind } }));
      // Blank editor text removes the selector, preserving legacy owner behavior.
      // Keep a not-yet-filled selector kind in the control, not in project data.
      if (rule.then && !['setJointMotorSpeed','setServoTarget','setServoSpeed','setServoStrength'].includes(rule.then.kind)) {
        let targetKind = rule.then.target?.kind ?? 'name';
        select(panel, 'Target matching', [['name', 'Exact node name'], ['tag', 'Node tag']], targetKind, kind => {
          targetKind = kind;
          if (current().then.target) edit({ then: { ...current().then,
            target: { kind, value: current().then.target.value } } });
        });
        field('Target (blank means this node)', 'text', rule.then.target?.value ?? '', value => {
          const { target, ...then } = current().then;
          edit({ then: value === '' ? then : { ...then, target: { kind: targetKind, value } } });
        }, panel);
      }
      if (['setServoSpeed','setServoStrength'].includes(rule.then.kind)) {
        // Both controls build the same validated leaf used by code and presets.
        const speed = rule.then.kind === 'setServoSpeed';
        const build = speed ? setServoSpeedAction : setServoStrengthAction;
        const label = speed ? 'Servo speed' : 'Servo strength';
        select(panel,label+' write',[['unchanged','Leave unchanged'],['set','Set value']],
          rule.then.value === undefined ? 'unchanged' : 'set',value =>
            edit({then:build(value === 'unchanged' ? undefined : speed ? 120 : 360)}));
        if (rule.then.value !== undefined) field(label,'number',rule.then.value,value => {
          if (!Number.isFinite(value) || value <= 0) return;
          edit({then:build(value)});
        },panel);
        const help = doc.createElement('p');
        help.textContent = 'Tunes this node own existing position servo, even when off. Positive finite '+
          (speed ? 'world units per second.' : 'world units per second squared.')+
          ' Leave unchanged writes nothing. Keeps target, target space, enabled state and Drift. No wake from tuning alone. Steering uses the new cap next movement pass. Play writes affect only the preview; Stop keeps authored tuning. A live serialized snapshot retains its tuning, like setServoTarget.';
        panel.append(help);
        const code = doc.createElement('pre');
        const name = speed ? 'setServoSpeedAction' : 'setServoStrengthAction';
        code.textContent = 'import { '+name+' } from "./src/servo-actions.js";\nstate.addRule(node, {when:{kind:"key",code:"KeyT",label:"t",mode:"tapped"}, then:'+name+'('+
          (rule.then.value === undefined ? '' : rule.then.value)+')});';
        panel.append(code);
      }
      if (rule.then.kind === 'setServoTarget') {
        // Coordinates belong to this actor, never the generic recipient selector.
        select(panel,'Servo action target space',[['unchanged','Leave unchanged'],['world','World'],['local','Local']],
          rule.then.targetSpace ?? 'unchanged',value => {
            const leaf=current().then;
            return edit({then:setServoTargetAction(leaf.target,{on:leaf.on,targetAnchor:leaf.targetAnchor,
              ...(value !== 'unchanged' && {targetSpace:value})})});
          });
        select(panel,'Servo action target anchor',[['unchanged','Leave unchanged'],['origin','Origin'],['com','Center of mass']],
          rule.then.targetAnchor ?? 'unchanged',value => {
            const leaf=current().then;
            return edit({then:setServoTargetAction(leaf.target,{on:leaf.on,targetSpace:leaf.targetSpace,
              ...(value !== 'unchanged' && {targetAnchor:value})})});
          });
        for (const axis of ['x','y']) field('Servo target '+axis.toUpperCase()+' '+(rule.then.targetSpace ?? 'unchanged space'), 'number', rule.then.target[axis], value => {
          if (!Number.isFinite(value)) return;
          const leaf = current().then;
          edit({then:setServoTargetAction({...leaf.target,[axis]:value},{on:leaf.on,targetSpace:leaf.targetSpace,targetAnchor:leaf.targetAnchor})});
        }, panel);
        select(panel, 'Servo on', [['unchanged','Leave unchanged'],['on','On'],['off','Off']],
          rule.then.on === undefined ? 'unchanged' : rule.then.on ? 'on' : 'off', value =>
            edit({then:setServoTargetAction(current().then.target,
              {targetSpace:current().then.targetSpace,targetAnchor:current().then.targetAnchor,...(value === 'unchanged' ? {} : {on:value === 'on'})})}));
        const help = doc.createElement('p');
        help.textContent = 'Sets this node own position servo target. Anchor is Origin or Center of mass, independent of space. Leave unchanged preserves anchor, defaulting to Origin on first use. COM-off uses origin. Anchor-only tuning never wakes. World is fixed; Local composes through the full parent frame and parentless Local equals World. Leave unchanged preserves the existing space, defaulting to World on first use. Requires Physics. First use creates enabled true, speed 120 and strength 360 unless Off is selected, which is a harmless no-op without a servo. Unchanged preserves an existing enabled state. Existing speed, strength and omitted targetSpace survive. Rules steer next movement pass. Off releases immediately with Drift retained. The servo owns immovable warnings.';
        panel.append(help);
        const code = doc.createElement('pre');
        code.textContent = 'import { setServoTargetAction } from "./src/servo-actions.js";\nstate.addRule(node, {when:{kind:"key",code:"KeyT",label:"t",mode:"tapped"}, then:setServoTargetAction('
          + JSON.stringify(rule.then.target) + ',' + JSON.stringify({...(rule.then.on !== undefined && {on:rule.then.on}),...(rule.then.targetSpace !== undefined && {targetSpace:rule.then.targetSpace}),...(rule.then.targetAnchor !== undefined && {targetAnchor:rule.then.targetAnchor})}) + ')});';
        panel.append(code);
      }
      if (rule.then.kind === 'setJointMotorSpeed') {
        // Explicit kind keeps linear world units separate from legacy hinge degrees.
        const linear=rule.then.jointKind==='SLIDER',factor=linear?1:180/Math.PI;
        const authorSpeed=()=>current().then.speed*(current().then.jointKind==='SLIDER'?1:180/Math.PI);
        select(panel,'Motor joint kind',[['HINGE','Hinge'],['SLIDER','Slider']],
          rule.then.jointKind??'HINGE',jointKind=>edit({then:jointMotorSpeedAction(authorSpeed(),
            {jointKind,on:current().then.on,jointName:current().then.jointName})}));
        field(linear?'Motor speed (units/s)':'Motor speed (degrees/s)', 'number', rule.then.speed*factor, speed =>
          Number.isFinite(speed) && edit({then:jointMotorSpeedAction(speed,
            {on:current().then.on,jointKind:current().then.jointKind,jointName:current().then.jointName})}), panel);
        // Three states preserve absence rather than silently enabling an old motor.
        select(panel, 'Motor on', [['unchanged','Leave unchanged'],['on','On'],['off','Off']],
          rule.then.on === undefined ? 'unchanged' : rule.then.on ? 'on' : 'off', value =>
            edit({then:jointMotorSpeedAction(authorSpeed(),{jointKind:current().then.jointKind,jointName:current().then.jointName,
              ...(value !== 'unchanged' && {on:value === 'on'})})}));
        // Use project names, retaining a stale selection visibly like other selectors.
        const names=(state.root.joints??[]).filter(j=>j.name?.trim()).map(j=>[j.name,j.name]);
        if(rule.then.jointName && !names.some(([name])=>name===rule.then.jointName))
          names.push([rule.then.jointName,rule.then.jointName+' (missing joint)']);
        select(panel,'Motor joint name',[['','All attached of selected kind'],...names],
          rule.then.jointName??'',jointName=>edit({then:jointMotorSpeedAction(authorSpeed(),
            {jointKind:current().then.jointKind,on:current().then.on,...(jointName && {jointName})})}));
        const help = doc.createElement('p');
        help.textContent = 'Sets every live joint of the selected kind attached to this node at either endpoint, or only the exact named joint when selected. Kind must still match to preserve units. A plain joint gets an enabled motor and default strength 360 in authoring units. No match warns once. Rules affect the next movement pass. Zero with the motor on brakes relative velocity to zero and holds. Off stores speed for later; unchanged preserves an existing enabled state. Sliders use B minus A world units/s, hinges degrees/s.';
        panel.append(help);
        const code = doc.createElement('pre');
        code.textContent = 'import { jointMotorSpeedAction } from "./src/joints.js";\nstate.addRule(node, {when:{kind:"key",code:"KeyO",label:"o",mode:"tapped"}, then:jointMotorSpeedAction('
          + (rule.then.speed*factor) + ', ' + JSON.stringify({jointKind:rule.then.jointKind,on:rule.then.on,jointName:rule.then.jointName}) + ')});';
        panel.append(code);
      }
      if (rule.then.kind === 'dropThroughOneWay') {
        // Explain the exact shared command where creators choose the action.
        const help = doc.createElement('p');
        help.textContent = 'Refresh one runtime pass for at most thirty collision frames, ending earlier when fully clear. No impulse; gravity or Drift must carry the fall. Solids still block. Code: dropThroughOneWay(world, ownerId, {target:{kind:"tag",value:"players"}}); Omit options for self. Optional queued:true waits in the capped position FIFO; no looping.';
        panel.append(help);
      }
      if (rule.then.kind === 'runPreset') {
        const presets = listSequencePresets(state.root).map(preset => [preset.id, preset.name]);
        if (!presets.some(([id]) => id === rule.then.presetId)) presets.push([rule.then.presetId, '(missing preset)']);
        select(panel, 'Sequence preset', presets, rule.then.presetId,
          presetId => edit({ then: { ...current().then, presetId } }));
      }
      if (['setVariable', 'changeVariable', 'appendVariable'].includes(rule.then.kind)) {
        select(panel, 'Variable', variableChoices(rule.then.variable, rule.then.kind === 'changeVariable'), rule.then.variable,
          variable => edit({ then: { ...current().then, variable, value: literal(variable) } }));
        const text = typeOf(rule.then.variable) === 'string';
        field(rule.then.kind === 'appendVariable' ? 'Append template' : text ? 'Text literal' : 'Number', text || rule.then.kind === 'appendVariable' ? 'text' : 'number', rule.then.value, value => edit({ then: { ...current().then, value } }), panel);
      }
      if (rule.then.kind === 'changeColor') field('Color', 'color', rule.then.color,
        color => edit({ then: { ...current().then, kind: 'changeColor', color } }), panel);
      if (rule.then.kind === 'push') for (const axis of ['vx', 'vy']) {
        field(axis, 'number', rule.then[axis], value => edit({ then: { ...current().then, [axis]: value } }), panel);
      }
      // Reuse inspector fields so inline edits keep the latest sibling values.
      if (['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy'].includes(rule.then.kind)) {
        const axes = rule.then.kind === 'moveBy' ? [['dx', 'Delta X'], ['dy', 'Delta Y']]
          : rule.then.kind.startsWith('rotate') ? [['degrees', 'Degrees']]
          : rule.then.kind === 'scaleTo' ? [['x', 'Scale X'], ['y', 'Scale Y']]
          : [['x', 'X'], ['y', 'Y']];
        if (rule.then.kind === 'scaleBy') {
          const separate = separateScaleFactors.has(rule.id) || rule.then.x !== rule.then.y;
          const label = doc.createElement('label');
          const toggle = doc.createElement('input');
          toggle.type = 'checkbox'; toggle.checked = separate;
          toggle.addEventListener('change', () => {
            if (toggle.checked) { separateScaleFactors.add(rule.id); refresh(); }
            else {
              separateScaleFactors.delete(rule.id);
              if (edit({ then: { ...current().then, y: current().then.x } })) refresh();
            }
          });
          const caption = doc.createElement('span'); caption.textContent = 'Separate factors';
          label.append(toggle, caption); panel.append(label);
          if (!separate) {
            field('Factor', 'number', rule.then.x, value =>
              edit({ then: { ...current().then, x: value, y: value } }), panel);
            axes.length = 0;
          } else axes.splice(0, axes.length, ['x', 'Factor X'], ['y', 'Factor Y']);
        }
        for (const [key, label] of [...axes, ['seconds', 'Seconds']]) {
          field(label, 'number', rule.then[key], value =>
            edit({ then: { ...current().then, [key]: value } }), panel);
        }
        select(panel, 'Easing', [['linear', 'Linear'], ['ease-in', 'Ease in'],
          ['ease-out', 'Ease out'], ['smooth', 'Smooth (ease in out)']], rule.then.easing,
          easing => edit({ then: { ...current().then, easing } }));
      }
      if (['dropThroughOneWay', 'moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy'].includes(rule.then.kind)) {
        // Drop uses the position FIFO without becoming a transform or loop.
        // Use the same validated action edit path as numeric and easing fields.
        const label = doc.createElement('label');
        const wait = doc.createElement('input');
        wait.type = 'checkbox';
        wait.checked = rule.then.queued === true;
        wait.onchange = () => {
          const then = { ...current().then };
          if (wait.checked) then.queued = true;
          else { delete then.queued; delete then.label; delete then.loop; }
          // Queueing changes which metadata controls exist, not just values.
          if (edit({ then })) refresh();
        };
        const channelName = rule.then.kind === 'dropThroughOneWay' || rule.then.kind.startsWith('move') ? 'move'
          : rule.then.kind.startsWith('rotate') ? 'rotation' : 'scale';
        label.append(wait, 'Wait for the current ' + channelName + ' to finish');
        panel.append(label);
        // Metadata is stored only on queued actions, never on a hidden plan.
        if (rule.then.queued) {
          field('Queue label (optional)', 'text', rule.then.label ?? '', value => {
            const then = { ...current().then };
            if (value === '') delete then.label;
            else then.label = value;
            edit({ then });
          }, panel);
          if (rule.then.kind !== 'dropThroughOneWay') {
          const loopLabel = doc.createElement('label');
          const loop = doc.createElement('input');
          loop.type = 'checkbox';
          loop.checked = rule.then.loop === true;
          loop.onchange = () => {
            const then = { ...current().then };
            if (loop.checked) then.loop = true;
            else delete then.loop;
            edit({ then });
          };
          loopLabel.append(loop, 'Loop at the back of this channel queue');
          panel.append(loopLabel);
          }
        }
      }
      if (rule.then.kind === 'cancelQueuedByLabel') {
        field('Queue label to cancel', 'text', rule.then.label,
          label => edit({ then: { ...current().then, label } }), panel);
      }
      if (rule.then.kind === 'playSound') {
        const choices = sounds.map(sound => [sound.id, sound.name]);
        if (!sounds.some(sound => sound.id === rule.then.soundId)) choices.unshift([rule.then.soundId, '(missing sound)']);
        select(panel, 'Sound', choices, rule.then.soundId, soundId => edit({ then: { ...current().then, soundId } }));
        field('Sound cooldown (ms)', 'number', rule.then.cooldown ?? (rule.when.kind === 'touch' ? TOUCH_SPAWN_COOLDOWN : 0),
          cooldown => edit({ then: { ...current().then, cooldown: Number.isNaN(cooldown) ? undefined : cooldown } }), panel);
      }
      if (rule.then.kind === 'spawn') {
        // The saved capture is authoritative; source edits require recapture.
        const recipeInfo = doc.createElement('p');
        const recipeCount = rule.then.template.jointRecipes?.length ?? 0;
        recipeInfo.textContent = 'Captured joints: '+recipeCount
          +'. Internal links rebind to each newborn assembly. External links are not captured.';
        panel.append(recipeInfo);
        // One space controls both offset and birth velocity, never two hidden modes.
        select(panel, 'Spawn origin', [['', 'Legacy anchor'], ['owner', 'Acting node world position']],
          rule.then.atOwner ? 'owner' : '', value => {
            const { atOwner, ...then } = current().then;
            return edit({ then: value === 'owner' ? { ...then, atOwner: true } : then });
          });
        select(panel, 'Spawn space', [['', 'Legacy placement'], ['world', 'World'], ['local', 'Owner local']],
          rule.then.space ?? '', value => {
            const { space, ...then } = current().then;
            return edit({ then: value ? { ...then, space: value } : then });
          });
        select(panel, 'Initial velocity', [['', 'Template Drift unchanged'], ['set', 'Set Drift at birth']],
          rule.then.initialVelocity ? 'set' : '', value => {
            const { initialVelocity, ...then } = current().then;
            return edit({ then: value ? { ...then, initialVelocity: { x: 0, y: 0 } } : then });
          });
        if (rule.then.initialVelocity) for (const axis of ['x', 'y']) {
          field('Initial velocity ' + axis.toUpperCase(), 'number', rule.then.initialVelocity[axis], value =>
            edit({ then: { ...current().then, initialVelocity: { ...current().then.initialVelocity, [axis]: value } } }), panel);
        }
        // Parent selectors use the same plain data and controls as action targets.
        // Blank removes the field entirely so old root spawning stays unchanged.
        let parentKind = rule.then.parent?.kind ?? 'name';
        select(panel, 'Parent matching', [['name', 'Exact node name'], ['tag', 'Node tag']], parentKind, kind => {
          parentKind = kind;
          if (current().then.parent) edit({ then: { ...current().then,
            parent: { kind, value: current().then.parent.value } } });
        });
        field('Parent (blank means scene root)', 'text', rule.then.parent?.value ?? '', value => {
          const { parent, ...then } = current().then;
          edit({ then: value === '' ? then : { ...then, parent: { kind: parentKind, value } } });
        }, panel);
        // Replacing the source takes a new snapshot; ordinary edits never recapture it.
        const sources = api.listNodes().map(row => row.node);
        select(panel, 'Spawn source', [['', 'Snapshot: ' + rule.then.template.name],
          ...sources.map((source, i) => [String(i), source.name])], '', value => value !== ''
          && edit({ then: api.makeSpawnAction(sources[Number(value)], current().then) }));
        for (const [key, label] of [['x', 'Spawn X offset'], ['y', 'Spawn Y offset'], ['cooldown', 'Spawn cooldown (ms)']]) {
          const fallback = key === 'cooldown' && rule.when.kind === 'touch' ? TOUCH_SPAWN_COOLDOWN : 0;
          field(label, 'number', rule.then[key] ?? fallback, value => {
            const then = { ...current().then };
            if (Number.isNaN(value)) delete then[key];
            else then[key] = value;
            return edit({ then });
          }, panel);
        }
      }
    }

    // Drag state is editor-local. The drop calls the exact same public move as code.
    let dragging = null;
    function dragHandle(host, label, payload) {
      if (node.group) return;
      const handle = doc.createElement('button');
      handle.type = 'button'; handle.textContent = label; handle.draggable = true;
      handle.ondragstart = event => {
        if (playing) { event.preventDefault(); return; }
        event.stopPropagation(); dragging = payload;
        event.dataTransfer?.setData('text/plain', label);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      };
      handle.ondragend = () => { dragging = null; };
      host.append(handle);
    }
    function dropTarget(host, label, type, apply) {
      if (node.group) return;
      const target = doc.createElement('div');
      target.className = 'rule-drop'; target.textContent = label;
      target.setAttribute('aria-label', label);
      target.style.borderTop = '1px dashed currentColor';
      target.ondragover = event => {
        if (!playing && dragging?.type === type) { event.preventDefault(); event.stopPropagation(); }
      };
      target.ondrop = event => {
        event.preventDefault(); event.stopPropagation();
        const payload = dragging; dragging = null;
        if (!playing && payload?.type === type && apply(payload)) refresh();
      };
      host.append(target);
    }

    for (const [ruleIndex, rule] of (node.rules ?? []).entries()) {
      dropTarget(section, 'Drop rule before ' + (ruleIndex + 1), 'rule', payload => api.moveRule(node, payload.index, ruleIndex));
      const panel = doc.createElement('fieldset');
      if (node.group) { const legend = doc.createElement('legend'); legend.textContent = 'Rule slot ' + (Number(rule.id.slice(5)) + 1) + ' (first available copy)'; panel.append(legend); }
      dragHandle(panel, 'Drag rule ' + (ruleIndex + 1), { type: 'rule', index: ruleIndex });
      const current = () => node.rules.find(entry => entry.id === rule.id);
      const edit = patch => {
        const noNumberTarget = patch.then?.kind === 'changeVariable' && !definitions.some(v => (v.type ?? 'number') === 'number');
        const noStringTarget = patch.then?.kind === 'appendVariable' && !definitions.length;
        const accepted = !noNumberTarget && !noStringTarget && api.addRule(node, { ...current(), ...patch });
        if (!accepted) {
          const attempted = patch.then ?? current().then;
          assetHooks.error?.(queueActionError(attempted) || attempted.kind === 'scaleBy' && scaleByError(attempted)
            || 'Invalid rule: use matching literal types. Change variable and numeric comparisons require numbers. Append requires text for strings or a finite number or template for numbers.');
          refresh();
        }
        return accepted;
      };
      select(panel, 'When', [['collidesWith', 'Collides with'], ['separatesFrom', 'Separates from'], ['overlapBegins', 'Overlap begins'], ['overlapEnds', 'Overlap ends'], ['touch', 'Touches'], ['worldStart', 'When the world starts'], ['key', 'Key press'],
        ['every', 'Every N seconds'], ['after', 'Once after N seconds']], rule.when.kind,
        kind => edit({ when: ['overlapBegins', 'overlapEnds', 'collidesWith', 'separatesFrom'].includes(kind) ? { kind, name: '' }
          : kind === 'touch' ? { kind, target: 'anything' }
          : kind === 'key' ? { kind, mode: 'held', code: '', label: '' }
          : ['every', 'after'].includes(kind) ? { kind, seconds: 2 } : { kind } }));
      if (['every', 'after'].includes(rule.when.kind)) {
        field('Interval seconds', 'number', rule.when.seconds,
          seconds => edit({ when: { ...current().when, seconds } }), panel);
      }
      if (['overlapBegins', 'overlapEnds', 'collidesWith', 'separatesFrom'].includes(rule.when.kind)) {
        overlapFilter(panel, rule.when, patch => edit({ when: { ...current().when, ...patch } }));
      }
      if (rule.when.kind === 'collidesWith') {
        const label = doc.createElement('label'), input = doc.createElement('input');
        input.type = 'number'; input.min = '0'; input.step = 'any';
        input.value = rule.when.minImpactSpeed ?? '';
        input.setAttribute('aria-label','Minimum impact speed');
        label.append('Minimum impact speed (blank means any)',input); panel.append(label);
        input.onchange = () => {
          const {minImpactSpeed: removed,...when} = current().when;
          if (input.value !== '') when.minImpactSpeed = input.valueAsNumber;
          edit({when});
        };
      }
      if (rule.when.kind === 'touch') {
        const target = rule.when.target;
        const index = others.findIndex(other => other.id === target);
        const selected = target === 'anything' ? 'anything' : index < 0 ? 'missing' : String(index);
        const choices = [['anything', 'anything'], ...others.map((other, i) => [String(i), other.name || '(unnamed)'])];
        if (selected === 'missing') choices.push(['missing', '(missing target)']);
        select(panel, 'Target', choices, selected, value => {
          if (value === 'missing') return false;
          const other = others[Number(value)];
          // Give a referenced node a stable ID only when needed, then save both in one edit.
          if (other) other.id ??= crypto.randomUUID();
          return edit({ when: { kind: 'touch', target: other?.id ?? 'anything' } });
        });
      }
      if (rule.when.kind === 'key') {
        const binder = doc.createElement('button');
        binder.type = 'button';
        binder.textContent = rule.when.label ? 'Recapture key: ' + rule.when.label : 'Press a key';
        const updateKey = patch => edit({ when: { ...current().when, ...patch } });
        bindKey(binder, (code, label) => updateKey({ code, label }));
        panel.append(binder);
        select(panel, 'Key mode', [['held', 'Held'], ['tapped', 'Tapped']],
          rule.when.mode, mode => updateKey({ mode }));
        if (rule.when.code) button(panel, 'Clear key', () => updateKey({ code: '', label: '' }));
      }
      // The outer mode combines group results and lone entries in list order.
      select(panel, 'Condition mode', [['ALL', 'ALL conditions'], ['ANY', 'ANY condition']],
        rule.conditionMode ?? 'ALL', conditionMode => edit({ conditionMode }));
      /**
       * Render recursive paths, not array slots captured from only one level.
       * Content edits clone through addRule; position edits use shared moves.
       * Removing a last member prunes empty ancestors in the same transaction.
       * @param {HTMLElement} host Container. @param {object[]} entries Ordered data.
       * @param {number[]} path Ancestor group indices, outer list by default.
       */
      function conditionRows(host, entries, path = []) {
        const save = change => {
          const conditions = JSON.parse(JSON.stringify(current().conditions ?? []));
          let list = conditions;
          for (const index of path) list = list[index].conditions;
          change(conditions, list);
          return edit({ conditions: pruneEmptyGroups(conditions) });
        };
        const move = (from, parent, to) => api.moveCondition(node, rule.id, from, parent, to);
        for (const [index, condition] of entries.entries()) {
          const here = [...path, index];
          dropTarget(host, 'Drop entry before ' + here.map(part => part + 1).join('.'), 'condition', payload =>
            payload.ruleId === rule.id && move(payload.path, path, index));
          const row = doc.createElement('div');
          row.className = 'rule-condition';
          row.style.marginLeft = '12px';
          row.style.borderLeft = '2px solid currentColor';
          dragHandle(row, 'Drag entry ' + here.map(part => part + 1).join('.'), { type: 'condition', ruleId: rule.id, path: here });
          if (condition.kind === 'group') {
            const heading = doc.createElement('strong');
            heading.textContent = 'Condition group ' + here.map(part => part + 1).join('.') + ' (depth ' + here.length + ')';
            row.append(heading);
            select(row, 'Group mode', [['ALL', 'ALL in group'], ['ANY', 'ANY in group']],
              condition.mode ?? 'ALL', mode => save((all, list) => { list[index].mode = mode; }));
            conditionRows(row, condition.conditions, here);
            button(row, 'Add variable condition to group', () => save((all, list) => {
              list[index].conditions.push(defaultCondition(firstVariable('setVariable')));
            }));
            for (const kind of ['isTouching', 'isNotTouching']) button(row,
              kind === 'isTouching' ? 'Add is touching to group' : 'Add is not touching to group',
              () => save((all, list) => { list[index].conditions.push({ kind, filter: 'any' }); }));
            if (here.length < 8) button(row, 'Add nested group', () => save((all, list) => {
              list[index].conditions.push({ kind: 'group', mode: 'ALL', conditions: [{ kind: 'isTouching', filter: 'any' }] });
            }));
            button(row, 'Remove group', () => save((all, list) => { list.splice(index, 1); }));
          } else {
            const update = patch => save((all, list) => { list[index] = { ...list[index], ...patch }; });
            if (['isTouching', 'isNotTouching'].includes(condition.kind)) {
              select(row, 'Touch test', [['isTouching', 'is touching'], ['isNotTouching', 'is not touching']],
                condition.kind, kind => update({ kind }));
              overlapFilter(row, condition, update);
            } else {
              select(row, 'If variable', variableChoices(condition.variable), condition.variable,
                variable => update(defaultCondition(variable)));
              const text = typeOf(condition.variable) === 'string';
              select(row, 'Comparison', text ? [['isExactly', 'is exactly'], ['isNotExactly', 'is not exactly']] : [['exactly', 'is exactly'], ['atLeast', 'is at least'], ['atMost', 'is at most']],
                condition.kind, kind => update({ kind }));
              field(text ? 'Compare text' : 'Compare number', text ? 'text' : 'number', condition.value, value => update({ value }), row);
            }
            button(row, 'Remove condition', () => save((all, list) => { list.splice(index, 1); }));
          }
          if (!node.group) {
            if (path.length) button(row, 'Move out of group', () => move(here, path.slice(0, -1), path.at(-1) + 1));
            entries.forEach((entry, destination) => {
              if (entry.kind === 'group' && destination !== index) button(row, 'Move into group ' + (destination + 1),
                () => move(here, [...path, destination], entry.conditions.length));
            });
          }
          host.append(row);
        }
        dropTarget(host, 'Drop entry at end of ' + (path.length ? path.map(part => part + 1).join('.') : 'conditions'), 'condition', payload =>
          payload.ruleId === rule.id && move(payload.path, path, entries.length));
      }
      conditionRows(panel, rule.conditions ?? []);
      button(panel, 'Add variable condition', () => edit({ conditions: [...(current().conditions ?? []),
        defaultCondition(firstVariable('setVariable'))] }));
      for (const kind of ['isTouching', 'isNotTouching']) button(panel,
        kind === 'isTouching' ? 'Add is touching condition' : 'Add is not touching condition',
        () => edit({ conditions: [...(current().conditions ?? []), { kind, filter: 'any' }] }));
      button(panel, 'Add condition group', () => edit({ conditions: [...(current().conditions ?? []),
        { kind: 'group', mode: 'ALL', conditions: [{ kind: 'isTouching', filter: 'any' }] }] }));
      // Legacy single actions stay single until a maker adds another action.
      const leaves = actionEntries(rule.then);
      leaves.forEach((action, index) => {
        dropTarget(panel, 'Drop action before ' + (index + 1), 'action', payload =>
          payload.ruleId === rule.id && api.moveAction(node, rule.id, payload.index, index));
        const actionHost = doc.createElement('div');
        actionHost.className = 'rule-action';
        dragHandle(actionHost, 'Drag action ' + (index + 1), { type: 'action', ruleId: rule.id, index });
        const actionCurrent = () => ({ ...current(), then: actionEntries(current().then)[index] });
        const actionEdit = patch => {
          if (rule.then.kind !== 'sequence') return edit(patch);
          const actions = actionEntries(current().then).slice();
          actions[index] = patch.then;
          return edit({ then: { kind: 'sequence', actions } });
        };
        actionEditor(actionHost, { ...rule, then: action }, actionCurrent, actionEdit);
        if (leaves.length > 1) button(actionHost, 'Remove action ' + (index + 1), () => {
          const actions = actionEntries(current().then).filter((entry, at) => at !== index);
          return edit({ then: { kind: 'sequence', actions } });
        });
        panel.append(actionHost);
      });
      dropTarget(panel, 'Drop action at end', 'action', payload =>
        payload.ruleId === rule.id && api.moveAction(node, rule.id, payload.index, leaves.length));
      button(panel, 'Add action', () => edit({ then: { kind: 'sequence', actions: [
        ...actionEntries(current().then), { kind: 'changeColor', color: node.shape?.color ?? '#000000' }] } }));
      button(panel, 'Remove rule', () => api.removeRule(node, rule.id));
      section.append(panel);
    }
    dropTarget(section, 'Drop rule at end', 'rule', payload => api.moveRule(node, payload.index, node.rules.length));
    button(section, 'Add rule', () => api.addRule(node, {
      when: { kind: 'touch', target: 'anything' },
      then: { kind: 'changeColor', color: node.shape?.color ?? '#000000' },
    }));
    inspector.append(section);
  }

  palette.addEventListener('pointerdown', e => {
    if (playing) return;
    const button = e.target.closest('[data-shape]');
    if (!button || drag || e.button !== 0) return;
    button.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, kind: button.dataset.shape };
  });
  // Wheel zoom is anchored to the pointer. Shift-wheel translates the view.
  canvas.addEventListener('wheel', e => {
    if (playing) return;
    e.preventDefault();
    if (drag) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.height : 1;
    if (e.shiftKey) {
      view.x -= (e.deltaX || e.deltaY) * unit;
      if (e.deltaX) view.y -= e.deltaY * unit;
    } else Object.assign(view, zoomAt(view, screen(e), Math.exp(-e.deltaY * unit * .002)));
  }, { passive: false });
  canvas.addEventListener('pointerdown', e => {
    if (playing) return;
    if (drag) return;
    if (e.button === 1) {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, pan: screen(e) };
      return;
    }
    if (e.button !== 0) return;
    canvas.focus({ preventScroll: true });
    const p = point(e);
    const row = hitTest(view, screen(e), entries());
    if (!row) {
      state.selectNode(null);
      if (tool === 'select') {
        canvas.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, marquee: { start: p, end: p }, screenStart: screen(e) };
      }
      refresh();
      return;
    }
    if (tool === 'select') {
      if (e.shiftKey) state.toggleNode(row.node);
      else state.selectNode(row.node);
      refresh();
      return;
    }
    // Alt is sampled at pointerdown; this gesture never changes position.
    if (tool === 'move' && e.altKey) {
      e.preventDefault();
      state.selectNode(row.node);
      canvas.setPointerCapture(e.pointerId);
      assetHooks.beginGesture?.();
      drag = { id: e.pointerId, child: row.node, screenStart: screen(e), target: null };
      refresh();
      return;
    }
    if (!state.selectionNodes.includes(row.node)) state.selectNode(row.node);
    refresh();
    const chosen = new Set(state.selectionNodes);
    const roots = new Set(state.selectedRoots().map(entry => entry.node));
    const rows = entries();
    const pivot = chosen.size === 1 ? { x: row.matrix.e, y: row.matrix.f }
      : groupCenter(rows.filter(entry => chosen.has(entry.node)));
    const poses = rows.filter(entry => roots.has(entry.node)).map(entry => ({ ...entry,
      rotation: entry.node.transform.rotation.z, scale: { ...entry.node.transform.scale } }));
    const radius = Math.hypot(p.x - pivot.x, p.y - pivot.y);
    if (tool !== 'move' && radius < 1e-6) return;
    canvas.setPointerCapture(e.pointerId);
    assetHooks.beginGesture?.();
    drag = { id: e.pointerId, poses, pivot, start: p, radius };
  });
  /** True only inside the viewport, even while it holds pointer capture. */
  const inside = p => p.x >= 0 && p.y >= 0 && p.x < canvas.width && p.y < canvas.height;
  /** Apply a Move sample from the original pose, never from accumulated deltas. */
  function moveSample(e) {
    const p = point(e);
    const { start, pivot, poses } = drag;
    const delta = { x: p.x - start.x, y: p.y - start.y };
    // Freeze target matrices before this sample. Both code and pointer use the
    // same placement resolver, inside the already-open workspace transaction.
    transformGroup(state, poses, pivot, { dx: delta.x, dy: delta.y,
      placement: { suppressed: !!e.ctrlKey, entries: entries(), excludedRoots: poses.map(pose => pose.node) } });
  }
  doc.addEventListener('pointermove', e => {
    if (playing || drag?.id !== e.pointerId) return;
    if (drag.pan) {
      const next = screen(e);
      view.x += next.x - drag.pan.x;
      view.y += next.y - drag.pan.y;
      drag.pan = next;
      return;
    }
    if (drag.marquee) { drag.marquee.end = point(e); return; }
    if (drag.child) {
      const p = screen(e);
      drag.target = inside(p) ? hitTest(view, p, entries())?.node ?? null : null;
      drag.cursor = inside(p) ? p : null;
      return;
    }
    if (!drag.poses) return;
    if (tool === 'move') {
      drag.moved = true;
      moveSample(e);
      refresh();
      return;
    }
    const { poses, pivot, start, radius } = drag;
    const p = point(e);
    const change = tool === 'rotate' ? { angle: Math.atan2(p.y - pivot.y, p.x - pivot.x)
        - Math.atan2(start.y - pivot.y, start.x - pivot.x) }
        : { factor: Math.max(.01, Math.hypot(p.x - pivot.x, p.y - pivot.y) / radius) };
    // Exact inspector angles never pass this gestural flag.
    transformGroup(state, poses, pivot, { ...change, rotationGesture: tool === 'rotate' });
    refresh();
  });
  doc.addEventListener('pointerup', e => {
    if (playing) return;
    if (drag?.id !== e.pointerId) return;
    const { kind, marquee, screenStart, child } = drag;
    if (child) {
      const p = screen(e);
      let result;
      if (inside(p) && Math.hypot(p.x - screenStart.x, p.y - screenStart.y) >= 3) {
        const target = hitTest(view, p, entries())?.node ?? null;
        result = state.reparentSelection(child, target);
        refresh();
      }
      drag = null;
      assetHooks.endGesture?.();
      if (result && !result.changed) {
        console.info(result.reason);
        assetHooks.error?.(result.reason);
      }
      return;
    }
    if (tool === 'move' && drag.poses && drag.moved) {
      moveSample(e);
      refresh();
    }
    if (marquee) {
      const end = screen(e);
      if (Math.hypot(end.x - screenStart.x, end.y - screenStart.y) >= 3) {
        state.selectNodes(marqueeNodes(entries(), marquee.start, point(e)));
      }
      refresh();
    }
    drag = null;
    assetHooks.endGesture?.();
    if (!kind) return;
    const p = screen(e);
    if (p.x < 0 || p.y < 0 || p.x >= canvas.width || p.y >= canvas.height) return;
    state.selectNode(state.addNode(kind, screenToWorld(view, p), state.root, { suppressed: !!e.ctrlKey }));
    refresh();
    canvas.focus({ preventScroll: true });
  });
  for (const type of ['pointercancel', 'lostpointercapture']) doc.addEventListener(type, e => {
    if (playing) return;
    if (drag?.id === e.pointerId) {
      drag = null;
      assetHooks.endGesture?.();
    }
  });
  // Keyboard activation is an alternative to dragging from the palette.
  palette.addEventListener('click', e => {
    if (playing) return;
    const kind = e.target.closest('[data-shape]')?.dataset.shape;
    if (!kind || e.detail !== 0) return;
    state.selectNode(state.addNode(kind, screenToWorld(view, { x: canvas.width / 2, y: canvas.height / 2 })));
    refresh();
    canvas.focus({ preventScroll: true });
  });
  /** Route toolbar and shortcuts through the same state operations. */
  function command(key) {
    if (playing || drag || painter.active) return false;
    const offset = parent => {
      const rows = entries();
      const matrix = rows.find(row => row.node === parent)?.matrix ?? rows[0]?.parent;
      return matrix ? parentDelta(matrix, 20, 20) ?? { x: 0, y: 0 } : { x: 20, y: 20 };
    };
    if (key === 'a') state.selectAll();
    else if (key === 'c') state.copySelection();
    else {
      assetHooks.beginGesture?.();
      try {
        if (key === 'x') state.cutSelection();
        if (key === 'v') state.pasteSelection(offset);
        if (key === 'd') state.duplicateSelection(offset);
        if (key === 'Delete') state.deleteSelection();
      } finally { assetHooks.endGesture?.(); }
    }
    refresh();
    return true;
  }
  for (const [key, label] of [['a', 'Select all'], ['x', 'Cut'], ['c', 'Copy'], ['v', 'Paste'], ['d', 'Duplicate']]) {
    let button = toolbar.querySelector('#selection-' + key);
    if (!button) {
      button = doc.createElement('button');
      button.id = 'selection-' + key;
      button.type = 'button';
      button.textContent = label;
      toolbar.append(button);
    }
    button.title = label + ' (Ctrl+' + key.toUpperCase() + ')';
    button.onclick = () => command(key);
  }
  doc.addEventListener('keydown', e => {
    if (playing || drag || painter.active || e.defaultPrevented || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (!e.shiftKey && ['a', 'x', 'c', 'v', 'd'].includes(key) && command(key)) e.preventDefault();
      return;
    }
    if (e.key === 'Delete' && state.selection) {
      if (command('Delete')) e.preventDefault();
      return;
    }
    const node = state.selection;
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!node || !delta) return;
    const { x, y } = node.transform.position;
    state.moveNode(node, { x: x + delta[0], y: y + delta[1] });
    e.preventDefault();
    refresh();
  });
  refresh();
  return {
    /** Lock controls and drop any unfinished drag while the live world plays. */
    refresh,
    painter,
    /** Detached observations of the mounted gesture, for tests and tooling. */
    get snapEvidence() { return { active: !!drag?.poses && tool === 'move', guides: drag?.poses && tool === 'move' ? state.snapGuides : [] }; },
    setPlaying(value) {
      painter.setPlaying(value);
      playing = value;
      drag = null;
      // The canvas stays visible, but its pointer and keyboard handlers ignore play.
      for (const panel of [tree, inspector, palette]) panel.inert = value;
      doc.querySelector('#variables-panel').disabled = value;
      if (!value) refresh();
      else refreshTools();
    },
    /** Paint the selection after the scene so the outline stays visible. */
    drawSelection(ctx) {
      const settings = state.readEditorSettings();
      // Square retains its existing uncluttered view. Diamond lines are an
      // authoring overlay only, never runtime rendering or exported geometry.
      if (settings.gridType === 'isometric') {
        drawIsometricGrid(ctx, canvas, view, settings.gridSize);
      }
      if (drag?.poses && tool === 'move') {
        ctx.save(); ctx.strokeStyle = '#83f6ef'; ctx.lineWidth = 1;
        for (const guide of state.snapGuides) {
          ctx.beginPath();
          if (guide.axis === 'x') {
            const x = worldToScreen(view, { x: guide.value, y: 0 }).x;
            ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height);
          } else {
            const y = worldToScreen(view, { x: 0, y: guide.value }).y;
            ctx.moveTo(0, y); ctx.lineTo(canvas.width, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
      if (drag?.marquee) {
        const a = worldToScreen(view, drag.marquee.start);
        const b = worldToScreen(view, drag.marquee.end);
        ctx.save();
        ctx.fillStyle = 'rgba(255, 224, 166, .12)';
        ctx.strokeStyle = '#ffe0a6';
        ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.restore();
      }
      // The drag marker follows the pointer while the actual child stays put.
      if (drag?.cursor) {
        ctx.save();
        ctx.strokeStyle = '#83f6ef';
        ctx.lineWidth = 2;
        ctx.strokeRect(drag.cursor.x + 8, drag.cursor.y + 8, 14, 14);
        ctx.restore();
      }
      const chosen = new Set(state.selectionNodes);
      const target = drag?.target;
      for (const row of entries().filter(entry => chosen.has(entry.node) || entry.node === target)) {
      const s = row?.node.shape;
      if (!s) continue;
      ctx.save();
      const { a, b, c, d, e, f } = row.matrix;
      const origin = worldToScreen(view, { x: e, y: f });
      ctx.transform(a * view.zoom, b * view.zoom, c * view.zoom, d * view.zoom, origin.x, origin.y);
      ctx.strokeStyle = row.node === target ? '#83f6ef' : '#ffe0a6';
      ctx.lineWidth = row.node === target ? 4 : 2;
      if (s.kind === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, s.r + 3, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const box = row.bounds ?? s;
        ctx.strokeRect(-box.w / 2 - 3, -box.h / 2 - 3, box.w + 6, box.h + 6);
      }
      ctx.restore();
      if (row.node.behaviors?.physics) drawMassCenter(ctx,row.node,row.matrix,view);
      }
    },
  };
}

/**
 * Draw both families of diamond lines in screen space. The visible lattice
 * range comes from inverse camera corners, so pan and zoom never move anchors.
 * Very dense views sample lines to bound drawing work, not snapping precision.
 * @param {object} ctx Canvas context. @param {object} canvas Pixel dimensions.
 * @param {object} view Editor camera. @param {number} size World cell size.
 */
export function drawIsometricGrid(ctx, canvas, view, size) {
  const corners = [[0,0], [canvas.width,0], [0,canvas.height], [canvas.width,canvas.height]]
    .map(([x,y]) => worldToLattice(screenToWorld(view, { x,y }), size));
  const lowU = Math.floor(Math.min(...corners.map(p => p.u))), highU = Math.ceil(Math.max(...corners.map(p => p.u)));
  const lowV = Math.floor(Math.min(...corners.map(p => p.v))), highV = Math.ceil(Math.max(...corners.map(p => p.v)));
  const stride = Math.max(1, Math.ceil(Math.max(highU-lowU, highV-lowV) / 500));
  const line = (a,b) => {
    a = worldToScreen(view, latticeToWorld(a,size)); b = worldToScreen(view, latticeToWorld(b,size));
    ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y);
  };
  ctx.save(); ctx.strokeStyle = 'rgba(131,246,239,.16)'; ctx.lineWidth = 1; ctx.beginPath();
  for (let u = Math.ceil(lowU/stride)*stride; u <= highU; u += stride) line({ u,v:lowV },{ u,v:highV });
  for (let v = Math.ceil(lowV/stride)*stride; v <= highV; v += stride) line({ u:lowU,v },{ u:highU,v });
  ctx.stroke(); ctx.restore();
}


/**
 * The inspector cancellation door is deliberately the existing core operation.
 * Running matches finish and only their loop re-entry is suppressed. Exported
 * for deterministic headless parity tests and tools, without a second policy.
 * @param {object} node Live recipient. @param {string} label Exact label.
 * @returns {boolean} Whether the live recipient accepted the cancellation.
 */
export function cancelInspectorQueue(node, label) {
  return cancelQueuedOnNode(node, label);
}

/**
 * Mount the same read-only queue inspector in either player. Its own rendering
 * clock never advances simulation, so pause freezes times but not inspection or
 * cancellation feedback. No private queue records are read here: every displayed
 * value comes from readQueueState. The only mutation offered is label cancel.
 * @param {Document} doc DOM factory. @param {Element} host Non-inert panel host.
 * @param {object} options Root and selection getters plus optional frame seam.
 * @returns {object} Refresh, detached inspect, and disposal lifecycle methods.
 */
export function mountQueueInspector(doc, host, { getRoot, getSelectedId = () => null,
  requestFrame = callback => requestAnimationFrame(callback),
  cancelFrame = handle => cancelAnimationFrame(handle) }) {
  const panel = doc.createElement('section'); panel.id = 'queue-inspector';
  panel.setAttribute('aria-label', 'Live queue inspector');
  panel.setAttribute('style', 'overflow-wrap:anywhere; min-width:0;');
  const title = doc.createElement('h3'); title.textContent = 'Live queues';
  const nodeLabel = doc.createElement('label'); nodeLabel.textContent = 'Inspect node';
  const picker = doc.createElement('select'); picker.setAttribute('aria-label', 'Inspect node'); nodeLabel.append(picker);
  const cancelLabel = doc.createElement('label'); cancelLabel.textContent = 'Cancel queue label';
  const label = doc.createElement('input'); label.setAttribute('aria-label', 'Cancel queue label'); cancelLabel.append(label);
  const cancel = doc.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel by label';
  const status = doc.createElement('p'); status.setAttribute('role', 'status');
  const content = doc.createElement('div');
  panel.append(title, nodeLabel, cancelLabel, cancel, status, content); host.append(panel);
  let selected = null, external = null, signature = '', snapshot = null, frame, disposed = false;
  const nodes = () => {
    const rows = [];
    function visit(node) { if (!node) return; if (node.id) rows.push(node); for (const child of node.children ?? []) visit(child); }
    visit(getRoot()); return rows;
  };
  const describe = action => action ? JSON.stringify({ ...action, label: action.label ?? '', loop: action.loop ?? false }) : 'Idle';
  function refresh() {
    if (disposed) return;
    const rows = nodes(), nextExternal = getSelectedId();
    if (nextExternal !== external) { external = nextExternal; selected = external; }
    if (!rows.some(node => node.id === selected)) selected = rows[0]?.id ?? null;
    const nextSignature = JSON.stringify(rows.map(node => [node.id, node.name]));
    if (signature !== nextSignature) {
      signature = nextSignature; picker.replaceChildren();
      for (const node of rows) { const option = doc.createElement('option'); option.value = node.id;
        option.textContent = node.name || node.id; picker.append(option); }
    }
    picker.value = selected ?? '';
    const node = rows.find(entry => entry.id === selected);
    snapshot = node ? readQueueState(node) : null;
    // Detached DOM evidence also works when automation uses an isolated realm.
    panel.dataset.snapshot = JSON.stringify(snapshot);
    cancel.disabled = !node;
    content.replaceChildren();
    if (!snapshot) { content.textContent = 'Select a node to inspect its live queues.'; return; }
    const limit = doc.createElement('p'); limit.textContent = 'Waiting cap per channel: ' + (snapshot.limit ?? 'unlimited'); content.append(limit);
    for (const [channel, queue] of Object.entries(snapshot.channels)) {
      const section = doc.createElement('section'); section.dataset.channel = channel;
      const heading = doc.createElement('h4'); heading.textContent = channel; section.append(heading);
      const running = doc.createElement('p');
      running.textContent = queue.running ? 'Running ' + describe(queue.running.action) +
        ' | elapsed ' + queue.running.elapsed.toFixed(3) + ' s | remaining ' + queue.running.remaining.toFixed(3) + ' s' : 'Idle';
      const progress = doc.createElement('progress'); progress.max = 1; progress.value = queue.running?.progress ?? 0;
      progress.setAttribute('aria-label', channel + ' progress');
      const list = doc.createElement('ol');
      for (const action of queue.queued) { const item = doc.createElement('li'); item.textContent = describe(action); list.append(item); }
      section.append(running, progress, list);
      if (snapshot.rejections[channel]) { const rejection = doc.createElement('p'); rejection.textContent = 'Last rejected: ' + snapshot.rejections[channel].reason; section.append(rejection); }
      content.append(section);
    }
  }
  picker.addEventListener('change', () => { selected = picker.value; refresh(); });
  cancel.addEventListener('click', () => {
    const node = nodes().find(entry => entry.id === selected);
    status.textContent = cancelInspectorQueue(node, label.value)
      ? 'Matching waiting entries removed; matching active loop will finish without re-entry.' : 'Choose a node and a nonblank exact label.';
    refresh();
  });
  function tick() { if (disposed) return; refresh(); frame = requestFrame(tick); }
  tick();
  return { refresh, inspect: () => snapshot ? JSON.parse(JSON.stringify(snapshot)) : null,
    dispose() { disposed = true; cancelFrame(frame); panel.remove(); } };
}

/**
 * Shared diagnostic text for the mass authoring and angular physics panels.
 * Reading coordinates neither enables physics nor writes phantom project data.
 * @param {object} node Body. @returns {string} Local coordinates and mass basis.
 */
export function massCenterReadout(node) {
  const c=centerOfMass(node);
  return 'Computed COM local X '+c.x+', Y '+c.y+'; distribution mass '+c.mass+'.';
}

/**
 * Selected-body crosshair in the house diagnostic color, with fixed pixel size.
 * The full affine matrix composes the local COM through moving parents. Like
 * the hinge wedge and servo target, this is display-only, not a draggable input.
 * @param {object} ctx Canvas context. @param {object} node Selected body.
 * @param {object} matrix Composed {a,b,c,d,e,f}. @param {object} view Camera.
 */
export function drawMassCenter(ctx,node,matrix,view) {
  const c=centerOfMass(node),m=matrix;
  const p=worldToScreen(view,{x:m.e+m.a*c.x+m.c*c.y,y:m.f+m.b*c.x+m.d*c.y});
  ctx.save(); ctx.strokeStyle='#83f6ef'; ctx.lineWidth=2; ctx.beginPath();
  ctx.moveTo(p.x-7,p.y); ctx.lineTo(p.x+7,p.y);
  ctx.moveTo(p.x,p.y-7); ctx.lineTo(p.x,p.y+7); ctx.stroke(); ctx.restore();
