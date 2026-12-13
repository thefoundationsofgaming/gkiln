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
 * Persist animation and position-read requests as an independently admitted old
 * rule graph, then observe native canonical save/reload and actual frame passes.
 * Detached basis admission is labeled and never presented as production migration.
 */
async function captureAnimation(inputText) {
  const input=JSON.parse(inputText);
  const {Node}=await import('/src/node.js');
  const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
  const {validateSchema17Project}=await import('/src/schema17-project-codec.js');
  const {stringifyProjectData:s}=await import('/src/project-json.js');
  const {toZUpTransform,toZUpBehavior,toZUpClips,toZUpAuthoredAction}=await import('/src/z-up-authored.js');
  const {getVariable}=await import('/src/variables.js');
  const {animationState}=await import('/src/animation.js');
  const {stepPlay}=await import('/src/play-step.js');
  const {createKeyState}=await import('/src/key-state.js');
  const make=name=>{const n=new Node(name);n.id=name;return n;};
  const source=JSON.parse(input.animationVariables.raw),actor=source.world.children[0];
  actor.rules=[{id:'authored-animation',when:{kind:'worldStart'},then:{kind:'playAnimation',clip:'Measured'}},{id:'authored-read',when:{kind:'every',seconds:1/60},then:structuredClone(input.animationVariables.request)}];
  validateSchema17Project(source);const raw=s(source),name=source.name;
  function frames(root){let keys=createKeyState();const out=[];for(let frame=0;frame<=75;frame++){
    const dt=frame===0?0:1/60;keys=stepPlay(root,dt,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});
    const n=root.children[0];out.push({frame,dt,position:{...n.transform.position},animation:animationState(n),variables:{x:getVariable(root,'observedX'),y:getVariable(root,'observedY')}});
  }return out;}
  let production;
  try{const old=deserializeScene(raw,make),saved=s(serializeScene(old,name)),loaded=deserializeScene(saved,make),resaved=s(serializeScene(loaded,name));if(saved!==resaved)throw new Error('Old animation resave changed');production={accepted:true,saved,resaved,runtime:frames(loaded)};}
  catch(error){production={accepted:false,error:error.message};}
  // Decode the unchanged admitted base before attaching the explicitly remapped graph.
  const canonical=deserializeScene(input.animationVariables.raw,make);
  function admit(n){Object.assign(n.transform,toZUpTransform(n.transform));n.behaviors=Object.fromEntries(Object.entries(n.behaviors??{}).map(([k,v])=>[k,toZUpBehavior(v)]));n.children.forEach(admit);}
  admit(canonical);canonical.clips=toZUpClips(source.clips);
  canonical.children[0].rules=actor.rules.map(r=>({...structuredClone(r),then:toZUpAuthoredAction(r.then)}));
  const saved=s(serializeScene(canonical,name)),loaded=deserializeScene(saved,make),resaved=s(serializeScene(loaded,name));
  if(saved!==resaved)throw new Error('Canonical authored animation resave changed');
  const before=frames(canonical),runtime=frames(loaded);
  if(s(before)!==s(runtime))throw new Error('Canonical animation frame bytes changed on reload');
  if(!runtime.some(f=>f.animation?.name==='Measured')||!runtime.some(f=>f.position.z!==runtime[0].position.z)||!runtime.some(f=>f.variables.y!==runtime[0].variables.y))throw new Error('Authored animation or variable read did not execute');
  return s({surface:'animation-variables',sourceChart:'authored-XY-old-depth',canonicalChart:'canonical-XZ-negative-Y-depth',admission:'explicit-disposable-basis-not-production-migration',productionMigration:false,old:{raw,...production},canonical:{saved,resaved,before,runtime},canonicalRuntimeMatch:production.accepted&&s(production.runtime)===s(runtime)});
}

/** Exact text crosses the browser boundary; fresh processes repeat every leaf. */
test('Chromium measures persisted authored animation and variable graph',{timeout:120000},async()=>{
  const input=await readFile(new URL('./position-systems-before.json',import.meta.url),'utf8');
  await withBrowser(async session=>{
    const run=()=>session.browser.evaluate('('+captureAnimation.toString()+')('+JSON.stringify(input)+')');
    const first=await run();await session.restart();const second=await run();
    assert.equal(first,second,'Fresh processes retain all authored animation graph bytes');
    assert.deepEqual(JSON.parse(first),JSON.parse(second),'Animation and variable numeric leaves retain signed zero');
    const expected=await readFile(new URL('./position-canonical-animation.json',import.meta.url),'utf8');
    assert.equal(first+'\n',expected,'Every authored animation envelope and frame byte matches the golden');
    assert.deepEqual(JSON.parse(first),JSON.parse(expected),'Every authored variable and animation zero sign is retained');
    console.log('ANIMATION_MAP_MATCH '+expected.length+' bytes; production migration remains open');
  });
});
