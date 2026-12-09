import { TARGETED_ACTIONS } from '../../src/systems/action-targets.js';
import { interpolateText } from '../../src/variables.js';
import { listSounds } from '../../src/sounds.js';
import { TOUCH_SPAWN_COOLDOWN } from '../../src/systems/rules.js';
import { groupCenter, hitTest, marqueeNodes, parentDelta, transformGroup, screenToWorld, worldToScreen, zoomAt } from './workspace-tools.js';
import { assignAsset, importAsset, listAssets, removeAsset, renameAsset } from '../../src/assets.js';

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
 * Encode the draft and add it through the shared asset API, never replacing an id.
 * @param {object} root Project root.
 * @param {HTMLCanvasElement} canvas Draft canvas or a test double.
 * @param {string} name Creator's chosen asset name.
 * @returns {object} Newly imported asset.
 */
export function savePainterDraft(root, canvas, name) {
  return importAsset(root, name, canvas.toDataURL('image/png'));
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
  const tools = { select: 'Click or Shift-click shapes, or drag empty space to select by rectangle.', move: 'Drag a shape to move it. Alt-drag to change its parent.',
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
      row.append(remove);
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

  /** Open a browser-only bitmap draft. Only explicit saves enter the project. */
  if (assetImport) {
    const add = (parent, tag, text) => {
      const element = doc.createElement(tag);
      if (text) element.textContent = text;
      parent.append(element);
      return element;
    };
    const button = (parent, text, action) => {
      const control = add(parent, 'button', text);
      control.type = 'button';
      control.onclick = action;
      return control;
    };
    // Remounting a workspace replaces controls bound to the old scene.
    doc.querySelector('#asset-drawing')?.remove();
    doc.querySelector('#asset-drawing-open')?.remove();
    const dialog = add(assetImport.ownerDocument.body, 'dialog');
    dialog.id = 'asset-drawing';
    dialog.setAttribute('aria-label', 'Draw image');
    dialog.style.cssText = 'background:#282018;color:#fff4e4;max-width:92vw;max-height:90vh;overflow:auto';
    const open = button(assetImport.parentElement, 'Draw image', () => {
      if (playing || dialog.open) return;
      ++draftRequest;
      if (fromAsset) {
        fromAsset = false;
        size.disabled = false;
        name.value = '';
        status.textContent = '';
        resize();
      }
      dialog.showModal();
    });
    open.id = 'asset-drawing-open';
    assetImport.after(open);
    add(dialog, 'h2', 'Draw image');
    const field = (text, tag, type) => {
      const label = add(add(dialog, 'div'), 'label', text + ' ');
      const control = add(label, tag);
      if (type) control.type = type;
      return control;
    };
    const size = field('Canvas size', 'select');
    for (const value of ['64', '128', '256', '512']) add(size, 'option', value);
    const tools = add(dialog, 'div');
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', 'Drawing tools');
    let tool = 'Brush';
    const choices = new Map();
    for (const label of ['Brush', 'Eraser', 'Rectangle', 'Ellipse', 'Line']) {
      choices.set(label, button(tools, label, () => {
        tool = label;
        refreshDrawingTools();
      }));
    }
    function refreshDrawingTools() {
      for (const [label, control] of choices) {
        control.setAttribute('aria-pressed', String(label === tool));
        control.style.background = label === tool ? '#ffd080' : '';
        control.style.color = label === tool ? '#282018' : '';
      }
    }
    refreshDrawingTools();
    size.value = '128';
    const color = field('Color', 'input', 'color');
    color.value = '#ffd080';
    const width = field('Brush size', 'input', 'range');
    width.min = '1'; width.max = '64'; width.value = '8';
    const canvas = add(dialog, 'canvas');
    canvas.style.cssText = 'display:block;width:min(70vw,320px);max-width:100%;height:auto;touch-action:none;background:#999;border:1px solid #fff;image-rendering:pixelated';
    canvas.setAttribute('aria-label', 'Image drawing canvas');
    const ctx = canvas.getContext('2d');
    const history = drawingHistory(ctx);
    let stroke = null;
    const undo = button(dialog, 'Undo drawing', () => {
      if (!stroke && history.length) history.undo();
      undo.disabled = !history.length;
    });
    /** Capture one bitmap per edit, not per pointer event. */
    function remember() {
      history.remember();
      undo.disabled = false;
    }
    function resize() {
      stroke = null;
      canvas.width = canvas.height = Number(size.value);
      history.clear();
      undo.disabled = true;
    }
    size.onchange = resize;
    resize();
    button(dialog, 'Fill background', () => {
      if (stroke) return;
      remember();
      ctx.save();
      // Paint behind existing marks, including partially transparent edges.
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = color.value;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    });
    button(dialog, 'Clear drawing', () => {
      if (stroke) return;
      remember();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    });
    const name = field('Asset name', 'input', 'text');
    const status = add(dialog, 'p');
    status.setAttribute('role', 'status');
    let draftRequest = 0;
    let fromAsset = false;
    reopenDrawing = async asset => {
      if (playing || dialog.open) return;
      const request = ++draftRequest;
      const active = () => request === draftRequest && !playing && !dialog.open && assetHooks.active?.() !== false;
      try {
        const draft = await openPainterDraft(ctx, history, asset, async dataURL => {
          const image = doc.createElement('img');
          image.src = dataURL;
          await image.decode();
          return image;
        }, active);
        if (!draft || !active()) return;
        fromAsset = true;
        stroke = null;
        size.value = String(draft.size);
        size.disabled = true;
        undo.disabled = true;
        name.value = draft.name;
        status.textContent = '';
        dialog.showModal();
      } catch (error) {
        if (active()) assetHooks.error?.('Could not open draft: ' + error.message);
      }
    };
    button(dialog, 'Save as asset', () => {
      if (playing || stroke) return;
      try {
        const asset = savePainterDraft(state.root, canvas, name.value);
        assetHooks.changed?.();
        refresh();
        status.textContent = 'Saved ' + asset.name + ' as a new asset.';
      } catch (error) {
        status.textContent = error.message;
      }
    });
    button(dialog, 'Close drawing', () => dialog.close());
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('close', cancelDrawing);
    /** Remove an uncommitted preview without creating an undo entry. */
    function cancelDrawing() {
      if (stroke?.before) history.restore(stroke.before);
      stroke = null;
    }
    /** Convert CSS coordinates to backing pixels for every drawing tool. */
    function drawingPoint(event) {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left - canvas.clientLeft) * canvas.width / canvas.clientWidth;
      const y = (event.clientY - rect.top - canvas.clientTop) * canvas.height / canvas.clientHeight;
      return { x, y };
    }
    /** Join freehand samples with a round tip. */
    function mark(event) {
      const { x, y } = drawingPoint(event);
      ctx.save();
      ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
      ctx.fillStyle = ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (stroke.x === undefined) {
        ctx.arc(x, y, stroke.width / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.moveTo(stroke.x, stroke.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      ctx.restore();
      Object.assign(stroke, { x, y });
    }
    canvas.onpointerdown = event => {
      if (stroke || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      stroke = { id: event.pointerId, tool, erase: tool === 'Eraser', color: color.value, width: Number(width.value) };
      if (tool !== 'Brush' && tool !== 'Eraser') {
        stroke.start = drawingPoint(event);
        stroke.before = history.capture();
      } else {
        remember();
        mark(event);
      }
    };
    canvas.onpointermove = event => {
      if (stroke?.id !== event.pointerId) return;
      if (stroke.before) {
        // Restore the base so translucent edges and old preview positions do not accumulate.
        history.restore(stroke.before);
        drawPainterShape(ctx, stroke, drawingPoint(event));
      } else mark(event);
    };
    canvas.onpointerup = event => {
      if (stroke?.id !== event.pointerId) return;
      if (stroke.before) {
        commitPainterShape(ctx, history, stroke, drawingPoint(event));
        undo.disabled = false;
      } else mark(event);
      stroke = null;
    };
    canvas.onpointercancel = canvas.onlostpointercapture = event => {
      if (stroke?.id === event.pointerId) cancelDrawing();
    };
  }

  /**
   * Project-wide number definitions, available even with nothing selected.
   * Form edits call the same guarded state methods used by code. No play values
   * enter these fields. Rebuild only on committed name or start changes.
   */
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

  function refresh() {
    renderAssets();
    renderVariables();
    renderTree();
    inspector.replaceChildren();
    const node = state.selection;
    if (!node) { inspector.textContent = 'Select a shape to edit it.'; return; }
    const targets = state.selectionNodes.map(item => item.id);
    const group = targets.length > 1;
    if (group) {
      const note = doc.createElement('p');
      note.textContent = 'Group inspector: relative moves shift outer selected roots in parent-local coordinates. Typed deltas are exact; Move gestures use project snapping. Shared visual fields edit all selected nodes. Logic is a union: behaviors match by kind and rules by array slot. Logic fields show the first available copy, not necessarily a shared value. Edits change only edited settings on existing copies; missing items are skipped. Attach buttons replace that behavior on all nodes; Add rule appends one independent rule to each. Names stay untouched.';
      inspector.append(note);
    }
    const pos = node.transform.position;
    function field(label, type, value, apply, panel = inspector) {
      const wrapper = doc.createElement('label');
      const input = doc.createElement('input');
      input.type = type;
      if (type === 'number') input.step = 'any';
      input.value = value;
      // Update the model without replacing the focused field on every keystroke.
      input.oninput = () => !playing && apply(type === 'number' ? input.valueAsNumber : input.value);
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
    // Tags edit only the last selection, like name and rules, through shared state.
    const tags = doc.createElement('fieldset');
    const legend = doc.createElement('legend');
    legend.textContent = 'Tags';
    tags.append(legend);
    for (const tag of node.tags ?? []) {
      const remove = doc.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove tag: ' + tag;
      remove.onclick = () => { if (!playing && state.removeTag(node, tag)) refresh(); };
      tags.append(remove);
    }
    let proposedTag = '';
    field('New tag', 'text', '', value => { proposedTag = value; }, tags);
    const addTag = doc.createElement('button');
    addTag.type = 'button';
    addTag.textContent = 'Add tag';
    const tagHelp = doc.createElement('p');
    tagHelp.textContent = 'Case-sensitive labels. Internal spaces allowed. No outer spaces, braces or line breaks.';
    tagHelp.setAttribute('aria-live', 'polite');
    addTag.onclick = () => {
      if (playing) return;
      if (state.addTag(node, proposedTag)) refresh();
      else tagHelp.textContent = 'Tag not added. Use a nonempty, unique label without outer spaces, braces or line breaks.';
    };
    tags.append(addTag, tagHelp);
    inspector.append(tags);
    }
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
      for (const axis of Object.keys(defaults).filter(key => typeof defaults[key] === 'number')) {
        // Read the latest data so editing the second axis keeps the first edit.
        field(label + ' ' + axis, 'number', behavior[axis], value =>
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
  function renderRules(node, field, api = state) {
    const section = doc.createElement('section');
    section.className = 'behaviors';
    const title = doc.createElement('h3');
    title.textContent = 'Rules';
    section.append(title);
    const actions = [['changeColor', 'Change color'], ['destroy', 'Destroy'], ['stop', 'Stop'],
      ['reverse', 'Reverse'], ['push', 'Push'], ['spawn', 'Spawn'], ['moveBy', 'Move by'], ['moveTo', 'Move to'],
      ['rotateBy', 'Rotate by'], ['rotateTo', 'Rotate to'], ['scaleTo', 'Scale to'],
      ['setVariable', 'Set variable'], ['changeVariable', 'Change variable']];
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
      if (filter === 'name') field('Other node name (blank means any)', 'text', value.name ?? '', name => update({ name }), panel);
      if (filter === 'tag') field('Other node tag (blank means any)', 'text', value.tag ?? '', tag => update({ tag }), panel);
    }

    for (const rule of node.rules ?? []) {
      const panel = doc.createElement('fieldset');
      if (node.group) { const legend = doc.createElement('legend'); legend.textContent = 'Rule slot ' + (Number(rule.id.slice(5)) + 1) + ' (first available copy)'; panel.append(legend); }
      const current = () => node.rules.find(entry => entry.id === rule.id);
      const edit = patch => {
        const noNumberTarget = patch.then?.kind === 'changeVariable' && !definitions.some(v => (v.type ?? 'number') === 'number');
        const accepted = !noNumberTarget && api.addRule(node, { ...current(), ...patch });
        if (!accepted) { assetHooks.error?.('Invalid rule: use matching literal types. Change variable and numeric comparisons require numbers.'); refresh(); }
        return accepted;
      };
      select(panel, 'When', [['overlapBegins', 'Overlap begins'], ['overlapEnds', 'Overlap ends'], ['touch', 'Touches'], ['worldStart', 'When the world starts'], ['key', 'Key press'],
        ['every', 'Every N seconds'], ['after', 'Once after N seconds']], rule.when.kind,
        kind => edit({ when: ['overlapBegins', 'overlapEnds'].includes(kind) ? { kind, name: '' }
          : kind === 'touch' ? { kind, target: 'anything' }
          : kind === 'key' ? { kind, mode: 'held', code: '', label: '' }
          : ['every', 'after'].includes(kind) ? { kind, seconds: 2 } : { kind } }));
      if (['every', 'after'].includes(rule.when.kind)) {
        field('Interval seconds', 'number', rule.when.seconds,
          seconds => edit({ when: { ...current().when, seconds } }), panel);
      }
      if (['overlapBegins', 'overlapEnds'].includes(rule.when.kind)) {
        overlapFilter(panel, rule.when, patch => edit({ when: { ...current().when, ...patch } }));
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
      select(panel, 'Then', actions, rule.then.kind, kind => edit({ then: kind === 'spawn' ? api.makeSpawnAction(node)
        : kind === 'playSound' ? { kind, soundId: sounds[0]?.id ?? 'missing' }
        : ['setVariable', 'changeVariable'].includes(kind) ? { kind, variable: firstVariable(kind), value: literal(firstVariable(kind)) }
        : kind === 'moveBy' ? { kind, dx: 0, dy: 0, seconds: 1, easing: 'linear' }
        : kind === 'moveTo' ? { kind, x: 0, y: 0, seconds: 1, easing: 'linear' }
        : kind === 'rotateBy' || kind === 'rotateTo' ? { kind, degrees: 0, seconds: 1, easing: 'linear' }
        : kind === 'scaleTo' ? { kind, x: 1, y: 1, seconds: 1, easing: 'linear' }
        : kind === 'push' ? { kind, vx: 0, vy: 0 }
        : kind === 'changeColor' ? { kind, color: node.shape?.color ?? '#000000' } : { kind } }));
      // Blank editor text removes the selector, preserving legacy owner behavior.
      // Keep a not-yet-filled selector kind in the control, not in project data.
      if (TARGETED_ACTIONS.includes(rule.then.kind)) {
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
      function variableChoices(name, numbersOnly = false) {
        const variables = definitions.filter(v => !numbersOnly || (v.type ?? 'number') === 'number').map(v => [v.name, v.name]);
        return variables.some(([key]) => key === name) ? variables : [...variables, [name, '(missing or incompatible) ' + name]];
      }
      if (['setVariable', 'changeVariable'].includes(rule.then.kind)) {
        select(panel, 'Variable', variableChoices(rule.then.variable, rule.then.kind === 'changeVariable'), rule.then.variable,
          variable => edit({ then: { ...current().then, variable, value: literal(variable) } }));
        const text = typeOf(rule.then.variable) === 'string';
        field(text ? 'Text literal' : 'Number', text ? 'text' : 'number', rule.then.value, value => edit({ then: { ...current().then, value } }), panel);
      }
      // One mode applies to the whole list. Empty lists always allow a firing.
      select(panel, 'Condition mode', [['ALL', 'ALL conditions'], ['ANY', 'ANY condition']],
        rule.conditionMode ?? 'ALL', conditionMode => edit({ conditionMode }));
      for (const [index, condition] of (rule.conditions ?? []).entries()) {
        const row = doc.createElement('fieldset');
        const update = patch => {
          const conditions = current().conditions.map((entry, i) => i === index ? { ...entry, ...patch } : entry);
          return edit({ conditions });
        };
        if (condition.kind === 'isTouching') {
          overlapFilter(row, condition, update);
        } else {
        select(row, 'If variable', variableChoices(condition.variable), condition.variable,
          variable => update(defaultCondition(variable)));
        const text = typeOf(condition.variable) === 'string';
        select(row, 'Comparison', text ? [['isExactly', 'is exactly']] : [['exactly', 'is exactly'], ['atLeast', 'is at least'], ['atMost', 'is at most']],
          condition.kind, kind => update({ kind }));
        field(text ? 'Compare text' : 'Compare number', text ? 'text' : 'number', condition.value, value => update({ value }), row);
        }
        button(row, 'Remove condition', () => edit({ conditions: current().conditions.filter((entry, i) => i !== index) }));
        panel.append(row);
      }
      button(panel, 'Add variable condition', () => edit({ conditions: [...(current().conditions ?? []),
        defaultCondition(firstVariable('setVariable'))] }));
      button(panel, 'Add is touching condition', () => edit({ conditions: [...(current().conditions ?? []),
        { kind: 'isTouching', filter: 'any' }] }));
      if (rule.then.kind === 'changeColor') field('Color', 'color', rule.then.color,
        color => edit({ then: { kind: 'changeColor', color } }), panel);
      if (rule.then.kind === 'push') for (const axis of ['vx', 'vy']) {
        field(axis, 'number', rule.then[axis], value => edit({ then: { ...current().then, [axis]: value } }), panel);
      }
      // Reuse inspector fields so inline edits keep the latest sibling values.
      if (['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo'].includes(rule.then.kind)) {
        const axes = rule.then.kind === 'moveBy' ? [['dx', 'Delta X'], ['dy', 'Delta Y']]
          : rule.then.kind.startsWith('rotate') ? [['degrees', 'Degrees']]
          : rule.then.kind === 'scaleTo' ? [['x', 'Scale X'], ['y', 'Scale Y']]
          : [['x', 'X'], ['y', 'Y']];
        for (const [key, label] of [...axes, ['seconds', 'Seconds']]) {
          field(label, 'number', rule.then[key], value =>
            edit({ then: { ...current().then, [key]: value } }), panel);
        }
        select(panel, 'Easing', [['linear', 'Linear'], ['ease-in', 'Ease in'],
          ['ease-out', 'Ease out'], ['smooth', 'Smooth (ease in out)']], rule.then.easing,
          easing => edit({ then: { ...current().then, easing } }));
      }
      if (rule.then.kind === 'playSound') {
        const choices = sounds.map(sound => [sound.id, sound.name]);
        if (!sounds.some(sound => sound.id === rule.then.soundId)) choices.unshift([rule.then.soundId, '(missing sound)']);
        select(panel, 'Sound', choices, rule.then.soundId, soundId => edit({ then: { ...current().then, soundId } }));
        field('Sound cooldown (ms)', 'number', rule.then.cooldown ?? (rule.when.kind === 'touch' ? TOUCH_SPAWN_COOLDOWN : 0),
          cooldown => edit({ then: { ...current().then, cooldown: Number.isNaN(cooldown) ? undefined : cooldown } }), panel);
      }
      if (rule.then.kind === 'spawn') {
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
      button(panel, 'Remove rule', () => api.removeRule(node, rule.id));
      section.append(panel);
    }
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
    // Quantize each resulting parent-local origin through the same path as creation.
    transformGroup(state, poses, pivot, { dx: delta.x, dy: delta.y, placement: true });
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
    state.selectNode(state.addNode(kind, screenToWorld(view, p)));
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
    if (playing || drag) return false;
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
    if (playing || drag || e.defaultPrevented || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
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
    setPlaying(value) {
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
      }
    },
             }import { TARGETED_ACTIONS } from '../../src/systems/action-targets.js';
import { interpolateText } from '../../src/variables.js';
import { listSounds } from '../../src/sounds.js';
import { TOUCH_SPAWN_COOLDOWN } from '../../src/systems/rules.js';
import { groupCenter, hitTest, marqueeNodes, parentDelta, transformGroup, screenToWorld, worldToScreen, zoomAt } from './workspace-tools.js';
import { assignAsset, importAsset, listAssets, removeAsset, renameAsset } from '../../src/assets.js';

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
 * Encode the draft and add it through the shared asset API, never replacing an id.
 * @param {object} root Project root.
 * @param {HTMLCanvasElement} canvas Draft canvas or a test double.
 * @param {string} name Creator's chosen asset name.
 * @returns {object} Newly imported asset.
 */
export function savePainterDraft(root, canvas, name) {
  return importAsset(root, name, canvas.toDataURL('image/png'));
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
  const tools = { select: 'Click or Shift-click shapes, or drag empty space to select by rectangle.', move: 'Drag a shape to move it. Alt-drag to change its parent.',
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
      row.append(remove);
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

  /** Open a browser-only bitmap draft. Only explicit saves enter the project. */
  if (assetImport) {
    const add = (parent, tag, text) => {
      const element = doc.createElement(tag);
      if (text) element.textContent = text;
      parent.append(element);
      return element;
    };
    const button = (parent, text, action) => {
      const control = add(parent, 'button', text);
      control.type = 'button';
      control.onclick = action;
      return control;
    };
    // Remounting a workspace replaces controls bound to the old scene.
    doc.querySelector('#asset-drawing')?.remove();
    doc.querySelector('#asset-drawing-open')?.remove();
    const dialog = add(assetImport.ownerDocument.body, 'dialog');
    dialog.id = 'asset-drawing';
    dialog.setAttribute('aria-label', 'Draw image');
    dialog.style.cssText = 'background:#282018;color:#fff4e4;max-width:92vw;max-height:90vh;overflow:auto';
    const open = button(assetImport.parentElement, 'Draw image', () => {
      if (playing || dialog.open) return;
      ++draftRequest;
      if (fromAsset) {
        fromAsset = false;
        size.disabled = false;
        name.value = '';
        status.textContent = '';
        resize();
      }
      dialog.showModal();
    });
    open.id = 'asset-drawing-open';
    assetImport.after(open);
    add(dialog, 'h2', 'Draw image');
    const field = (text, tag, type) => {
      const label = add(add(dialog, 'div'), 'label', text + ' ');
      const control = add(label, tag);
      if (type) control.type = type;
      return control;
    };
    const size = field('Canvas size', 'select');
    for (const value of ['64', '128', '256', '512']) add(size, 'option', value);
    const tools = add(dialog, 'div');
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', 'Drawing tools');
    let tool = 'Brush';
    const choices = new Map();
    for (const label of ['Brush', 'Eraser', 'Rectangle', 'Ellipse', 'Line']) {
      choices.set(label, button(tools, label, () => {
        tool = label;
        refreshDrawingTools();
      }));
    }
    function refreshDrawingTools() {
      for (const [label, control] of choices) {
        control.setAttribute('aria-pressed', String(label === tool));
        control.style.background = label === tool ? '#ffd080' : '';
        control.style.color = label === tool ? '#282018' : '';
      }
    }
    refreshDrawingTools();
    size.value = '128';
    const color = field('Color', 'input', 'color');
    color.value = '#ffd080';
    const width = field('Brush size', 'input', 'range');
    width.min = '1'; width.max = '64'; width.value = '8';
    const canvas = add(dialog, 'canvas');
    canvas.style.cssText = 'display:block;width:min(70vw,320px);max-width:100%;height:auto;touch-action:none;background:#999;border:1px solid #fff;image-rendering:pixelated';
    canvas.setAttribute('aria-label', 'Image drawing canvas');
    const ctx = canvas.getContext('2d');
    const history = drawingHistory(ctx);
    let stroke = null;
    const undo = button(dialog, 'Undo drawing', () => {
      if (!stroke && history.length) history.undo();
      undo.disabled = !history.length;
    });
    /** Capture one bitmap per edit, not per pointer event. */
    function remember() {
      history.remember();
      undo.disabled = false;
    }
    function resize() {
      stroke = null;
      canvas.width = canvas.height = Number(size.value);
      history.clear();
      undo.disabled = true;
    }
    size.onchange = resize;
    resize();
    button(dialog, 'Fill background', () => {
      if (stroke) return;
      remember();
      ctx.save();
      // Paint behind existing marks, including partially transparent edges.
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = color.value;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    });
    button(dialog, 'Clear drawing', () => {
      if (stroke) return;
      remember();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    });
    const name = field('Asset name', 'input', 'text');
    const status = add(dialog, 'p');
    status.setAttribute('role', 'status');
    let draftRequest = 0;
    let fromAsset = false;
    reopenDrawing = async asset => {
      if (playing || dialog.open) return;
      const request = ++draftRequest;
      const active = () => request === draftRequest && !playing && !dialog.open && assetHooks.active?.() !== false;
      try {
        const draft = await openPainterDraft(ctx, history, asset, async dataURL => {
          const image = doc.createElement('img');
          image.src = dataURL;
          await image.decode();
          return image;
        }, active);
        if (!draft || !active()) return;
        fromAsset = true;
        stroke = null;
        size.value = String(draft.size);
        size.disabled = true;
        undo.disabled = true;
        name.value = draft.name;
        status.textContent = '';
        dialog.showModal();
      } catch (error) {
        if (active()) assetHooks.error?.('Could not open draft: ' + error.message);
      }
    };
    button(dialog, 'Save as asset', () => {
      if (playing || stroke) return;
      try {
        const asset = savePainterDraft(state.root, canvas, name.value);
        assetHooks.changed?.();
        refresh();
        status.textContent = 'Saved ' + asset.name + ' as a new asset.';
      } catch (error) {
        status.textContent = error.message;
      }
    });
    button(dialog, 'Close drawing', () => dialog.close());
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('close', cancelDrawing);
    /** Remove an uncommitted preview without creating an undo entry. */
    function cancelDrawing() {
      if (stroke?.before) history.restore(stroke.before);
      stroke = null;
    }
    /** Convert CSS coordinates to backing pixels for every drawing tool. */
    function drawingPoint(event) {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left - canvas.clientLeft) * canvas.width / canvas.clientWidth;
      const y = (event.clientY - rect.top - canvas.clientTop) * canvas.height / canvas.clientHeight;
      return { x, y };
    }
    /** Join freehand samples with a round tip. */
    function mark(event) {
      const { x, y } = drawingPoint(event);
      ctx.save();
      ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
      ctx.fillStyle = ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (stroke.x === undefined) {
        ctx.arc(x, y, stroke.width / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.moveTo(stroke.x, stroke.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      ctx.restore();
      Object.assign(stroke, { x, y });
    }
    canvas.onpointerdown = event => {
      if (stroke || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      stroke = { id: event.pointerId, tool, erase: tool === 'Eraser', color: color.value, width: Number(width.value) };
      if (tool !== 'Brush' && tool !== 'Eraser') {
        stroke.start = drawingPoint(event);
        stroke.before = history.capture();
      } else {
        remember();
        mark(event);
      }
    };
    canvas.onpointermove = event => {
      if (stroke?.id !== event.pointerId) return;
      if (stroke.before) {
        // Restore the base so translucent edges and old preview positions do not accumulate.
        history.restore(stroke.before);
        drawPainterShape(ctx, stroke, drawingPoint(event));
      } else mark(event);
    };
    canvas.onpointerup = event => {
      if (stroke?.id !== event.pointerId) return;
      if (stroke.before) {
        commitPainterShape(ctx, history, stroke, drawingPoint(event));
        undo.disabled = false;
      } else mark(event);
      stroke = null;
    };
    canvas.onpointercancel = canvas.onlostpointercapture = event => {
      if (stroke?.id === event.pointerId) cancelDrawing();
    };
  }

  /**
   * Project-wide number definitions, available even with nothing selected.
   * Form edits call the same guarded state methods used by code. No play values
   * enter these fields. Rebuild only on committed name or start changes.
   */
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

  function refresh() {
    renderAssets();
    renderVariables();
    renderTree();
    inspector.replaceChildren();
    const node = state.selection;
    if (!node) { inspector.textContent = 'Select a shape to edit it.'; return; }
    const targets = state.selectionNodes.map(item => item.id);
    const group = targets.length > 1;
    if (group) {
      const note = doc.createElement('p');
      note.textContent = 'Group inspector: relative moves shift outer selected roots in parent-local coordinates. Typed deltas are exact; Move gestures use project snapping. Shared visual fields edit all selected nodes. Logic is a union: behaviors match by kind and rules by array slot. Logic fields show the first available copy, not necessarily a shared value. Edits change only edited settings on existing copies; missing items are skipped. Attach buttons replace that behavior on all nodes; Add rule appends one independent rule to each. Names stay untouched.';
      inspector.append(note);
    }
    const pos = node.transform.position;
    function field(label, type, value, apply, panel = inspector) {
      const wrapper = doc.createElement('label');
      const input = doc.createElement('input');
      input.type = type;
      if (type === 'number') input.step = 'any';
      input.value = value;
      // Update the model without replacing the focused field on every keystroke.
      input.oninput = () => !playing && apply(type === 'number' ? input.valueAsNumber : input.value);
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
    // Tags edit only the last selection, like name and rules, through shared state.
    const tags = doc.createElement('fieldset');
    const legend = doc.createElement('legend');
    legend.textContent = 'Tags';
    tags.append(legend);
    for (const tag of node.tags ?? []) {
      const remove = doc.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove tag: ' + tag;
      remove.onclick = () => { if (!playing && state.removeTag(node, tag)) refresh(); };
      tags.append(remove);
    }
    let proposedTag = '';
    field('New tag', 'text', '', value => { proposedTag = value; }, tags);
    const addTag = doc.createElement('button');
    addTag.type = 'button';
    addTag.textContent = 'Add tag';
    const tagHelp = doc.createElement('p');
    tagHelp.textContent = 'Case-sensitive labels. Internal spaces allowed. No outer spaces, braces or line breaks.';
    tagHelp.setAttribute('aria-live', 'polite');
    addTag.onclick = () => {
      if (playing) return;
      if (state.addTag(node, proposedTag)) refresh();
      else tagHelp.textContent = 'Tag not added. Use a nonempty, unique label without outer spaces, braces or line breaks.';
    };
    tags.append(addTag, tagHelp);
    inspector.append(tags);
    }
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
      for (const axis of Object.keys(defaults).filter(key => typeof defaults[key] === 'number')) {
        // Read the latest data so editing the second axis keeps the first edit.
        field(label + ' ' + axis, 'number', behavior[axis], value =>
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
  function renderRules(node, field, api = state) {
    const section = doc.createElement('section');
    section.className = 'behaviors';
    const title = doc.createElement('h3');
    title.textContent = 'Rules';
    section.append(title);
    const actions = [['changeColor', 'Change color'], ['destroy', 'Destroy'], ['stop', 'Stop'],
      ['reverse', 'Reverse'], ['push', 'Push'], ['spawn', 'Spawn'], ['moveBy', 'Move by'], ['moveTo', 'Move to'],
      ['rotateBy', 'Rotate by'], ['rotateTo', 'Rotate to'], ['scaleTo', 'Scale to'],
      ['setVariable', 'Set variable'], ['changeVariable', 'Change variable']];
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
      if (filter === 'name') field('Other node name (blank means any)', 'text', value.name ?? '', name => update({ name }), panel);
      if (filter === 'tag') field('Other node tag (blank means any)', 'text', value.tag ?? '', tag => update({ tag }), panel);
    }

    for (const rule of node.rules ?? []) {
      const panel = doc.createElement('fieldset');
      if (node.group) { const legend = doc.createElement('legend'); legend.textContent = 'Rule slot ' + (Number(rule.id.slice(5)) + 1) + ' (first available copy)'; panel.append(legend); }
      const current = () => node.rules.find(entry => entry.id === rule.id);
      const edit = patch => {
        const noNumberTarget = patch.then?.kind === 'changeVariable' && !definitions.some(v => (v.type ?? 'number') === 'number');
        const accepted = !noNumberTarget && api.addRule(node, { ...current(), ...patch });
        if (!accepted) { assetHooks.error?.('Invalid rule: use matching literal types. Change variable and numeric comparisons require numbers.'); refresh(); }
        return accepted;
      };
      select(panel, 'When', [['overlapBegins', 'Overlap begins'], ['overlapEnds', 'Overlap ends'], ['touch', 'Touches'], ['worldStart', 'When the world starts'], ['key', 'Key press'],
        ['every', 'Every N seconds'], ['after', 'Once after N seconds']], rule.when.kind,
        kind => edit({ when: ['overlapBegins', 'overlapEnds'].includes(kind) ? { kind, name: '' }
          : kind === 'touch' ? { kind, target: 'anything' }
          : kind === 'key' ? { kind, mode: 'held', code: '', label: '' }
          : ['every', 'after'].includes(kind) ? { kind, seconds: 2 } : { kind } }));
      if (['every', 'after'].includes(rule.when.kind)) {
        field('Interval seconds', 'number', rule.when.seconds,
          seconds => edit({ when: { ...current().when, seconds } }), panel);
      }
      if (['overlapBegins', 'overlapEnds'].includes(rule.when.kind)) {
        overlapFilter(panel, rule.when, patch => edit({ when: { ...current().when, ...patch } }));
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
      select(panel, 'Then', actions, rule.then.kind, kind => edit({ then: kind === 'spawn' ? api.makeSpawnAction(node)
        : kind === 'playSound' ? { kind, soundId: sounds[0]?.id ?? 'missing' }
        : ['setVariable', 'changeVariable'].includes(kind) ? { kind, variable: firstVariable(kind), value: literal(firstVariable(kind)) }
        : kind === 'moveBy' ? { kind, dx: 0, dy: 0, seconds: 1, easing: 'linear' }
        : kind === 'moveTo' ? { kind, x: 0, y: 0, seconds: 1, easing: 'linear' }
        : kind === 'rotateBy' || kind === 'rotateTo' ? { kind, degrees: 0, seconds: 1, easing: 'linear' }
        : kind === 'scaleTo' ? { kind, x: 1, y: 1, seconds: 1, easing: 'linear' }
        : kind === 'push' ? { kind, vx: 0, vy: 0 }
        : kind === 'changeColor' ? { kind, color: node.shape?.color ?? '#000000' } : { kind } }));
      // Blank editor text removes the selector, preserving legacy owner behavior.
      // Keep a not-yet-filled selector kind in the control, not in project data.
      if (TARGETED_ACTIONS.includes(rule.then.kind)) {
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
      function variableChoices(name, numbersOnly = false) {
        const variables = definitions.filter(v => !numbersOnly || (v.type ?? 'number') === 'number').map(v => [v.name, v.name]);
        return variables.some(([key]) => key === name) ? variables : [...variables, [name, '(missing or incompatible) ' + name]];
      }
      if (['setVariable', 'changeVariable'].includes(rule.then.kind)) {
        select(panel, 'Variable', variableChoices(rule.then.variable, rule.then.kind === 'changeVariable'), rule.then.variable,
          variable => edit({ then: { ...current().then, variable, value: literal(variable) } }));
        const text = typeOf(rule.then.variable) === 'string';
        field(text ? 'Text literal' : 'Number', text ? 'text' : 'number', rule.then.value, value => edit({ then: { ...current().then, value } }), panel);
      }
      // One mode applies to the whole list. Empty lists always allow a firing.
      select(panel, 'Condition mode', [['ALL', 'ALL conditions'], ['ANY', 'ANY condition']],
        rule.conditionMode ?? 'ALL', conditionMode => edit({ conditionMode }));
      for (const [index, condition] of (rule.conditions ?? []).entries()) {
        const row = doc.createElement('fieldset');
        const update = patch => {
          const conditions = current().conditions.map((entry, i) => i === index ? { ...entry, ...patch } : entry);
          return edit({ conditions });
        };
        if (condition.kind === 'isTouching') {
          overlapFilter(row, condition, update);
        } else {
        select(row, 'If variable', variableChoices(condition.variable), condition.variable,
          variable => update(defaultCondition(variable)));
        const text = typeOf(condition.variable) === 'string';
        select(row, 'Comparison', text ? [['isExactly', 'is exactly']] : [['exactly', 'is exactly'], ['atLeast', 'is at least'], ['atMost', 'is at most']],
          condition.kind, kind => update({ kind }));
        field(text ? 'Compare text' : 'Compare number', text ? 'text' : 'number', condition.value, value => update({ value }), row);
        }
        button(row, 'Remove condition', () => edit({ conditions: current().conditions.filter((entry, i) => i !== index) }));
        panel.append(row);
      }
      button(panel, 'Add variable condition', () => edit({ conditions: [...(current().conditions ?? []),
        defaultCondition(firstVariable('setVariable'))] }));
      button(panel, 'Add is touching condition', () => edit({ conditions: [...(current().conditions ?? []),
        { kind: 'isTouching', filter: 'any' }] }));
      if (rule.then.kind === 'changeColor') field('Color', 'color', rule.then.color,
        color => edit({ then: { kind: 'changeColor', color } }), panel);
      if (rule.then.kind === 'push') for (const axis of ['vx', 'vy']) {
        field(axis, 'number', rule.then[axis], value => edit({ then: { ...current().then, [axis]: value } }), panel);
      }
      // Reuse inspector fields so inline edits keep the latest sibling values.
      if (['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo'].includes(rule.then.kind)) {
        const axes = rule.then.kind === 'moveBy' ? [['dx', 'Delta X'], ['dy', 'Delta Y']]
          : rule.then.kind.startsWith('rotate') ? [['degrees', 'Degrees']]
          : rule.then.kind === 'scaleTo' ? [['x', 'Scale X'], ['y', 'Scale Y']]
          : [['x', 'X'], ['y', 'Y']];
        for (const [key, label] of [...axes, ['seconds', 'Seconds']]) {
          field(label, 'number', rule.then[key], value =>
            edit({ then: { ...current().then, [key]: value } }), panel);
        }
        select(panel, 'Easing', [['linear', 'Linear'], ['ease-in', 'Ease in'],
          ['ease-out', 'Ease out'], ['smooth', 'Smooth (ease in out)']], rule.then.easing,
          easing => edit({ then: { ...current().then, easing } }));
      }
      if (rule.then.kind === 'playSound') {
        const choices = sounds.map(sound => [sound.id, sound.name]);
        if (!sounds.some(sound => sound.id === rule.then.soundId)) choices.unshift([rule.then.soundId, '(missing sound)']);
        select(panel, 'Sound', choices, rule.then.soundId, soundId => edit({ then: { ...current().then, soundId } }));
        field('Sound cooldown (ms)', 'number', rule.then.cooldown ?? (rule.when.kind === 'touch' ? TOUCH_SPAWN_COOLDOWN : 0),
          cooldown => edit({ then: { ...current().then, cooldown: Number.isNaN(cooldown) ? undefined : cooldown } }), panel);
      }
      if (rule.then.kind === 'spawn') {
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
      button(panel, 'Remove rule', () => api.removeRule(node, rule.id));
      section.append(panel);
    }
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
    // Quantize each resulting parent-local origin through the same path as creation.
    transformGroup(state, poses, pivot, { dx: delta.x, dy: delta.y, placement: true });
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
    state.selectNode(state.addNode(kind, screenToWorld(view, p)));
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
    if (playing || drag) return false;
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
    if (playing || drag || e.defaultPrevented || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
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
    setPlaying(value) {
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
      }
    },
};
}
