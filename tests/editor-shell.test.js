/**
 * Shell acceptance contracts run in the ordinary node --test CI job.
 * Production menu, tree, dock and inspector handlers execute against a minimal
 * DOM boundary. The real editor model, codec and viewport hit testing are used.
 * Rendering colors also have a live computed-style check in Pages acceptance.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createShellSession, mountShell, reparentTreeNode, visibleScene, dispatchShellAction, selectDockTab } from '../editor/js/editor-shell.js';
import { createEditorUI } from '../editor/js/editor-ui.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { Node } from '../src/node.js';
import { serializeScene, deserializeScene, saveWorkspace, loadWorkspace } from '../editor/js/project.js';

class Matrix {
  constructor(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) { Object.assign(this, { a, b, c, d, e, f }); }
  multiply(m) { return new Matrix(this.a*m.a + this.c*m.b, this.b*m.a + this.d*m.b,
    this.a*m.c + this.c*m.d, this.b*m.c + this.d*m.d,
    this.a*m.e + this.c*m.f + this.e, this.b*m.e + this.d*m.f + this.f); }
  translate(x, y) { return this.multiply(new Matrix(1, 0, 0, 1, x, y)); }
  rotate(degrees) { const r = degrees*Math.PI/180, c = Math.cos(r), s = Math.sin(r); return this.multiply(new Matrix(c, s, -s, c)); }
  scale(x, y) { return this.multiply(new Matrix(x, 0, 0, y)); }
  inverse() { const k = this.a*this.d-this.b*this.c; return new Matrix(this.d/k, -this.b/k, -this.c/k, this.a/k,
    (this.c*this.f-this.d*this.e)/k, (this.b*this.e-this.a*this.f)/k); }
  transformPoint({ x, y }) { return { x: this.a*x+this.c*y+this.e, y: this.b*x+this.d*y+this.f }; }
}
globalThis.DOMMatrix = Matrix;


/** Minimal DOM adapter. Reparenting DOM nodes follows browser ownership rules. */
class Element {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase(); this.childNodes = []; this.dataset = {};
    this.attrs = {}; this.events = {}; this.className = ''; this._text = '';
    this.clientWidth = 300; this.clientHeight = 230;
    this.style = { setProperty(key, value) { this[key] = value; }, getPropertyValue(key) { return this[key] ?? ''; } };
    this.classList = {
      contains: key => this.className.split(' ').includes(key),
      add: key => { if (!this.classList.contains(key)) this.className += ' ' + key; },
      remove: key => { this.className = this.className.split(' ').filter(k => k !== key).join(' '); },
      toggle: (key, force) => { const next = force ?? !this.classList.contains(key); this.classList[next ? 'add' : 'remove'](key); return next; },
    };
  }
  get children() { return this.childNodes.filter(node => node instanceof Element); }
  append(...nodes) { for (const node of nodes) { if (node instanceof Element) { node.remove(); node.parentElement = this; node.ownerDocument = this.ownerDocument ?? this; } this.childNodes.push(node); } }
  replaceChildren(...nodes) { for (const node of this.children) node.parentElement = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
  set textContent(value) { this.replaceChildren(); this._text = String(value); }
  get textContent() { return this._text + this.childNodes.map(n => typeof n === 'string' ? n : n.textContent).join(''); }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  getAttribute(key) { return this.attrs[key] ?? null; }
  get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); }
  addEventListener(type, fn, options = {}) { (this.events[type] ??= []).push({ fn, signal: options.signal }); }
  emit(type, options = {}) {
    const event = { target: this, button: 0, pointerId: 1, detail: 0, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = this.immediate = true; }, ...options };
    const path = []; for (let node = this; node; node = node.parentElement) path.push(node);
    for (const node of path) {
      node['on' + type]?.(event);
      for (const item of node.events[type] ?? []) if (!item.signal?.aborted && !event.immediate) item.fn(event);
      if (event.stopped) break;
    }
    return event;
  }
  click() { if (!this.disabled) this.emit('click'); }
  all() { return this.children.flatMap(node => [node, ...node.all()]); }
  simple(selector) {
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    if (selector.startsWith('[')) {
      const match = selector.match(/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/);
      if (!match) return false;
      const key = match[1], value = key.startsWith('data-') ? this.dataset[key.slice(5).replace(/-([a-z])/g, (_, x) => x.toUpperCase())] : this.getAttribute(key);
      return value !== undefined && value !== null && (match[2] === undefined || String(value) === match[2]);
    }
    return this.tagName.toLowerCase() === selector.toLowerCase();
  }
  matches(selector) {
    return selector.split(',').some(part => {
      const s = part.trim();
      if (s.includes(' > ')) { const [parent, child] = s.split(' > '); return this.simple(child) && !!this.parentElement?.matches(parent); }
      const pieces = s.match(/\[[^\]]*\]|[^\s]+/g) ?? [];
      if (pieces.length < 2) return this.simple(s);
      return this.simple(pieces.at(-1)) && !!this.parentElement?.closest(pieces.slice(0, -1).join(' '));
    });
  }
  querySelector(selector) { return this.all().find(node => node.matches(selector)) ?? null; }
  querySelectorAll(selector) { return this.all().filter(node => node.matches(selector)); }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
  insertBefore(node, before) { node.remove(); node.parentElement = this; node.ownerDocument = this.ownerDocument; this.childNodes.splice(this.childNodes.indexOf(before), 0, node); }
  before(node) { this.parentElement.insertBefore(node, this); }
  replaceWith(...nodes) { const parent = this.parentElement; if (!parent) return; for (const node of nodes) parent.insertBefore(node, this); this.remove(); }
  remove() { if (this.parentElement) this.parentElement.childNodes = this.parentElement.childNodes.filter(n => n !== this); this.parentElement = null; }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  select() {}
  setPointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: this.width ?? this.clientWidth, height: this.height ?? this.clientHeight }; }
  getContext() { return { save() {}, restore() {}, measureText: () => ({ width: 48 }) }; }
}

