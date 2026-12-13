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
 * Unify the fourteen old-source admission observations without a runtime shim.
 * This is an initial-pose diagnostic, not whole-system migration acceptance.
 * Missing authored requests and mounted execution remain explicit open gates.
 */
async function captureContract(input) {
  const {Node}=await import('/src/node.js');
  const {serializeScene,deserializeScene,validateProject}=await import('/editor/js/project.js');
  const {validateSchema17Project}=await import('/src/schema17-project-codec.js');
  const {prepareZUpAuthoredProject}=await import('/src/z-up-authored.js');
  const {stringifyProjectData:s}=await import('/src/project-json.js');
  const make=name=>new Node(name);
  function runtime(root){const nodes=[];function visit(n){nodes.push({name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale}});n.children.forEach(visit);}visit(root);return nodes;}
  function planned(root){const nodes=[];function visit(n){nodes.push({name:n.name,position:n.position,rotation:n.rotation,scale:n.scale});n.children.forEach(visit);}visit(root);return nodes;}
  const rows=[];
  for(const row of input){
    const cases=[];
    for(const raw of row.raws){
      const source=JSON.parse(raw),before=s(source);validateSchema17Project(source);
      const candidate=prepareZUpAuthoredProject(source),expected=planned(candidate.payload.world);
      if(s(source)!==before)throw new Error('Admission candidate mutated frozen source');
      if('schemaVersion' in candidate.payload)throw new Error('Candidate must not publish a schema');
      let production;
      try {
        // This is the actual editor door. No manual basis admission occurs here.
        const root=deserializeScene(raw,make),observed=runtime(root),saved=s(serializeScene(root,source.name));
        const resaved=s(serializeScene(deserializeScene(saved,make),source.name));
        if(saved!==resaved)throw new Error('Production resave bytes changed');
        production={accepted:true,saved,resaved,runtime:observed,canonicalRuntimeMatch:s(observed)===s(expected)};
      }catch(error){production={accepted:false,error:error.message};}
      cases.push({raw,expectedCanonicalInitialRuntime:expected,production});
    }
    rows.push({surface:row.surface,source:row.source,scope:row.scope,remaining:row.remaining,cases,wholeRuntimeAcceptance:false});
  }
  const unknown=[];
  for(const schemaVersion of [0,18,99]){
    const project=JSON.parse(input[0].raws[0]);project.schemaVersion=schemaVersion;
    try {validateProject(project);throw new Error('Unknown schema accepted: '+schemaVersion);}
    catch(error){if(error.message.startsWith('Unknown schema accepted'))throw error;unknown.push({schemaVersion,error:error.message});}
  }
  return s({sourceChart:'authored-XY-old-depth',candidateChart:'canonical-XZ-negative-Y-depth',manualProductionAdmission:false,scope:'initial-production-admission-only',migrationGateOpen:false,rows,unknown});
}

