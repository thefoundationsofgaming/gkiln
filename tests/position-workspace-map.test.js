/**
 * Actual Chromium acceptance for mounted persistence doors. The operating-system
 * browser is a test tool, not an engine dependency. CI must provide Chrome.
 * No substitute DOM, module-cache reset, skipped case or zero tolerance is used.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = resolve(fileURLToPath(new URL('../', import.meta.url)));

/** Serve unchanged repository bytes on one isolated, stable loopback origin. */
async function serveRepository() {
  const server = createServer(async (request, response) => {
    try {
      let pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (pathname.endsWith('/')) pathname += 'index.html';
      const path = resolve(repository, '.' + pathname);
      if (!path.startsWith(repository + sep) && path !== repository) {
        response.writeHead(403).end(); return;
      }
      const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
      const bytes = await readFile(path);
      response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(bytes);
    } catch { response.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return { origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}

/** Resolve the installed browser explicitly; a missing browser is a failure. */
async function chromeExecutable() {
  for (const path of [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/opt/google/chrome/chrome'].filter(Boolean)) {
    try { await access(path); return path; } catch { /* Try the next installed executable. */ }
  }
  throw new Error('Mounted acceptance requires installed Chromium; set CHROME_PATH.');
}

/** Use the browser's own DevTools socket with Node built-ins only. */
async function launchBrowser(profile) {
  const child = spawn(await chromeExecutable(), ['--headless=new', '--disable-popup-blocking', '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const exited = once(child, 'exit');
  let output = '';
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Chrome did not expose DevTools: ' + output)); }, 20000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', () => { clearTimeout(timer); reject(new Error('Chrome exited before DevTools: ' + output)); });
    child.stderr.on('data', chunk => {
      output += chunk;
      const found = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (found) { clearTimeout(timer); resolve(found[1]); }
    });
  });
  const endpointURL = new URL(endpoint);
  const target = await (await fetch('http://' + endpointURL.host + '/json/new?about:blank', { method: 'PUT' })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await once(socket, 'open');
  let serial = 0; const pending = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data), entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id); clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
    else entry.resolve(message.result);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++serial, timer = setTimeout(() => { pending.delete(id); reject(new Error('DevTools timed out: ' + method)); }, 20000);
      pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const value = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert.equal(value.exceptionDetails, undefined, JSON.stringify(value.exceptionDetails));
    return value.result.value;
  }
  return { pid: child.pid, evaluate, send,
    async open(url, ready = 'globalThis.gkilnCreation') {
      await send('Page.enable');await send('Page.bringToFront');
      const loaded = new Promise((resolve, reject) => {
        const timer = setTimeout(() => { socket.removeEventListener('message', listen); reject(new Error('Editor document did not load')); }, 20000);
        function listen(event) { if (JSON.parse(event.data).method === 'Page.loadEventFired') { clearTimeout(timer); socket.removeEventListener('message', listen); resolve(); } }
        socket.addEventListener('message', listen);
      });
      await send('Page.navigate', { url }); await loaded;
      assert.equal(await evaluate('(async()=>{for(let i=0;i<300;i++){if('+ready+')return true;await new Promise(r=>setTimeout(r,50));}return false;})()'), true, 'Actual page entry point mounted');
    },
    async close() {
      // A wedged DevTools target must not leave an OS process holding the profile.
      // Forced cleanup is observable as failure, never a passing restart proof.
      let forced = false;
      const timer = setTimeout(() => { forced = true; child.kill('SIGKILL'); }, 5000);
      try {
        if (child.exitCode === null && child.signalCode === null) {
          // Browser.close may end its transport before acknowledging the request.
          // Process exit, not that optional acknowledgement, certifies shutdown.
          void send('Browser.close').catch(() => {});
          await exited;
        }
      } finally {
        clearTimeout(timer); socket.close();
        for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error('Browser closed')); }
        pending.clear();
      }
      assert.equal(forced, false, 'Chromium must terminate gracefully before profile reuse');
    }
  };
}

/** Keep the same origin and on-disk profile across genuine process launches. */
async function withBrowser(run) {
  const server = await serveRepository(), profile = await mkdtemp(resolve(tmpdir(), 'gkiln-mounted-'));
  let browser;
  const session = { origin: server.origin, get browser() { return browser; },
    async start() { browser = await launchBrowser(profile); await browser.open(server.origin + '/editor/'); return browser; },
    async restart() { const pid = browser.pid; await browser.close(); await this.start(); assert.notEqual(browser.pid, pid, 'A different OS browser process restored the profile'); }
  };
  try { await session.start(); await run(session); }
  catch (error) { console.error('Mounted browser failure:', error.stack); throw error; }
  finally {
    try { if (browser) await browser.close(); }
    finally { await server.close(); await rm(profile, { recursive: true, force: true }); }
  }
}