/** Mount production shell and production authoring UI around the real model. */
function fixture(project) {
  const doc = new Element('document'); doc.ownerDocument = doc;
  doc.createElement = tag => { const el = new Element(tag); el.ownerDocument = doc; return el; };
  const add = (parent, tag, id) => { const el = doc.createElement(tag); el.id = id; parent.append(el); return el; };
  const toolbar = add(doc, 'nav', 'toolbar'); toolbar.className = 'toolbar';
  add(toolbar, 'div', 'command-bank'); add(toolbar, 'div', 'snap-controls');
  for (const tool of ['select','move','rotate','scale']) { const button = add(toolbar, 'button', 'tool-' + tool); button.dataset.tool = tool; }
  for (const id of ['play-toggle','play-pause','project-new','workspace-undo','workspace-redo','workspace-reset']) add(toolbar, 'button', id);
  const main = add(doc, 'main', 'main'); main.clientWidth = 1280; main.clientHeight = 720;
  const treeDock = add(main, 'section', 'scene-dock'); treeDock.className = 'tree';
  add(treeDock, 'button', 'scene-root'); add(treeDock, 'ul', 'tree'); add(treeDock, 'span', 'scene-count');
  const canvas = add(main, 'canvas', 'viewport'); canvas.width = 960; canvas.height = 600;
  const details = add(main, 'section', 'inspector-dock'); details.className = 'details'; add(details, 'div', 'inspector');
  const bottom = add(main, 'section', 'bottom-dock');
  for (const key of ['assets','rules','console']) {
    const tab = add(bottom, 'button', 'tab-' + key); tab.dataset.dockTab = key;
    const panel = add(bottom, 'div', 'dock-' + key); panel.dataset.dockPanel = key;
  }
  add(doc.querySelector('#dock-assets'), 'div', 'palette');
  for (const id of ['logic-project','logic-content','logic-live']) add(doc.querySelector('#dock-rules'), 'div', id);
  add(doc.querySelector('#dock-console'), 'ol', 'console-messages'); add(doc, 'span', 'console-count');
  for (const id of ['selection-status','tool-status','help','coordinate-status','play-state']) add(doc, 'span', id);
  for (const axis of ['left','right','bottom']) { const handle = add(main, 'div', 'resize-' + axis); handle.dataset.resize = axis; }
  const state = createEditorState(); if (project) Object.assign(state.root, deserializeScene(project, name => new Node(name)));
  let ui, playing = false, begins = 0, ends = 0;
  const session = createShellSession(), view = { x: 0, y: 0, zoom: 1 };
  const shell = mountShell(doc, { session, getState: () => state, refresh: () => ui?.refresh(), view,
    save() {}, playing: () => playing, beginGesture: () => begins++, endGesture: () => ends++, report() {} });
  ui = createEditorUI(doc, state, { view, renderTree: shell.renderTree, layoutInspector: shell.layoutInspector, visible: shell.isVisible });
  shell.finalize();
  const row = node => doc.querySelector('#tree').children.find(el => el.dataset.nodeId === node.id);
  return { doc, state, ui, shell, session, view, canvas, row, setPlaying: value => { playing = value; shell.sync(); }, transactions: () => [begins, ends] };
}

