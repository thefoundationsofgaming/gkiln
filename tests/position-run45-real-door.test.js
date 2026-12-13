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

/** Actual production rows retain frozen inputs but no obsolete rejection verdict. */
async function captureOldSourceDynamics(text) {
  const frozen=JSON.parse(text);
  const {Node}=await import('/src/node.js');
  const {deserializeScene,serializeScene}=await import('/editor/js/project.js');
  const {stepPlay}=await import('/src/play-step.js');
  const {createKeyState}=await import('/src/key-state.js');
  const {listVariables,getVariable}=await import('/src/variables.js');
  const {jointPoints,jointAxis,hingeAngles}=await import('/src/joints.js');
  const {stringifyProjectData:s}=await import('/src/project-json.js');
  const make=name=>new Node(name);
  function poses(root){const out=[];function visit(n){out.push({name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale}});n.children.forEach(visit);}visit(root);return out;}
  function trace(root){
    let keys=createKeyState(),scheduled=0;const frames=[];
    // The adapters expose requests without inventing wall-clock or camera work.
    for(let frame=0;frame<=12;frame++){
      const dt=frame===0?0:1/60;
      keys=stepPlay(root,dt,{first:frame===0,keys,schedule:()=>{scheduled++;},camera:()=>{}});
      frames.push({frame,dt,nodes:poses(root),variables:listVariables(root).map(v=>({name:v.name,value:getVariable(root,v.name)})),joints:(root.joints??[]).map(j=>({record:structuredClone(j),points:jointPoints(root,j),axis:j.kind==='SLIDER'?jointAxis(root,j):null,angles:j.kind==='HINGE'?hingeAngles(root,j):null})),scheduled});
    }
    return frames;
  }
  const rows=[];
  for(const row of frozen.rows){const cases=[];
    for(const entry of row.cases){
      let root,admission;
      // Only an exception from the actual door can classify source rejection.
      try{root=deserializeScene(entry.raw,make);admission={accepted:true};}
      catch(error){admission={accepted:false,error:error.message};}
      if(!admission.accepted)throw new Error('Production source rejected: '+row.surface+': '+admission.error);
      if(!root){cases.push({admission});continue;}
      const initial=poses(root),saved=s(serializeScene(root,JSON.parse(entry.raw).name));
      const expected=entry.expectedCanonicalInitialRuntime.map(n=>({name:n.name,
        position:{x:0,y:0,z:0,...n.position},rotation:{x:0,y:0,z:0,...n.rotation},scale:{x:1,y:1,z:1,...n.scale}}));
      if(s(initial)!==s(expected))throw new Error('Canonical production runtime differs: '+row.surface);
      const loaded=deserializeScene(saved,make);
      if(s(serializeScene(loaded,JSON.parse(entry.raw).name))!==saved)throw new Error('Frozen resave bytes changed: '+row.surface);
      let frames,replay,dynamicError;
      // Runtime exceptions stay visible as runtime gaps, never admission rejects.
      try{frames=trace(root);replay=trace(loaded);}
      catch(error){dynamicError=error.message;}
      cases.push({admission,initial,canonicalInitialMatch:s(initial)===s(expected),frames,replay,...(dynamicError!==undefined&&{dynamicError})});
    }
    rows.push({surface:row.surface,cases,wholeRuntimeAcceptance:false});
  }
  return s({scope:'real-old-source-fixed-Play-pass-diagnostic',wallClockDelivery:false,cameraAdapterExecuted:false,pickingAndDrawOrderProven:false,migrationGateOpen:false,rows});
}


test('Chromium run45 proves fourteen public admission rows',{timeout:120000},async()=>{
  const text=await readFile(new URL('./position-production-expanded.json',import.meta.url),'utf8');
  await withBrowser(async session=>{
    const run=()=>session.browser.evaluate('('+captureOldSourceDynamics.toString()+')('+JSON.stringify(text)+')');
    const first=await run();await session.restart();const second=await run();
    console.log('RUN45_REAL_DOOR_EVIDENCE '+first);
    assert.equal(first,second,'Fresh process repeats every exact production observation byte');
    assert.deepEqual(JSON.parse(first),JSON.parse(second));
    const result=JSON.parse(first);assert.equal(result.rows.length,14);let sources=0;
    for(const row of result.rows){assert.ok(row.cases.length>0);for(const c of row.cases){
      sources++;assert.equal(c.admission.accepted,true);assert.equal(c.canonicalInitialMatch,true);
      assert.equal(c.dynamicError,undefined);assert.equal(c.frames.length,13);assert.equal(c.replay.length,13);
      assert.deepEqual(c.frames,c.replay,'Exact fixed Play save/load, including zero signs');
    }}
    assert.equal(sources,26);
    console.log('RUN45_REAL_DOOR_ROWS '+JSON.stringify(result.rows.map(r=>({surface:r.surface,admitted:r.cases.length,canonicalInitialMatch:r.cases.every(c=>c.canonicalInitialMatch),samples:r.cases.length*13,wholeRuntimeAcceptance:false}))));
    console.log('RUN45_REAL_DOOR_SHA256 '+createHash('sha256').update(first).digest('hex')+' bytes='+first.length);
  });
});