/** Retain original fixture text across the browser boundary, including -0. */
test('Chromium inventories fourteen actual old-source admission boundaries',{timeout:120000},async()=>{
  const json=async name=>JSON.parse(await readFile(new URL('./'+name,import.meta.url),'utf8'));
  const standing=await json('position-canonical-placement.json'),systems=await json('position-systems-before.json');
  const recursive=await json('position-recursive-persistence-before.json'),mechanisms=await json('position-old-mechanisms-before.json');
  const rows=[];
  function add(surface,source,raws,scope,remaining){rows.push({surface,source,raws,scope,remaining});}
  add('Placement and snapping','position-canonical-placement.json',[standing.raw],'original standing envelope','Equivalent edited placement runtime through migrated production admission');
  for(const [surface,file,remaining] of [
    ['Nested transforms','nested','Equivalent edited hierarchy runtime'],
    ['Camera','camera','Authored command graph and seven dynamic replay samples'],
    ['Tiles','tiles','Paint operations and existing planar support'],
    ['Picking/depth','picking-depth','Native picking and draw order at identical pitches']
  ]){const map=await json('position-canonical-'+file+'.json');add(surface,'position-canonical-'+file+'.json',map.cases.map(c=>c.old.raw),'persisted old derivatives',remaining);}
  add('Physics/gravity/servo','position-systems-before.json',systems.forceServo.map(c=>c.raw),'authored forces and servo settings','Canonical production admission and exact dynamic frames');
  add('Animation/variables','position-systems-before.json',[systems.animationVariables.raw],'clip and variable envelope only','Animation and variable requests are external, not persisted authored rules');
  add('Movement/births','position-systems-before.json',[systems.movementSpawn.raw],'base world only','Move and spawn requests are external, not persisted authored actions');
  add('Joints/compound support','position-systems-before.json',[systems.jointCollider.raw],'rigid planar joint derivative','Compound support and equivalent solver/contact frames');
  add('Recursive presets','position-recursive-persistence-before.json',recursive.cases.map(c=>c.raw),'old recursive leaves and dormant catalogs','Canonical production admission and recursive birth execution');
  add('Motors/recipes','position-old-mechanisms-before.json',mechanisms.cases.filter(c=>c.surface!=='variable-conditioned-position').map(c=>c.raw),'old hinge slider and captured recipe derivatives','Equivalent motor recipe and compound runtime');
  add('Active hinge','position-old-mechanisms-before.json',mechanisms.cases.filter(c=>c.surface==='hinge-motor').map(c=>c.raw),'old hinge admission only','Active native control is not equivalent old-source angular execution');
  add('Variable scheduling','position-old-mechanisms-before.json',mechanisms.cases.filter(c=>c.surface==='variable-conditioned-position').map(c=>c.raw),'old conditioned-position rule','Canonical production admission and exact schedule');
  add('Workspace startup','position-canonical-placement.json',[standing.raw],'original envelope via deserializeScene only','Mounted startup remains the separate existing isolated-profile diagnostic');
  assert.equal(rows.length,14);assert.ok(rows.every(r=>r.raws.length>0));
  // Only raw strings and prose cross here. Nested numeric fixture data is unused.
  await withBrowser(async session=>{
    const run=()=>session.browser.evaluate('('+captureContract.toString()+')('+JSON.stringify(rows)+')');
    const first=await run();await session.restart();const second=await run();
    assert.equal(first,second,'Fresh processes retain every real admission observation byte');
    assert.deepEqual(JSON.parse(first),JSON.parse(second),'All admission numeric leaves retain zero signs');
    const expected=await readFile(new URL('./position-production-admission.json',import.meta.url),'utf8');
    assert.equal(first+'\n',expected,'Every initial production admission byte matches the frozen observation');
    assert.deepEqual(JSON.parse(first),JSON.parse(expected),'Every admission numeric leaf retains signed zero');
    console.log('PRODUCTION_ADMISSION_MATCH '+expected.length+' bytes; fourteen whole-runtime rows remain open');
  });
});

/** Fold newly persisted authored rule graphs into all fourteen real-door rows. */
test('Chromium extends fourteen real admission rows with authored animation and births',{timeout:120000},async()=>{
  const frozen=JSON.parse(await readFile(new URL('./position-production-admission.json',import.meta.url),'utf8'));
  const animation=JSON.parse(await readFile(new URL('./position-canonical-animation.json',import.meta.url),'utf8'));
  const movement=JSON.parse(await readFile(new URL('./position-canonical-movement.json',import.meta.url),'utf8'));
  const rows=frozen.rows.map(r=>({surface:r.surface,source:r.source,scope:r.scope,remaining:r.remaining,raws:r.cases.map(c=>c.raw)}));
  const animationRow=rows.find(r=>r.surface==='Animation/variables');
  animationRow.raws.push(animation.old.raw);animationRow.source+='; position-canonical-animation.json';animationRow.scope='original clip/variable base and persisted authored animation/read rule graph';animationRow.remaining='Equivalent old-source canonical admission and complete authored animation/variable dynamic trace';
  const movementRow=rows.find(r=>r.surface==='Movement/births');
  movementRow.raws.push(movement.old.raw);movementRow.source+='; position-canonical-movement.json';movementRow.scope='original base and persisted authored move/spawn rule graph';movementRow.remaining='Old authored move graph rejection and equivalent canonical owner-local birth execution';
  assert.equal(rows.length,14);
  await withBrowser(async session=>{
    const run=()=>session.browser.evaluate('('+captureContract.toString()+')('+JSON.stringify(rows)+')');
    const first=await run();await session.restart();const second=await run();
    assert.equal(first,second,'Expanded fresh-process production observations retain every byte');
    assert.deepEqual(JSON.parse(first),JSON.parse(second),'Expanded authored graph observations retain zero signs');
    const expected=await readFile(new URL('./position-production-expanded.json',import.meta.url),'utf8');
    assert.equal(first+'\n',expected,'Every expanded authored initial-admission byte matches its measured golden');
    assert.deepEqual(JSON.parse(first),JSON.parse(expected),'Expanded numeric structure preserves every signed zero');
    console.log('EXPANDED_ADMISSION_MATCH '+expected.length+' bytes; whole-runtime acceptance remains open');
  });
});