function worldFixture() {
  const state = createEditorState(); state.setEditorSettings({ snapEnabled: false });
  const a = state.addNode('rect', { x: 100, y: 100 }); a.id = 'a'; a.name = 'Parent';
  const b = state.addNode('circle', { x: 320, y: 180 }); b.id = 'b'; b.name = 'Child';
  state.attachBehavior(b, { kind: 'physics', mass: 2, bounce: .1, friction: .2, gravityScale: 1 });
  state.addRule(b, { id: 'r', when: { kind: 'worldStart' }, then: { kind: 'changeColor', color: '#112233' } });
  return serializeScene(state.root, 'Shell acceptance');
}

test('shell menus dispatch the actual enabled action and reject disabled or missing actions', () => {
  const f = fixture(), target = f.doc.querySelector('#project-new'); let calls = 0; target.onclick = () => calls++;
  const item = f.doc.createElement('button'); item.dataset.command = 'project-new'; f.doc.append(item);
  item.click(); assert.equal(calls, 1);
  target.disabled = true; f.shell.sync(); item.click(); assert.equal(calls, 1);
  assert.equal(dispatchShellAction(f.doc, 'missing'), false);
  target.disabled = false; target.inert = true;
  // The browser reflects inert as an attribute. The test mirrors that boundary.
  target.setAttribute('inert', ''); assert.equal(dispatchShellAction(f.doc, 'project-new'), false);
  f.shell.dispose();
});

test('bottom dock tabs switch real panels and reject an unknown tab without hiding content', () => {
  const f = fixture();
  f.doc.querySelector('#tab-rules').click();
  assert.equal(f.session.tab, 'rules'); assert.equal(f.doc.querySelector('#dock-rules').hidden, false);
  assert.equal(f.doc.querySelector('#dock-assets').hidden, true);
  assert.equal(f.doc.querySelector('#tab-rules').getAttribute('aria-selected'), 'true');
  assert.equal(selectDockTab(f.doc, 'imaginary'), false); assert.equal(f.doc.querySelector('#dock-rules').hidden, false);
  f.doc.querySelector('#tab-console').click(); assert.equal(f.doc.querySelector('#dock-console').hidden, false); f.shell.dispose();
});

test('real tree and real viewport handlers synchronize selection in both directions', () => {
  const f = fixture(worldFixture()), [a,b] = f.state.root.children;
  f.row(a).querySelector('.tree-label').click(); assert.equal(f.state.selection, a);
  assert.equal(f.doc.querySelector('#selection-status').textContent, 'Parent');
  f.canvas.emit('pointerdown', { clientX: 320, clientY: 180 });
  assert.equal(f.state.selection, b); assert.equal(f.row(b).getAttribute('aria-selected'), 'true');
  assert.equal(f.row(a).getAttribute('aria-selected'), 'false'); f.shell.dispose();
});

test('tree pointer reparent writes exactly the existing viewport reparent structure in one transaction', () => {
  const project = worldFixture(), f = fixture(project), code = createEditorState();
  Object.assign(code.root, deserializeScene(project, name => new Node(name)));
  const [a,b] = f.state.root.children, label = f.row(b).querySelector('.tree-label');
  f.doc.elementFromPoint = () => f.row(a);
  label.emit('pointerdown', { clientX: 320, clientY: 180 });
  f.doc.emit('pointermove', { clientX: 100, clientY: 100 });
  f.doc.emit('pointerup', { clientX: 100, clientY: 100 });
  code.reparentSelection(code.root.children[1], code.root.children[0]);
  assert.deepEqual(serializeScene(f.state.root, project.name), serializeScene(code.root, project.name));
  assert.deepEqual(f.transactions(), [1,1]); assert.equal(a.children[0], b);
  const before = JSON.stringify(serializeScene(f.state.root));
  assert.equal(reparentTreeNode(f.state, a, b).changed, false);
  assert.equal(JSON.stringify(serializeScene(f.state.root)), before); f.shell.dispose();
});

test('tree collapse rename and editor visibility never invent persistent node fields', () => {
  const f = fixture(worldFixture()), [a,b] = f.state.root.children;
  reparentTreeNode(f.state, b, a); f.ui.refresh();
  f.row(a).querySelector('.tree-fold').click(); assert.equal(f.row(b), undefined);
  f.row(a).querySelector('.tree-fold').click(); assert.ok(f.row(b));
  f.row(b).querySelector('.tree-label').emit('dblclick');
  const input = f.doc.querySelector('#tree').querySelector('input'); input.value = 'Renamed'; input.emit('keydown', { key: 'Enter' });
  assert.equal(b.name, 'Renamed');
  const before = JSON.stringify(serializeScene(f.state.root));
  f.row(a).querySelector('.tree-eye').click();
  assert.equal(f.shell.isVisible(b), false); assert.equal(f.shell.visibleScene(f.state.root).children.length, 0);
  assert.equal(JSON.stringify(serializeScene(f.state.root)), before); f.shell.dispose();
});

