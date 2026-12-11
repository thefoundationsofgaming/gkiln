/**
 * Professional gKILN workspace shell. This module owns presentation only.
 * All authored edits delegate to the existing editor state and transaction
 * hooks. Dock sizes, tree expansion and editor visibility never enter projects.
 * No engine objects, codecs, render systems or play clocks are replaced here.
 */
import { zoomAt, screenToWorld } from './workspace-tools.js';

/** Create ephemeral UI preferences shared across project remounts.
 * @returns {object} Session data, deliberately outside workspace storage.
 */
export function createShellSession() {
  return { collapsed: new Set(), hidden: new Set(), sections: new Map(),
    tab: 'assets', logs: [], lastSelection: null };
}

/** Use the same world-preserving reparent operation as viewport Alt-drag.
 * @param {object} state Existing authoring API. @param {object} node Child.
 * @param {object|null} target Parent, or null for scene root.
 * @param {object} hooks Existing workspace transaction callbacks.
 * @returns {object} The original operation receipt, including rejection reason.
 */
export function reparentTreeNode(state, node, target, hooks = {}) {
  hooks.beginGesture?.();
  try { return state.reparentSelection(node, target); }
  finally { hooks.endGesture?.(); }
}

/** Editor-only visibility preserves original data and descendants' transforms.
 * @param {object} root Authored scene. @param {Set<string>} hidden UI mask.
 * @returns {object} Read-only render view; the original when no mask is active.
 */
export function visibleScene(root, hidden) {
  if (!hidden.size) return root;
  const visit = node => ({ ...node,
    children: node.children.filter(child => !hidden.has(child.id)).map(visit) });
  return visit(root);
}

/** Dispatch only to real existing controls, respecting their disabled state.
 * @param {Document} doc Current editor document. @param {string} id Control ID.
 * @returns {boolean} Whether a live enabled action was invoked.
 */
export function dispatchShellAction(doc, id) {
  const control = doc.querySelector('#' + id);
  if (!control || control.disabled || control.closest?.('[inert]')) return false;
  control.click();
  return true;
}

/** Switch actual dock panels and their accessible tab state.
 * @param {Document} doc Editor document. @param {string} name Panel key.
 * @returns {boolean} False for an unknown tab, without hiding the current one.
 */
export function selectDockTab(doc, name) {
  if (!doc.querySelector('#dock-' + name)) return false;
  for (const tab of doc.querySelectorAll('[data-dock-tab]')) {
    const active = tab.dataset.dockTab === name;
    tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1;
  }
  for (const panel of doc.querySelectorAll('[data-dock-panel]')) panel.hidden = panel.dataset.dockPanel !== name;
  return true;
}

/** Mount resizable docks, command menus, scene hierarchy and inspector groups.
 * @param {Document} doc Real DOM, with a scoped lifecycle for each workspace.
 * @param {object} options Getters read the current editor, never a saved copy.
 * @returns {object} Rendering adapters and explicit listener disposal.
 */
