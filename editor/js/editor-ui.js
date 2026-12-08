/**
 * Bind the scene panels to the headless editor API. The canvas backing
 * pixels are world units; CSS only scales the view. Pointer capture keeps
 * a drag alive while the pointer crosses panel boundaries.
 * @param {Document} doc Editor document.
 * @param {ReturnType<import('./editor-state.js').createEditorState>} state Scene API.
 */
export function createEditorUI(doc, state) {
  const canvas = doc.querySelector('#viewport');
  const tree = doc.querySelector('#tree');
  const inspector = doc.querySelector('#inspector');
  const palette = doc.querySelector('#palette');
  let drag = null;
  let playing = false;
  const point = e => {
    const box = canvas.getBoundingClientRect();
    return { x: (e.clientX - box.left) * canvas.width / box.width,
      y: (e.clientY - box.top) * canvas.height / box.height };
  };
  // Match renderer traversal. In v0 all edited transforms have unit scale
  // and zero rotation, so nested local positions simply add together.
  function entries() {
    const positions = new Map([[state.root, { x: 0, y: 0 }]]);
    return state.listNodes().map(row => {
      const origin = positions.get(row.parent);
      const p = row.node.transform.position;
      const x = origin.x + p.x, y = origin.y + p.y;
      positions.set(row.node, { x, y });
      return { ...row, x, y };
    });
  }
  function hit(x, y) {
    // Last drawn is visually on top, so give it first refusal.
    return entries().reverse().find(row => {
      const s = row.node.shape;
      const dx = x - row.x, dy = y - row.y;
      return s?.kind === 'circle' ? Math.hypot(dx, dy) <= s.r
        : s?.kind === 'rect' && Math.abs(dx) <= s.w / 2 && Math.abs(dy) <= s.h / 2;
    })?.node ?? null;
  }
  function renderTree() {
    tree.replaceChildren();
    for (const { node, depth } of state.listNodes()) {
      const row = doc.createElement('li');
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = node.name || '(unnamed)';
      button.style.paddingInlineStart = (10 + depth * 16) + 'px';
      button.setAttribute('aria-pressed', String(state.selection === node));
      button.onclick = () => { state.selectNode(node); refresh(); };
      row.append(button);
      tree.append(row);
    }
  }
  function refresh() {
    renderTree();
    inspector.replaceChildren();
    const node = state.selection;
    if (!node) { inspector.textContent = 'Select a shape to edit it.'; return; }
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
    field('Name', 'text', node.name, value => { state.renameNode(node, value); renderTree(); });
    field('X', 'number', pos.x, x => state.moveNode(node, { x, y: pos.y }));
    field('Y', 'number', pos.y, y => state.moveNode(node, { x: pos.x, y }));

    for (const [key, label] of [['w', 'Width'], ['h', 'Height'], ['r', 'Radius'], ['color', 'Color']]) {
      if (node.shape && Object.hasOwn(node.shape, key)) field(label, key === 'color' ? 'color' : 'number', node.shape[key],
        value => state.setShapeProperty(node, key, value));
    }
    renderBehaviors(node, field);
  }
  /** Render only working behavior actions for the selected node. */
  function renderBehaviors(node, field) {
    const section = doc.createElement('section');
    section.className = 'behaviors';
    const title = doc.createElement('h3');
    title.textContent = 'Behaviors';
    section.append(title);
    if (!node.behaviors) {
      const empty = doc.createElement('p');
      empty.textContent = 'No movement behavior attached. Add Drift or Bounce to make this node move.';
      section.append(empty);
    }
    function button(label, action) {
      const control = doc.createElement('button');
      control.type = 'button';
      control.textContent = label;
      control.onclick = () => { if (!playing && action()) refresh(); };
      section.append(control);
    }
    for (const [kind, label] of [['drift', 'Drift'], ['bounce', 'Bounce']]) {
      const behavior = node.behaviors?.[kind];
      if (!behavior) {
        button('Attach ' + label, () => state.attachBehavior(node, { kind, vx: 80, vy: 45 }));
        continue;
      }
      for (const axis of ['vx', 'vy']) {
        // Read the latest data so editing the second axis keeps the first edit.
        field(label + ' ' + axis, 'number', behavior[axis], value =>
          state.attachBehavior(node, { ...node.behaviors[kind], [axis]: value }), section);
      }
      button('Remove ' + label, () => state.detachBehavior(node, kind));
    }
    inspector.append(section);
  }
  palette.addEventListener('pointerdown', e => {
    if (playing) return;
    const button = e.target.closest('[data-shape]');
    if (!button || drag || e.button !== 0) return;
    button.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, kind: button.dataset.shape };
  });
  canvas.addEventListener('pointerdown', e => {
    if (playing) return;
    if (drag || e.button !== 0) return;
    canvas.focus({ preventScroll: true });
    const p = point(e);
    const node = hit(p.x, p.y);
    state.selectNode(node);
    refresh();
    if (!node) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = node.transform.position;
    // Preserve the grab offset so a drag does not snap to the center.
    drag = { id: e.pointerId, node, p, x, y };
  });
  doc.addEventListener('pointermove', e => {
    if (playing) return;
    if (drag?.id !== e.pointerId || !drag.node) return;
    const p = point(e);
    state.moveNode(drag.node, { x: drag.x + p.x - drag.p.x, y: drag.y + p.y - drag.p.y });
    refresh();
  });
  doc.addEventListener('pointerup', e => {
    if (playing) return;
    if (drag?.id !== e.pointerId) return;
    const kind = drag.kind;
    drag = null;
    if (!kind) return;
    const p = point(e);
    if (p.x < 0 || p.y < 0 || p.x >= canvas.width || p.y >= canvas.height) return;
    state.selectNode(state.addNode(kind, p));
    refresh();
    canvas.focus({ preventScroll: true });
  });
  for (const type of ['pointercancel', 'lostpointercapture']) doc.addEventListener(type, e => {
    if (playing) return;
    if (drag?.id === e.pointerId) drag = null;
  });
  // Keyboard activation is an alternative to dragging from the palette.
  palette.addEventListener('click', e => {
    if (playing) return;
    const kind = e.target.closest('[data-shape]')?.dataset.shape;
    if (!kind || e.detail !== 0) return;
    state.selectNode(state.addNode(kind, { x: canvas.width / 2, y: canvas.height / 2 }));
    refresh();
    canvas.focus({ preventScroll: true });
  });
  doc.addEventListener('keydown', e => {
    if (playing) return;
    const node = state.selection;
    if (!node || drag || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === 'Delete') state.deleteNode(node);
    else if (delta) {
      const { x, y } = node.transform.position;
      state.moveNode(node, { x: x + delta[0], y: y + delta[1] });
    } else return;
    e.preventDefault();
    refresh();
  });
  refresh();
  return {
    /** Lock controls and drop any unfinished drag while the live world plays. */
    setPlaying(value) {
      playing = value;
      drag = null;
      // The canvas stays visible, but its pointer and keyboard handlers ignore play.
      for (const panel of [tree, inspector, palette]) panel.inert = value;
      if (!value) refresh();
    },
    /** Paint the selection after the scene so the outline stays visible. */
    drawSelection(ctx) {
      if (!state.selection) return;
      const row = entries().find(entry => entry.node === state.selection);
      const s = row?.node.shape;
      if (!s) return;
      ctx.save();
      ctx.strokeStyle = '#ffe0a6';
      ctx.lineWidth = 2;
      if (s.kind === 'circle') {
        ctx.beginPath();
        ctx.arc(row.x, row.y, s.r + 3, 0, Math.PI * 2);
        ctx.stroke();
      } else ctx.strokeRect(row.x - s.w / 2 - 3, row.y - s.h / 2 - 3, s.w + 6, s.h + 6);
      ctx.restore();
    },
  };
}