test('inspector sections mount the existing physics transform and collision controls while rules move to the bottom', () => {
  const f = fixture(worldFixture()), node = f.state.root.children[1]; f.state.selectNode(node); f.ui.refresh();
  const inspector = f.doc.querySelector('#inspector');
  const titles = inspector.all().filter(el => el.tagName === 'SUMMARY').map(el => el.textContent);
  for (const title of ['Transform and appearance','Physics and behaviors','Body collision filter','Collision sub-shapes']) assert.ok(titles.includes(title), title);
  assert.ok(inspector.textContent.includes('Rotation (deg)')); assert.ok(inspector.textContent.includes('Rotational sweep'));
  assert.ok(f.doc.querySelector('#logic-content').textContent.includes('Add rule'));
  assert.ok(f.doc.querySelector('#logic-project').textContent.includes('Add variable'));
  assert.equal(inspector.textContent.includes('Copy rules'), false);
  const x = inspector.all().find(el => el.tagName === 'LABEL' && el.textContent === 'X').querySelector('input');
  x.value = '351'; x.oninput(); assert.equal(node.transform.position.x, 351); f.shell.dispose();
});

test('dock edges execute pointer and keyboard resize without editing the workspace', () => {
  const f = fixture(worldFixture()), before = JSON.stringify(serializeScene(f.state.root));
  f.doc.querySelector('#resize-left').emit('pointerdown', { clientX: 300, clientY: 0 });
  f.doc.emit('pointermove', { clientX: 340, clientY: 0 }); f.doc.emit('pointerup');
  assert.equal(f.doc.querySelector('main').style.getPropertyValue('--dock-left'), '340px');
  f.doc.querySelector('#resize-bottom').emit('keydown', { key: 'ArrowUp' });
  assert.equal(f.doc.querySelector('main').style.getPropertyValue('--dock-bottom'), '220px');
  assert.equal(JSON.stringify(serializeScene(f.state.root)), before); f.shell.dispose();
});

test('shell theme tokens feed house surfaces active states spacing and typography', () => {
  const css = readFileSync(new URL('../editor/editor.css', import.meta.url), 'utf8');
  for (const token of ['base','panel','header','line','ink','muted','accent','space-1','space-2','space-3','space-4','font-ui','font-mono','radius']) {
    assert.ok(css.includes('--' + token + ':'), token); assert.ok(css.includes('var(--' + token + ')'), token + ' consumed');
  }
  assert.match(css, /--accent: #e6ad56/); assert.match(css, /--panel: #1e2125/);
  assert.ok(css.includes('.scene-row[aria-selected=true]')); assert.ok(css.includes('.dock-tabs button[aria-selected=true]'));
});

test('workspace roundtrips through the mounted shell with identical compact data and the unchanged save adapter', () => {
  const project = worldFixture(), compact = JSON.stringify(project), values = new Map([['gkiln.workspace',compact]]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key,value) };
  const loaded = loadWorkspace(storage), f = fixture(loaded);
  f.state.selectNode(f.state.root.children[0]); f.ui.refresh(); selectDockTab(f.doc, 'rules');
  f.row(f.state.root.children[0]).querySelector('.tree-eye').click();
  assert.equal(JSON.stringify(serializeScene(f.state.root, project.name)), compact);
  assert.equal(storage.getItem('gkiln.workspace'), compact);
  const expected = JSON.stringify(project, null, 2) + '\n';
  saveWorkspace(project.name, f.state.root, storage); assert.equal(storage.getItem('gkiln.workspace'), expected);
  assert.deepEqual(loadWorkspace(storage), project); f.shell.dispose();
});

test('console reports existing editor messages without patching engine logging and disposal removes handlers', () => {
  const f = fixture(); f.shell.message('Saved in this browser.');
  assert.equal(f.doc.querySelector('#console-messages').textContent, 'Saved in this browser.');
  f.shell.dispose(); f.doc.querySelector('#tab-rules').click(); assert.equal(f.session.tab, 'assets');
  const root = f.state.root; assert.equal(visibleScene(root, new Set()), root);
});