export function mountShell(doc, { session = createShellSession(), getState,
  refresh, view, save, playing, beginGesture, endGesture, report }) {
  const controller = new AbortController(), signal = controller.signal;
  const on = (target, event, fn, options = {}) => target?.addEventListener(event, fn, { ...options, signal });
  const main = doc.querySelector('main');
  // Main is cloned on project replacement. Unwrap old generated chrome before
  // the original panel builders mount fresh controls with their own handlers.
  for (const wrapper of main.querySelectorAll('[data-shell-wrap]')) {
    wrapper.replaceWith(...Array.from(wrapper.children).filter(child => child.tagName !== 'SUMMARY'));
  }
  let drag = null, resize = null, coordinate = '';
  const tree = doc.querySelector('#tree');
  const rootDrop = doc.querySelector('#scene-root');
  const canvas = doc.querySelector('#viewport');
  const logHost = doc.querySelector('#console-messages');
  const nodeId = node => node?.id ?? '';
  const isVisible = node => {
    if (!session.hidden.size) return true;
    const rows = getState().listNodes(), parents = new Map(rows.map(row => [row.node, row.parent]));
    for (let current = node; current; current = parents.get(current)) if (session.hidden.has(current.id)) return false;
    return true;
  };
  function rename(node, button) {
    if (!node || playing()) return;
    const input = doc.createElement('input'); input.value = node.name;
    input.setAttribute('aria-label', 'Rename ' + (node.name || 'node'));
    button.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = commit => { if (done) return; done = true;
      if (commit) getState().renameNode(node, input.value); refresh(); };
    input.onkeydown = event => {
      event.stopPropagation();
      if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); finish(event.key === 'Enter'); }
    };
    input.onblur = () => finish(true);
  }
  function renderTree() {
    const state = getState(), rows = state.listNodes(), parents = new Map(rows.map(row => [row.node, row.parent]));
    const selected = state.selection;
    if (session.lastSelection !== nodeId(selected)) {
      for (let parent = parents.get(selected); parent; parent = parents.get(parent)) session.collapsed.delete(nodeId(parent));
      session.lastSelection = nodeId(selected);
    }
    tree.replaceChildren();
    for (const { node, depth, parent } of rows) {
      let concealed = false;
      for (let p = parent; p; p = parents.get(p)) if (session.collapsed.has(nodeId(p))) concealed = true;
      if (concealed) continue;
      const row = doc.createElement('li'); row.className = 'scene-row'; row.dataset.nodeId = nodeId(node);
      row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(depth + 1));
      row.setAttribute('aria-selected', String(state.selectionNodes.includes(node)));
      if (node.children.length) row.setAttribute('aria-expanded', String(!session.collapsed.has(nodeId(node))));
      row.style.paddingInlineStart = (6 + depth * 14) + 'px';
      const fold = doc.createElement('button'); fold.type = 'button'; fold.className = 'tree-fold';
      fold.textContent = node.children.length ? session.collapsed.has(nodeId(node)) ? '▸' : '▾' : '·';
      fold.setAttribute('aria-label', (session.collapsed.has(nodeId(node)) ? 'Expand ' : 'Collapse ') + node.name);
      fold.disabled = !node.children.length || playing();
      fold.onclick = () => { const id = nodeId(node); session.collapsed.has(id) ? session.collapsed.delete(id) : session.collapsed.add(id); renderTree(); };
      const label = doc.createElement('button'); label.type = 'button'; label.className = 'tree-label';
      label.textContent = node.name || '(unnamed)'; label.disabled = playing();
      label.title = 'Select. Double-click or F2 to rename. Drag onto a node to reparent.';
      label.setAttribute('aria-pressed', String(state.selectionNodes.includes(node)));
      label.onclick = event => { if (drag?.moved) return;
        event.shiftKey ? state.toggleNode(node) : state.selectNode(node); refresh(); };
      label.ondblclick = () => rename(node, label);
      label.onpointerdown = event => {
        if (playing() || event.button !== 0) return;
        drag = { node, x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
        label.setPointerCapture(event.pointerId);
      };
      const eye = doc.createElement('button'); eye.type = 'button'; eye.className = 'tree-eye';
      eye.textContent = session.hidden.has(nodeId(node)) ? '○' : '●';
      eye.title = 'Editor visibility only. Does not change exported scenes or Play.';
      eye.setAttribute('aria-label', (session.hidden.has(nodeId(node)) ? 'Show ' : 'Hide ') + node.name);
      eye.setAttribute('aria-pressed', String(!session.hidden.has(nodeId(node)))); eye.disabled = playing();
      eye.onclick = () => { const id = nodeId(node); session.hidden.has(id) ? session.hidden.delete(id) : session.hidden.add(id); renderTree(); };
      row.classList.toggle('editor-hidden', !isVisible(node)); row.append(fold, label, eye); tree.append(row);
    }
    doc.querySelector('#scene-count').textContent = String(rows.length);
    doc.querySelector('#selection-status').textContent = selected ? selected.name : 'No selection';
    sync();
  }
  on(rootDrop, 'click', () => { if (!playing()) { getState().selectNode(null); refresh(); } });
  function dropAt(event) {
    const element = doc.elementFromPoint(event.clientX, event.clientY);
    if (element?.closest('#scene-root')) return { target: null, element: rootDrop };
    const row = element?.closest('.scene-row');
    return row ? { target: getState().listNodes().find(entry => nodeId(entry.node) === row.dataset.nodeId)?.node, element: row } : null;
  }
  on(doc, 'pointermove', event => {
    if (resize) {
      const horizontal = resize.axis !== 'bottom';
      const size = resize.size + (resize.axis === 'left' ? 1 : -1) * (horizontal ? event.clientX - resize.x : event.clientY - resize.y);
      const maximum = horizontal ? Math.max(180, main.clientWidth * .4) : Math.max(120, main.clientHeight * .65);
      main.style.setProperty('--dock-' + resize.axis, Math.max(horizontal ? 180 : 120, Math.min(maximum, size)) + 'px');
      return;
    }
    if (!drag || drag.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5 && !drag.moved) return;
    drag.moved = true; event.preventDefault();
    for (const row of main.querySelectorAll('.drop-target')) row.classList.remove('drop-target');
    dropAt(event)?.element.classList.add('drop-target');
  });
  on(doc, 'pointerup', event => {
    if (resize) { resize = null; main.classList.remove('resizing'); return; }
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.moved && !playing()) {
      const drop = dropAt(event);
      if (drop && drop.target !== undefined) {
        const result = reparentTreeNode(getState(), drag.node, drop.target, { beginGesture, endGesture });
        if (!result.changed) report(result.reason); else { session.collapsed.delete(nodeId(drop.target)); report('Hierarchy updated.'); }
        refresh();
      }
    }
    for (const row of main.querySelectorAll('.drop-target')) row.classList.remove('drop-target');
    // Keep the moved marker until the synthetic click from this pointer ends.
    const previous = drag; setTimeout(() => { if (drag === previous) drag = null; }, 0);
  });
  on(doc, 'pointercancel', () => { drag = resize = null; main.classList.remove('resizing'); });
  for (const handle of main.querySelectorAll('[data-resize]')) {
    on(handle, 'pointerdown', event => {
      if (event.button !== 0) return; event.preventDefault();
      const axis = handle.dataset.resize;
      const dock = doc.querySelector(axis === 'left' ? '.tree' : axis === 'right' ? '.details' : '#bottom-dock');
      resize = { axis, x: event.clientX, y: event.clientY, size: axis === 'bottom' ? dock.clientHeight : dock.clientWidth };
      handle.setPointerCapture(event.pointerId); main.classList.add('resizing');
    });
    on(handle, 'keydown', event => {
      const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
      if (!direction) return; event.preventDefault();
      const axis = handle.dataset.resize, property = '--dock-' + axis;
      const current = parseFloat(main.style.getPropertyValue(property)) || ({ left: 236, right: 320, bottom: 240 })[axis];
      main.style.setProperty(property, Math.max(axis === 'bottom' ? 120 : 180, current + direction * 20) + 'px');
    });
  }
  function wrap(panel, title, initiallyOpen = false) {
    if (!panel || panel.parentElement?.dataset.shellWrap) return;
    const box = doc.createElement('details'); box.className = 'shell-section'; box.dataset.shellWrap = title;
    box.open = session.sections.get(title) ?? initiallyOpen;
    const summary = doc.createElement('summary'); summary.textContent = title;
    panel.replaceWith(box); box.append(summary, panel);
    on(box, 'toggle', () => session.sections.set(title, box.open));
  }
  function layoutInspector() {
    for (const old of main.querySelectorAll('[data-shell-wrap]')) if (old.children.length === 1) old.remove();
    const inspector = doc.querySelector('#inspector');
    let loose = [];
    const flush = () => {
      if (!loose.length) return;
      const group = doc.createElement('div'); group.className = 'property-grid';
      loose[0].before(group); group.append(...loose);
      const text = group.textContent;
      wrap(group, text.includes('Queue depth') ? 'Queue policy' : text.includes('Rotation') || text.includes('Name') ? 'Transform and appearance' : 'Selection', true);
      loose = [];
    };
    for (const child of Array.from(inspector.children)) {
      if (child.matches('fieldset, section')) {
        flush(); const title = child.querySelector('legend, h2, h3')?.textContent || 'Properties';
        wrap(child, title === 'Behaviors' ? 'Physics and behaviors' : title, title === 'Behaviors');
      } else if (!child.matches('[data-shell-wrap]')) loose.push(child);
    }
    flush();
    for (const [id, title] of [['play-settings','Play camera'],['joints-panel','Joints'],
      ['variables-panel','Project variables'],['sequence-presets-panel','Sequence presets'],['queue-inspector','Live queues']]) wrap(doc.querySelector('#' + id), title);
    const rules = doc.querySelector('#logic-content > section'); if (rules) rules.setAttribute('aria-label', 'Rules on selected nodes');
    sync();
  }
  function renderConsole() {
    logHost.replaceChildren();
    for (const message of session.logs) { const item = doc.createElement('li'); item.textContent = message; logHost.append(item); }
    doc.querySelector('#console-count').textContent = String(session.logs.length);
  }
  function sync() {
    doc.querySelector('#play-state').textContent = playing() ? doc.querySelector('#play-pause')?.textContent === 'Resume' ? 'Paused' : 'Playing' : 'Editing';
    for (const proxy of doc.querySelectorAll('[data-command]')) {
      const target = doc.querySelector('#' + proxy.dataset.command);
      proxy.disabled = !target || !!target.disabled || !!target.closest('[inert]');
    }
    for (const control of doc.querySelectorAll('[data-edit-only]')) control.disabled = playing();
    for (const control of doc.querySelectorAll('[data-play-mode]')) {
      control.disabled = control.dataset.playMode === 'start' ? playing() : !playing();
    }
  }
  on(doc, 'click', event => {
    const command = event.target.closest('[data-command]');
    if (command && !command.disabled) dispatchShellAction(doc, command.dataset.command);
    const mode = event.target.closest('[data-play-mode]')?.dataset.playMode;
    if (mode === 'start' && !playing() || mode === 'stop' && playing()) dispatchShellAction(doc, 'play-toggle');
    if (mode === 'pause' && playing()) dispatchShellAction(doc, 'play-pause');
    const tab = event.target.closest('[data-dock-tab]');
    if (tab) { session.tab = tab.dataset.dockTab; selectDockTab(doc, session.tab); }
    const action = event.target.closest('[data-shell-action]')?.dataset.shellAction;
    if (action === 'save' && !playing()) save();
    if (action === 'help') doc.querySelector('#editor-help').showModal();
    if (action === 'close-help') doc.querySelector('#editor-help').close();
    if ((action === 'zoom-in' || action === 'zoom-out') && !playing()) Object.assign(view, zoomAt(view, { x: canvas.width / 2, y: canvas.height / 2 }, action === 'zoom-in' ? 1.25 : .8));
    const dock = event.target.closest('[data-dock-toggle]');
    if (dock) { const panel = doc.querySelector('#' + dock.dataset.dockToggle); panel.hidden = !panel.hidden; dock.setAttribute('aria-pressed', String(!panel.hidden)); main.classList.toggle('no-' + dock.dataset.dockToggle, panel.hidden); }
    if (command || mode || action || dock) for (const menu of doc.querySelectorAll('.menu-bar details')) menu.open = false;
    sync();
  });
  for (const menu of doc.querySelectorAll('.menu-bar details')) on(menu, 'toggle', () => {
    if (menu.open) { for (const other of doc.querySelectorAll('.menu-bar details')) if (other !== menu) other.open = false; sync(); }
  });
  on(doc, 'keydown', event => {
    if (event.key === 'Escape') for (const menu of doc.querySelectorAll('.menu-bar details')) menu.open = false;
    if (event.key !== 'F2' || playing() || event.target.closest('input, textarea, select, [contenteditable]')) return;
    const node = getState().selection;
    const label = Array.from(tree.querySelectorAll('.scene-row')).find(row => row.dataset.nodeId === nodeId(node))?.querySelector('.tree-label');
    if (label) { event.preventDefault(); rename(node, label); }
  });
  on(canvas, 'pointermove', event => {
    const box = canvas.getBoundingClientRect();
    const p = screenToWorld(view, { x: (event.clientX - box.left) * canvas.width / box.width, y: (event.clientY - box.top) * canvas.height / box.height });
    coordinate = 'X ' + p.x.toFixed(1) + '  Y ' + p.y.toFixed(1);
    doc.querySelector('#coordinate-status').textContent = coordinate;
  });
  on(doc, 'gkiln:clip-error', event => message(event.detail.message));
  function message(text) { if (!text) return; session.logs.push(String(text)); if (session.logs.length > 120) session.logs.shift(); renderConsole(); sync(); }
  selectDockTab(doc, session.tab); renderConsole();
  return { renderTree, layoutInspector, sync, message, isVisible,
    visibleScene: root => visibleScene(root, session.hidden),
    finalize() {
      const bank = doc.querySelector('#command-bank');
      for (const id of ['workspace-undo','workspace-redo','selection-a','selection-x','selection-c','selection-v','selection-d']) {
        const button = doc.querySelector('#' + id); if (button) bank.append(button);
      }
      const snaps = doc.querySelector('#snap-controls');
      for (const id of ['move-snap','move-snap-size','rotation-snap-step','grid-type','node-snap-threshold']) {
        const input = doc.querySelector('#' + id); if (input) snaps.append(input);
      }
      // Keep manipulation beside selection, not after the transport controls.
      const paint = doc.querySelector('#scene-paint');
      const tools = doc.querySelector('.tool-group');
      if (paint && tools) tools.append(paint);
      const reset = doc.querySelector('#workspace-reset'); if (reset) bank.append(reset);
      layoutInspector();
    },
    dispose() { controller.abort(); },
  };
}
