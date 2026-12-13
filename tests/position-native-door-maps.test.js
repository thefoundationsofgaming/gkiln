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
 * Compare old authored admission with separate native persistence controls.
 * Native sources are not claimed to be transported versions of old projects.
 * Runtime traces and every persistence byte remain frozen independently.
 */
async function captureDoors(input) {
  const {Node}=await import('/src/node.js');
  const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
  const {stringifyProjectData:s}=await import('/src/project-json.js');
  const {stepPlay}=await import('/src/play-step.js');
  const {createKeyState}=await import('/src/key-state.js');
  const {jointPoints,jointAxis,hingeAngles}=await import('/src/joints.js');
  const {getVariable}=await import('/src/variables.js');
  const make=name=>{const n=new Node(name);n.id=name;return n;};
  const pose=n=>({id:n.id,name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale},behaviors:structuredClone(n.behaviors??{})});
  const initial=root=>{const nodes=[];function visit(n){nodes.push({id:n.id,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale}});n.children.forEach(visit);}visit(root);return nodes;};
  function frames(root,kind){let keys=createKeyState();const out=[];for(let frame=0;frame<=12;frame++){const dt=frame===0?0:1/60;keys=stepPlay(root,dt,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});if(kind==='variables'){out.push({frame,dt,position:{...root.children[0].transform.position},variables:{phase:getVariable(root,'phase'),seenX:getVariable(root,'seenX'),seenZ:getVariable(root,'seenZ')}});}else{const nodes=[];function visit(n){const p=pose(n);if(kind==='recursive'){delete p.id;delete p.behaviors;}nodes.push(p);n.children.forEach(visit);}visit(root);out.push(kind==='recursive'?{frame,dt,nodes}:{frame,dt,nodes,joints:root.joints.map(j=>({record:structuredClone(j),points:jointPoints(root,j),axis:j.kind==='SLIDER'?jointAxis(root,j):null,angles:j.kind==='HINGE'?hingeAngles(root,j):null}))});}}return out;}
  const old=[];
  for(const entry of input.old){const source=JSON.parse(entry.raw);let production;try{const root=deserializeScene(entry.raw,make),saved=s(serializeScene(root,source.name)),resaved=s(serializeScene(deserializeScene(saved,make),source.name));production={accepted:true,saved,resaved,runtime:initial(root)};if(saved!==resaved)throw new Error('Old door changed persistence bytes');}catch(error){production={accepted:false,error:error.message};}const expected=entry.production;if(production.accepted!==expected.accepted)throw new Error('Old admission verdict changed');if(production.accepted){if(production.saved!==expected.saved||production.resaved!==expected.resaved)throw new Error('Frozen old envelope changed');if(expected.runtime&&s(production.runtime)!==s(expected.runtime))throw new Error('Frozen old runtime changed');}else if(production.error!==expected.error)throw new Error('Frozen rejection changed');old.push({raw:entry.raw,production});}
  const canonical=[];
  for(const entry of input.native){const source=JSON.parse(entry.raw),root=deserializeScene(entry.raw,make),saved=s(serializeScene(root,source.name)),loaded=deserializeScene(saved,make),resaved=s(serializeScene(loaded,source.name));if(saved!==entry.saved||resaved!==entry.resaved)throw new Error('Frozen native envelope changed');const before=frames(root,input.kind),runtime=frames(loaded,input.kind);if(s(before)!==s(entry.frames)||s(runtime)!==s(entry.frames))throw new Error('Frozen native dynamic trace changed');canonical.push({raw:entry.raw,saved,resaved,before,runtime});}
  return s({surface:input.surface,sourceChart:'authored-XY-old-depth',canonicalChart:'canonical-native-XZ',admission:'independent-native-controls-not-old-source-transport',productionMigration:false,dynamicOldSourceEquivalence:false,old,canonical});
}

/**
 * Admit each exact old source through an explicitly prepared disposable payload.
 * The temporary schema envelope exercises the native door, never production migration.
 * Save/resave and dynamic traces must agree before this observation can freeze.
 */
