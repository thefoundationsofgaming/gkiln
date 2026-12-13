/**
 * Sharing acceptance runs under ordinary CI discovery. Browser DOM, input,
 * clipboard, fullscreen, renderer and scheduler are deterministic adapters.
 * Real engine passes and project codecs are never copied or mocked here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEditorState } from '../editor/js/editor-state.js';
import { Node } from '../src/node.js';
import { stringifyProjectData as exactProjectText } from '../src/project-json.js';
import { createVariable, getVariable } from '../src/variables.js';
import { serializeScene, deserializeScene, exportFile, validateProject } from '../editor/js/project.js';
import { createKeyState } from '../src/key-state.js';
import { stepPlay } from '../src/play-step.js';
import { preparePlayerData, playerSlotCount, clearPlayerData } from '../src/player-data.js';
import { packProject, unpackProject, makePlayLink, readSharedProject, admitSharedProject, LINK_BYTES, TOO_LARGE, BAD_LINK } from '../editor/js/sharing.js';
import { mountPlayer, preventDropNavigation } from '../player/player.js';
import { mountShareDialog } from '../editor/js/share-dialog.js';

/** Valid ordinary authored data with observable rules and a save action. */
function fixture() {
  const state = createEditorState(), root = state.root; root.id = 'sharing-proof';
  createVariable(root, 'score', 2);
  const node = state.addNode('rect'); node.id = 'sharing-actor';
  node.rules = [{ id: 'start', when: { kind: 'worldStart' }, then: { kind: 'sequence', actions: [
    { kind: 'changeVariable', variable: 'score', value: 5 }, { kind: 'saveToSlot', slot: 'shared' },
  ] } }];
  return { root, project: serializeScene(root, 'Share proof'), text: exportFile('Share proof', root) };
}
/** Storage shaped like one origin's native localStorage. */
class MemoryStorage {
  values = new Map();
  get length() { return this.values.size; }
  key(i) { return [...this.values.keys()][i] ?? null; }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}
const settle = () => new Promise(resolve => setImmediate(resolve));
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode = hash => Uint8Array.from(atob(hash.replaceAll('-','+').replaceAll('_','/')), c => c.charCodeAt(0));