/**
 * Measure mounted startup against detached basis admission without migration.
 * Only disposable Chromium profiles receive source bytes; no standing data edits.
 */
test('Chromium maps old and native workspace startup persistence',{timeout:120000},async()=>{
  const frozen=await readFile(new URL('./z-core-baseline.test.js',import.meta.url),'utf8');
  const original=JSON.parse(frozen.match(/const original = (".*");/)[1]);
  assert.equal(original.length,1473);
  assert.equal(createHash('sha256').update(original).digest('hex'),'beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c');
  await withBrowser(async session=>{
    const prepare=async function(raw){
      const {Node}=await import('/src/node.js');
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData:s}=await import('/src/project-json.js');
      const {toZUpTransform,toZUpBehavior}=await import('/src/z-up-authored.js');
      const make=name=>{const n=new Node(name);n.id=name;return n;};
      const poses=root=>{const out=[];function visit(n){out.push({name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale}});n.children.forEach(visit);}visit(root);return out;};
      const name='Oriented collision proof',old=deserializeScene(raw,make),oldSaved=s(serializeScene(old,name)),oldResaved=s(serializeScene(deserializeScene(oldSaved,make),name));
      const native=deserializeScene(raw,make);function admit(n){Object.assign(n.transform,toZUpTransform(n.transform));n.behaviors=Object.fromEntries(Object.entries(n.behaviors??{}).map(([k,v])=>[k,toZUpBehavior(v)]));n.children.forEach(admit);}admit(native);
      const saved=s(serializeScene(native,name)),resaved=s(serializeScene(deserializeScene(saved,make),name));
      if(oldSaved!==oldResaved||saved!==resaved)throw new Error('Workspace save/resave changed bytes');
      return s({old:{raw,saved:oldSaved,resaved:oldResaved,before:poses(old)},canonical:{raw:saved,saved,resaved,before:poses(native)}});
    };
    const prepared=await session.browser.evaluate('('+prepare.toString()+')('+JSON.stringify(original)+')');
    const envelopes=JSON.parse(prepared);
    async function mounted(raw){
      await session.browser.evaluate('localStorage.setItem("gkiln.workspace",'+JSON.stringify(raw)+')');
      await session.restart();
      const read=()=>session.browser.evaluate('(async()=>{const {stringifyProjectData:s}=await import("/src/project-json.js");const p=gkilnCreation.inspect().project,nodes=[];function visit(n){nodes.push({name:n.name,position:n.position,rotation:n.rotation,scale:n.scale});n.children.forEach(visit);}visit(p.world);return s({publishedSchema:p.schemaVersion,nodes,childCount:p.world.children.length,stored:localStorage.getItem("gkiln.workspace")});})()');
      const first=await read();await session.restart();const second=await read();
      assert.equal(first,second,'Fresh process retains exact mounted startup poses and storage');
      const result=JSON.parse(first);assert.equal(result.childCount,3,'Existing workspace acquires no floor');assert.equal(result.stored,raw,'Startup leaves raw source immutable');return first;
    }
    const old=await mounted(original),canonical=await mounted(envelopes.canonical.raw);
    // Compare losslessly in Chromium, not through JSON argument re-encoding.
    const result=await session.browser.evaluate('(async()=>{const {stringifyProjectData:s}=await import("/src/project-json.js");const e=JSON.parse('+JSON.stringify(prepared)+'),o=JSON.parse('+JSON.stringify(old)+'),c=JSON.parse('+JSON.stringify(canonical)+');if(s(c.nodes)!==s(e.canonical.before))throw new Error("Native mounted startup does not match admitted poses");return s({surface:"workspace-startup",sourceChart:"authored-XY-old-depth",canonicalChart:"canonical-XZ-negative-Y-depth",admission:"explicit-disposable-basis-not-production-migration",productionMigration:false,old:{...e.old,runtime:o},canonical:{...e.canonical,runtime:c},canonicalRuntimeMatch:s(o.nodes)===s(c.nodes),nativeStartupMatch:true});})()');
    const expected=await readFile(new URL('./position-canonical-workspace.json',import.meta.url),'utf8');
    assert.equal(result+'\n',expected,'Every mounted workspace envelope and pose byte matches the observed golden');
    assert.deepEqual(JSON.parse(result),JSON.parse(expected),'Every mounted pose numeric leaf retains both zero signs');
    console.log('WORKSPACE_MAP_MATCH '+expected.length+' bytes; nativeStartupMatch true; old-source canonicalRuntimeMatch false');
  });
});