async function captureCandidateDoors(input) {
  const {Node}=await import('/src/node.js');
  const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
  const {prepareZUpAuthoredProject}=await import('/src/z-up-authored.js');
  const {stringifyProjectData:s}=await import('/src/project-json.js');
  const {stepPlay}=await import('/src/play-step.js');
  const {createKeyState}=await import('/src/key-state.js');
  const {jointPoints,jointAxis,hingeAngles}=await import('/src/joints.js');
  const {listVariables}=await import('/src/variables.js');
  const make=name=>{const n=new Node(name);n.id=name;return n;};
  function frames(root){const out=[];let keys=createKeyState();for(let frame=0;frame<=12;frame++){const dt=frame===0?0:1/60;keys=stepPlay(root,dt,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});const nodes=[];function visit(n){nodes.push({id:n.id,name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale},behaviors:structuredClone(n.behaviors??{})});n.children.forEach(visit);}visit(root);out.push({frame,dt,nodes,variables:listVariables(root),joints:(root.joints??[]).map(j=>({record:structuredClone(j),points:jointPoints(root,j),axis:j.kind==='SLIDER'?jointAxis(root,j):null,angles:j.kind==='HINGE'?hingeAngles(root,j):null}))});}return out;}
  const cases=[];
  for(const entry of input.old){const source=JSON.parse(entry.raw),candidate=prepareZUpAuthoredProject(source);const envelope=s({...candidate.payload,schemaVersion:17});
    if(s(source)!==entry.raw)throw new Error('Old authored source changed during preparation');
    const root=deserializeScene(envelope,make),saved=s(serializeScene(root,source.name)),loaded=deserializeScene(saved,make),resaved=s(serializeScene(loaded,source.name));
    if(saved!==resaved)throw new Error('Prepared canonical persistence changed bytes');
    const before=frames(root),runtime=frames(loaded);
    // Hinge referenceAngle is inserted in a different property order by the
    // two production constructors. Compare strict leaves, not object key order.
    // Both unmodified record byte sequences remain in the measured golden.
    const same=(a,b)=>{if(typeof a!==typeof b)return false;if(a===null||b===null||typeof a!=='object')return Object.is(a,b);const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));};
    if(!same(before,runtime))throw new Error('Prepared canonical dynamic replay changed '+s({surface:input.surface,source:entry.raw,envelope,saved,resaved,before,runtime}));
    cases.push({source:entry.raw,candidate,envelope,saved,resaved,before,runtime});
  }
  return s({surface:input.surface,sourceChart:'authored-XY-old-depth',canonicalChart:'canonical-XZ-negative-Y-depth',admission:'explicit-prepared-disposable-envelope-not-production-migration',productionMigration:false,cases});
}

/** Build each control from exact committed fixture text in fresh processes. */
async function measureDoors(kind,surface,nativeFile,oldSurfaces) {
  const nativeText=await readFile(new URL(nativeFile,import.meta.url),'utf8');
  const oldText=await readFile(new URL(kind==='recursive'?'./position-recursive-persistence-before.json':'./position-old-mechanisms-before.json',import.meta.url),'utf8');
  await withBrowser(async session=>{
    const expression='('+captureDoors.toString()+')((()=>{const n=JSON.parse('+JSON.stringify(nativeText)+'),o=JSON.parse('+JSON.stringify(oldText)+');return {kind:'+JSON.stringify(kind)+',surface:'+JSON.stringify(surface)+',native:n.cases??[n],old:o.cases.filter(e=>'+JSON.stringify(oldSurfaces)+'.includes(e.surface)'+(kind==='recursive'?'||typeof e.positionalLeaf==="boolean"':'')+')}})())';
    const first=await session.browser.evaluate(expression);await session.restart();const second=await session.browser.evaluate(expression);
    assert.equal(first,second,'Fresh process retains every control map byte');
    assert.deepEqual(JSON.parse(first),JSON.parse(second),'Strict structure retains every zero sign');
    const expected=await readFile(new URL('./position-canonical-'+surface+'.json',import.meta.url),'utf8');
    assert.equal(first+'\n',expected,'Every old and canonical control map byte matches the observed golden');
    assert.deepEqual(JSON.parse(first),JSON.parse(expected),'Every control map numeric leaf retains both zero signs');
    console.log('DOOR_MAP_MATCH '+surface+' '+expected.length+' bytes; dynamic old-source equivalence remains open');
    const candidateExpression=expression.replace('('+captureDoors.toString()+')','('+captureCandidateDoors.toString()+')');
    // Both captures start before any process-owned queue has been allocated.
    await session.restart();
    const admitted=await session.browser.evaluate(candidateExpression);await session.restart();
    const repeated=await session.browser.evaluate(candidateExpression);
    assert.equal(admitted,repeated,'Fresh process retains every prepared canonical observation byte');
    assert.deepEqual(JSON.parse(admitted),JSON.parse(repeated),'Prepared canonical numeric structure retains signed zero');
    const admittedExpected=await readFile(new URL('./position-admitted-'+surface+'.json',import.meta.url),'utf8');
    assert.equal(admitted+'\n',admittedExpected,'Every prepared source envelope and raw runtime byte matches its observed golden');
    assert.deepEqual(JSON.parse(admitted),JSON.parse(admittedExpected),'Prepared runtime retains strict numeric structure and both zero signs');
    console.log('ADMITTED_MAP_MATCH '+surface+' '+admittedExpected.length+' bytes; production migration remains open');
  });
}

/** Motors and captured compound recipes retain all four frozen native runs. */
test('Chromium maps old motor recipe doors and native runtime controls',{timeout:120000},async()=>measureDoors('mechanisms','motors-recipes','./position-native-mechanisms-before.json',['hinge-motor','vertical-slider-motor','compound-recipe-birth']));

/** Active angular response stays separate from passive hinge observations. */
test('Chromium maps old hinge door and active angular native controls',{timeout:120000},async()=>measureDoors('mechanisms','active-hinge','./position-active-hinge-before.json',['hinge-motor']));

/** Conditioned old XY commands retain their honest production rejection. */
test('Chromium maps conditioned variable rejection and native schedule',{timeout:120000},async()=>measureDoors('variables','variable-scheduling','./position-native-variables-before.json',['variable-conditioned-position']));

/** Dormant catalogs and recursive births are independent acceptance boundaries. */
test('Chromium maps recursive preset rejection and native birth controls',{timeout:120000},async()=>measureDoors('recursive','recursive-presets','./position-native-recursive-before.json',[]));