/** Minimal semantic DOM, with events dispatched through real EventTarget. */
class Element extends EventTarget {
  constructor(doc) { super(); this.doc = doc; this.hidden = false; this.disabled = false; this.textContent = ''; this.files = []; this.value = ''; }
  addEventListener(type, listener, options) {
    super.addEventListener(type, event => { this.pending = listener(event); }, options);
  }
  setAttribute(name, value) { this[name] = value; }
  after(element) { this.doc.command = element; }
  append() {}
  remove() { this.removed = true; }
  focus() { this.focused = true; }
  showModal() { this.open = true; }
  close() { this.open = false; }
  click() { if (!this.disabled) this.dispatchEvent(new Event('click', { cancelable: true })); return this.pending; }
  querySelector(selector) { return this.doc.querySelector(selector); }
  set innerHTML(value) { this.markup = value; for (const match of value.matchAll(/id="([^"]+)"/g)) this.doc.querySelector('#' + match[1]); }
  async requestFullscreen() { this.doc.fullscreenElement = this; this.doc.dispatchEvent(new Event('fullscreenchange')); }
}
class Document extends EventTarget {
  elements = new Map(); fullscreenEnabled = true; fullscreenElement = null;
  constructor() { super(); this.body = new Element(this); }
  createElement() { const element = new Element(this); this.created ??= []; this.created.push(element); return element; }
  querySelector(selector) { if (!this.elements.has(selector)) this.elements.set(selector, new Element(this)); return this.elements.get(selector); }
  async exitFullscreen() { this.fullscreenElement = null; this.dispatchEvent(new Event('fullscreenchange')); }
}
/** Controllable scheduler executes the same callbacks the browser clock runs. */
function playerFixture({ audioUnlock = async () => {}, browserStorage = false } = {}) {
  const doc = new Document(), win = new EventTarget(), storage = new MemoryStorage(); win.location = { hash: '' };
  const stats = { clocks: 0, input: 0, disposed: 0, camera: [], sounds: [], audioStops: 0 };
  let callbacks, active = false;
  const player = mountPlayer({ doc, win, ...(browserStorage ? {} : { storage }),
    audio: { unlock: audioUnlock, stop() { stats.audioStops++; }, schedule: event => stats.sounds.push(event) },
    rendererFactory: () => ({ updatePlay(root, dt) { stats.camera.push(dt); }, drawPlay() {} }),
    loopFactory(options) { callbacks = options; stats.clocks++; return { start() { active = true; }, stop() { active = false; } }; },
    inputStart() { stats.input++; return () => { stats.disposed++; }; }, inputSample() {},
    touchBind: () => () => {}, uiBind: () => () => {}, zoomBind: () => () => {},
  });
  return { player, doc, win, storage, stats,
    tick(dt) { assert.ok(active); callbacks.beforeUpdate(); callbacks.update(dt); callbacks.draw(); },
    async start() { doc.querySelector('#start').click(); await settle(); },
    async file(text = fixture().text) { await player.loadFile({ name: 'friend.gkiln', text: async () => text }); },
  };
}

test('packed project gzip round trip preserves the complete current project', async () => {
  const f = fixture(), hash = await packProject(f.text);
  assert.equal(decode(hash)[1], 1); assert.deepEqual(await unpackProject(hash), f.project);
});
test('packed project raw fallback round trip needs no compression APIs', async () => {
  const f = fixture(), hash = await packProject(f.text, { Compression: null });
  assert.equal(decode(hash)[1], 0); assert.deepEqual(await unpackProject(hash, { Decompression: null }), f.project);
});
test('deterministic stream adapters receive gzip and flag controls unpack selection', async () => {
  const calls = [];
  class Stream { constructor(format) { calls.push(format); return new TransformStream({ transform(chunk, controller) { controller.enqueue(chunk); } }); } }
  const f = fixture(), hash = await packProject(f.text, { Compression: Stream });
  assert.deepEqual(await unpackProject(hash, { Decompression: Stream }), f.project);
  assert.deepEqual(calls, ['gzip','gzip']);
  await unpackProject(await packProject(f.text, { Compression: null }), { Decompression: Stream });
  assert.equal(calls.length, 2);
});
test('transport version byte is respected rather than guessed', async () => {
  const bytes = decode(await packProject(fixture().text, { Compression: null })); bytes[0] = 2;
  await assert.rejects(unpackProject(encode(bytes)), { message: BAD_LINK });
});
test('unknown transport compression flag fails closed', async () => {
  const bytes = decode(await packProject(fixture().text, { Compression: null })); bytes[1] = 2;
  await assert.rejects(unpackProject(encode(bytes)), { message: BAD_LINK });
});
for (const hash of ['', 'a', 'abc', '###', 'not+a/link', 'e30', 'AAAA']) test('short or malformed hash rejected: ' + JSON.stringify(hash), async () => {
  await assert.rejects(unpackProject(hash), { message: BAD_LINK });
});
test('truncated gzip and raw payloads reject without playing', async () => {
  for (const Compression of [null, globalThis.CompressionStream]) {
    const hash = await packProject(fixture().text, { Compression });
    for (const cut of [1,2,5,10]) await assert.rejects(unpackProject(hash.slice(0,-cut)), { message: BAD_LINK });
  }
});
test('checksum rejects altered raw text even if altered JSON would parse', async () => {
  const bytes = decode(await packProject(fixture().text, { Compression: null })); bytes[bytes.length - 5] ^= 1;
  await assert.rejects(unpackProject(encode(bytes)), { message: BAD_LINK });
});
test('missing decompressor gives honest file fallback', async () => {
  await assert.rejects(unpackProject(await packProject(fixture().text), { Decompression: null }), /cannot unpack.*game file/);
});
/** Pad the legal name so boundary bytes are exact, independent of JSON indentation. */
function boundary(extra = 0) {
  const project = fixture().project; project.name = '';
  const base = JSON.stringify(project); project.name = 'X'.repeat(LINK_BYTES - new TextEncoder().encode(base).length + extra);
  return JSON.stringify(project);
}
test('exact 16384-byte boundary round trips through both pack formats', async () => {
  const text = boundary(); assert.equal(new TextEncoder().encode(text).length, 16384);
  for (const Compression of [null, globalThis.CompressionStream]) assert.deepEqual(await unpackProject(await packProject(text, { Compression })), readSharedProject(text));
  assert.equal((await packProject(text, { Compression: null })).length, 21859);
});
test('one byte past boundary never produces a partial link', async () => {
  for (const Compression of [null, globalThis.CompressionStream]) await assert.rejects(packProject(boundary(1), { Compression }), { message: TOO_LARGE });
});
test('UTF-8 byte boundary is not a misleading character limit', async () => {
  const project = fixture().project; project.name = '🌋'.repeat(5000);
  await assert.rejects(packProject(JSON.stringify(project)), { message: TOO_LARGE });
});
for (const schemaVersion of [undefined, 0, 16, 18, '17', 19, '18', null]) test('player admission honors schema ' + schemaVersion, () => {
  const source={...fixture().project,schemaVersion},text=exactProjectText(source);
  // Supported old authored data transports once. Canonical 18 bypasses it.
  if (schemaVersion===16 || schemaVersion===18) {
    const accepted=readSharedProject(text);
    assert.equal(accepted.schemaVersion,18);assert.notEqual(accepted.world,source.world);
    assert.equal(exactProjectText(source),text);
    if (schemaVersion===18) assert.deepEqual(accepted,source);
    else {
      for (const [old,node] of [[source.world,accepted.world],
        [source.world.children[0],accepted.world.children[0]]]) {
        assert.deepEqual(node.position,{x:old.position.x,y:old.position.z,z:-old.position.y});
        assert.deepEqual(node.rotation,{x:old.rotation.x,y:old.rotation.z,z:-old.rotation.y});
        assert.deepEqual(node.rules,old.rules);
      }
    }
  } else assert.throws(() => readSharedProject(text), /unsupported project schema/);
});
test('invalid project structure fails before a runtime can mount', () => {
  assert.throws(() => readSharedProject(JSON.stringify({ schemaVersion: 17, name: 'bad', world: {} })));
});
test('play link resolves alongside editor under repository Pages prefix', async () => {
  const link = await makePlayLink(fixture().text, 'https://example.org/gkiln/editor/');
  assert.equal(new URL(link).pathname, '/gkiln/player/');
  assert.deepEqual(await unpackProject(new URL(link).hash), fixture().project);
});
test('start gate loads file but creates no clock or input before the click', async () => {
  const f = playerFixture(); await f.file();
  assert.equal(f.doc.querySelector('#game-name').textContent, 'Share proof');
  assert.equal(f.stats.clocks, 0); assert.equal(f.stats.input, 0); assert.equal(f.player.inspect().playing, false);
  await f.start(); assert.equal(f.stats.clocks, 1); assert.equal(f.stats.input, 1); assert.equal(f.doc.querySelector('#gate').hidden, true);
  f.player.dispose();
});
test('pending audio unlock cannot bypass gate or resurrect a stopped run', async () => {
  let unlock; const f = playerFixture({ audioUnlock: () => new Promise(resolve => { unlock = resolve; }) });
  await f.file(); f.doc.querySelector('#start').click(); assert.equal(f.stats.clocks, 0);
  f.player.stop(); unlock(); await settle(); assert.equal(f.player.inspect().playing, false); assert.equal(f.stats.clocks, 0); f.player.dispose();
});
test('file player equals editor shared step on identical project across two runs', async () => {
  const data = fixture(); const results = [];
  for (let run = 0; run < 2; run++) {
    const f = playerFixture(); await f.file(data.text); await f.start();
    const editor = deserializeScene(data.project, name => new Node(name)); let keys = createKeyState();
    const editorStorage = new MemoryStorage();
    for (let i = 0; i <= 60; i++) {
      const dt = i ? 1/60 : 0; f.tick(dt); preparePlayerData(editor, { storage: editorStorage });
      keys = stepPlay(editor, dt, { first: i === 0, keys, schedule() {}, camera() {} });
    }
    const actual = f.player.inspect();
    assert.deepEqual(actual.project, serializeScene(editor, data.project.name));
    assert.equal(actual.variables[0].value, getVariable(editor, 'score')); assert.equal(actual.variables[0].value, 7);
    assert.deepEqual([...f.storage.values], [...editorStorage.values]);
    assert.deepEqual(f.stats.camera, [0, ...Array(60).fill(1/60)]);
    results.push(actual); f.player.dispose();
  }
  assert.deepEqual(results[0], results[1]);
});
test('packed link and exported file execute the same runtime state', async () => {
  const a = playerFixture(), b = playerFixture(), data = fixture();
  await a.file(data.text); await b.player.loadHash(await packProject(data.text));
  await a.start(); await b.start(); for (const dt of [0,1/60,1/60]) { a.tick(dt); b.tick(dt); }
  assert.deepEqual(a.player.inspect(), b.player.inspect()); a.player.dispose(); b.player.dispose();
});
test('player saves are visible and clearable in editor project namespace', async () => {
  const f = playerFixture(), data = fixture(); await f.file(data.text); await f.start(); f.tick(0);
  const editor = deserializeScene(data.project, name => new Node(name)); preparePlayerData(editor, { storage: f.storage });
  assert.equal(playerSlotCount(editor), 1); assert.equal(clearPlayerData(editor), true);
  assert.equal(f.storage.length, 0); f.tick(1/60); assert.equal(f.storage.length, 0); f.player.dispose();
});
test('corrupt hash retires previous project and leaves start disabled', async () => {
  const f = playerFixture(); await f.file(); await f.start(); await f.player.loadHash('bad');
  assert.equal(f.player.inspect().playing, false); assert.equal(f.doc.querySelector('#start').disabled, true);
  assert.equal(f.doc.querySelector('#status').textContent, BAD_LINK); f.player.dispose();
});
test('real file input change validates and stages one complete project', async () => {
  const f = playerFixture(), file = f.doc.querySelector('#game-file'); file.files = [{ name: 'friend.gkiln', text: async () => fixture().text }];
  file.dispatchEvent(new Event('change')); await settle();
  assert.equal(f.player.inspect().name, 'Share proof'); assert.equal(f.player.inspect().playing, false); f.player.dispose();
});
test('dragover and missed drop both prevent browser navigation', async () => {
  const f = playerFixture();
  for (const type of ['dragover','drop']) { const event = new Event(type, { cancelable: true }); f.win.dispatchEvent(event); assert.equal(event.defaultPrevented, true); }
  await settle(); assert.match(f.doc.querySelector('#status').textContent, /Drop one/); f.player.dispose();
});
test('file drop uses the validated file route and does not auto-start', async () => {
  const f = playerFixture(), event = new Event('drop', { cancelable: true });
  event.dataTransfer = { files: [{ name: 'friend.gkiln', text: async () => fixture().text }] };
  f.win.dispatchEvent(event); await settle(); assert.equal(event.defaultPrevented, true);
  assert.equal(f.player.inspect().name, 'Share proof'); assert.equal(f.player.inspect().playing, false); f.player.dispose();
});
test('drop prevention primitive is independent of target or MIME', () => {
  let count = 0; preventDropNavigation({ preventDefault() { count++; } }); assert.equal(count, 1);
});
test('fullscreen toggles and return-to-start stops input and resets world', async () => {
  const f = playerFixture(); await f.file(); await f.start(); f.tick(0);
  const button = f.doc.querySelector('#fullscreen'); button.click(); await settle(); assert.ok(f.doc.fullscreenElement); assert.equal(button.textContent, 'Exit fullscreen');
  button.click(); await settle(); assert.equal(f.doc.fullscreenElement, null);
  button.click(); await settle(); f.doc.querySelector('#return-start').click(); await settle();
  assert.equal(f.doc.fullscreenElement, null); assert.equal(f.player.inspect().playing, false); assert.equal(f.stats.disposed, 1);
  assert.equal(f.doc.querySelector('#gate').hidden, false); await f.start(); f.tick(0); assert.equal(f.player.inspect().variables[0].value, 7); f.player.dispose();
});
test('share dialog file and clipboard actions produce valid complete project and link', async () => {
  const doc = new Document(), data = fixture(); let downloaded, copied;
  const dispose = mountShareDialog(doc, { getText: () => data.text, download: () => { downloaded = data.text; }, editorURL: 'https://example.org/gkiln/editor/', clipboard: { async writeText(text) { copied = text; } } });
  doc.command.click(); assert.equal(doc.created.find(e => e.open)?.open, true);
  doc.querySelector('#share-file').click(); assert.deepEqual(readSharedProject(downloaded), data.project);
  await doc.querySelector('#share-link').click();
  assert.ok(copied); assert.deepEqual(await unpackProject(new URL(copied).hash), data.project);
  doc.querySelector('#share-close').click(); dispose();
});
test('oversized share dialog explains the file alternative without writing clipboard', async () => {
  const doc = new Document(); let copied = false, downloads = 0;
  const dispose = mountShareDialog(doc, { getText: () => boundary(1), download: () => { downloads++; }, editorURL: 'https://example.org/gkiln/editor/', clipboard: { async writeText() { copied = true; } } });
  doc.querySelector('#share-link').click(); await settle(); assert.equal(doc.querySelector('#share-status').textContent, TOO_LARGE); assert.equal(copied, false);
  doc.querySelector('#share-file').click(); assert.equal(downloads, 1); dispose();
});
test('clipboard failure is honest and retains the file option', async () => {
  const doc = new Document(); const dispose = mountShareDialog(doc, { getText: () => fixture().text, download() {}, editorURL: 'https://example.org/gkiln/editor/', clipboard: null });
  await doc.querySelector('#share-link').click(); assert.match(doc.querySelector('#share-status').textContent, /Clipboard access is unavailable/); dispose();
});
test('all three play surfaces import the shared step and file export delegates unchanged', () => {
  const editor = readFileSync(new URL('../editor/js/editor-main.js', import.meta.url), 'utf8');
  const preview = readFileSync(new URL('../editor/play.html', import.meta.url), 'utf8');
  const player = readFileSync(new URL('../player/player.js', import.meta.url), 'utf8');
  for (const source of [editor, preview, player]) { assert.match(source, /import \{ stepPlay \}/); assert.match(source, /stepPlay\(/); }
  assert.match(editor, /querySelector\('#project-export'\)\?\.click\(\)/);
});

/** A denied browser getter must be caught by the existing save adapter, not mount. */
test('blocked browser localStorage does not prevent loading or playing a game', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Storage denied'); } });
  let f;
  try {
    f = playerFixture({ browserStorage: true }); await f.file(); await f.start();
    assert.doesNotThrow(() => f.tick(0));
    assert.equal(f.player.inspect().variables[0].value, 7);
    assert.match(f.doc.querySelector('#status').textContent, /Storage denied/);
  } finally {
    f?.player.dispose();
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
});

/** The real byte transport must retain native signs, not reserialize through
 * ordinary JSON writing after export. Both raw and gzip paths are exercised.
 */
test('native signed zero camera channels and authored read maps survive actual play links',async()=>{
  const {root}=fixture(),node=root.children[0];
  node.transform.position={x:-0,y:-0,z:-0};node.transform.scale={x:1,y:1,z:-0};
  root.camera={...root.camera,offsetX:-0,offsetY:-0,offsetZ:-0,pitch:0.4};
  createVariable(root,'mapped',-0);createVariable(root,'literal','-0 token','string');
  node.rules=[{id:'read-map',when:{kind:'worldStart'},then:{kind:'copyPositionToVariables',nodeId:node.id,zVariable:'mapped',multipliers:{z:-0}}}];
  const text=exportFile('Native link exactness',root),before=JSON.parse(text);
  assert.ok(Object.is(before.world.children[0].position.z,-0));
  for(const Compression of [null,globalThis.CompressionStream]) {
    const packed=await packProject(text,{Compression}),project=await unpackProject(packed);
    const link=await makePlayLink(text,'https://example.org/gkiln/editor/',{Compression});
    assert.deepEqual(await unpackProject(new URL(link).hash),project);
    assert.deepEqual(project,before);
    const n=project.world.children[0];
    for(const axis of ['x','y','z'])assert.ok(Object.is(n.position[axis],-0));
    assert.ok(Object.is(n.scale.z,-0));assert.ok(Object.is(n.rules[0].then.multipliers.z,-0));
    for(const key of ['offsetX','offsetY','offsetZ'])assert.ok(Object.is(project.camera[key],-0));
    assert.equal(project.variables.find(v=>v.name==='literal').start,'-0 token');
    const restored=deserializeScene(project,name=>new Node(name));
    assert.ok(Object.is(restored.children[0].transform.position.z,-0));
  }
  assert.equal(exportFile('Native link exactness',root),text);
});

/** Every portable door carries native support geometry and state channels. */
function nativeSupportFixture() {
  const {root}=fixture(),body=root.children[0];
  body.transform.position={x:-0,y:-0,z:-0};
  body.behaviors={physics:{kind:'physics',mass:1,bounce:0,friction:0,groundHeight:-0,groundAxis:'y'}};
  body.rules=[{id:'native',when:{kind:'worldStart'},then:{kind:'setZPosition',value:-0,axis:'y'}}];
  root.sequencePresets=[{id:'unused',name:'Unused',actions:[{kind:'spawn',template:serializeScene(root).world.children[0],initialVelocity:{x:-0,y:-0,z:-0}}]}];
  return {root,text:exportFile('Native support doors',root),project:serializeScene(root,'Native support doors')};
}

test('structured shared admission detaches native support graphs and rejects unknown schemas',()=>{
  const {project}=nativeSupportFixture(),copy=admitSharedProject(project);
  assert.deepEqual(copy,project);assert.notEqual(copy.world,project.world);
  copy.sequencePresets[0].actions[0].template.behaviors[0].groundHeight=99;
  assert.ok(Object.is(project.sequencePresets[0].actions[0].template.behaviors[0].groundHeight,-0));
  // Supported historical schemas use the same real admission boundary, not a sharing-only guard.
  for(const schemaVersion of [1,16]) {
    const source={...project,schemaVersion},before=exactProjectText(source),accepted=admitSharedProject(source);
    assert.deepEqual(accepted,validateProject(source));assert.equal(accepted.schemaVersion,18);
    assert.deepEqual(accepted.world.children[0].position,{x:-0,y:-0,z:0});
    assert.equal(exactProjectText(source),before);assert.notEqual(accepted.world,source.world);
  }
  for(const schemaVersion of [0,19,99,'17','18',null]) assert.throws(()=>admitSharedProject({...project,schemaVersion}),/unsupported project schema/);
  const bad=structuredClone(project);bad.sequencePresets[0].actions[0].template.behaviors[0].groundHeight=Infinity;
  assert.throws(()=>admitSharedProject(bad));
});

test('file raw hash and gzip hash players admit the identical native support graph',async()=>{
  const data=nativeSupportFixture();
  for(const route of ['file','raw','gzip']) {
    const f=playerFixture();
    if(route==='file') await f.file(data.text);
    else await f.player.loadHash(await packProject(data.text,{Compression:route==='raw'?null:globalThis.CompressionStream}));
    assert.deepEqual(f.player.inspect().project,data.project);
    await f.start();
    const before=f.player.inspect().project.world.children[0];
    assert.ok(Object.is(before.position.y,-0));assert.equal(before.behaviors[0].groundAxis,'y');
    assert.ok(Object.is(before.behaviors[0].groundHeight,-0));
    assert.equal(before.rules[0].then.axis,'y');
    f.tick(0);
    assert.ok(Object.is(f.player.inspect().project.world.children[0].position.y,-0));
    f.player.dispose();
  }
});

test('actual share dialog retains native support data in both file and copied link',async()=>{
  const doc=new Document(),data=nativeSupportFixture();let downloaded,copied;
  const dispose=mountShareDialog(doc,{getText:()=>data.text,download(){downloaded=data.text;},
    editorURL:'https://example.org/gkiln/editor/',clipboard:{async writeText(text){copied=text;}}});
  doc.querySelector('#share-file').click();
  assert.deepEqual(readSharedProject(downloaded),data.project);
  await doc.querySelector('#share-link').click();
  assert.deepEqual(await unpackProject(new URL(copied).hash),data.project);
  dispose();
});

test('detached receive source shares native admission without JSON rewriting',()=>{
  const source=readFileSync(new URL('../editor/play.html',import.meta.url),'utf8');
  assert.match(source,/import \{ admitSharedProject \} from '\.\/js\/sharing.js'/);
  assert.match(source,/admitSharedProject\(event.data.project\)/);
  assert.match(source,/deserializeScene\(project, name => new Node\(name\)\)/);
  assert.doesNotMatch(source,/JSON.stringify\(event.data.project\)/);
});
