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
 * Chart-labeled persistence observations, not a production migration shim.
 * The old door and explicitly admitted native control remain separate facts.
 * Fixtures retain text and numeric structure, including both signs of zero.
 */
async function captureSurface(original, surface, nested) {
  const {Node}=await import('/src/node.js');
  const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
  const {stringifyProjectData:s}=await import('/src/project-json.js');
  const {toZUpTransform,toZUpBehavior}=await import('/src/z-up-authored.js');
  const {composeWorldTransform,worldTransformAffine,projectWorldTransform}=await import('/src/transform.js');
  const {tilemapColliders}=await import('/src/tilemap.js');
  const {hitTouchNodes}=await import('/src/input.js');
  const {createRenderer2D}=await import('/src/renderer2d.js');
  const {toZUpCameraConfig,toZUpCameraAction}=await import('/src/z-up-authored.js');
  const {toZUpVector}=await import('/src/z-up-basis.js');
  const {setCameraConfig,updateCamera,runtimeCameraView,runtimeCamera,executeCameraAction}=await import('/src/play-camera.js');
  const make=name=>new Node(name), name='canonical surface map';
  function observe(root){
    const nodes=[];
    function visit(n,parent=[1,0,0,1,0,0]){
      const m=composeWorldTransform(parent,n.transform);
      nodes.push({name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale},...(n.tilemap&&{tilemap:structuredClone(n.tilemap),colliders:tilemapColliders(n).map(c=>({name:c.name,position:{...c.transform.position},rotation:{...c.transform.rotation},scale:{...c.transform.scale},shape:structuredClone(c.shape)}))}),affine:[...worldTransformAffine(m)],views:[0,.4,-.6].map(pitch=>({pitch,matrix:projectWorldTransform(m,pitch)}))});
      n.children.forEach(c=>visit(c,m));
    }
    visit(root);
    if(surface==='camera'){
      // Dynamic sampling owns a fresh decoded graph, never the persistence root.
      const probe=deserializeScene(s(serializeScene(root,name)),make),target=probe.children[1],frames=[];
      for(const {request} of nested.frames){
        Object.assign(target.transform.position,toZUpVector({x:request.x,y:request.y,z:-0}));
        setCameraConfig(probe,{pitch:request.pitch});runtimeCamera(probe).pitch=request.pitch;
        const accepted=request.action?executeCameraAction(probe,toZUpCameraAction(request.action)):null;
        const state=updateCamera(probe,request.dt,806,606);
        frames.push({request,accepted,state:structuredClone(state),view:runtimeCameraView(probe,806,606)});
      }
      return {nodes,frames};
    }
    if(surface!=='picking-depth')return nodes;
    const picking=[{x:200,y:200},{x:150.50252531694167,y:164.64466094067262},{x:245,y:205},{x:0,y:0}].map(point=>({point,hits:hitTouchNodes(root,point,{pitch:0})}));
    const canvas=document.createElement('canvas');canvas.width=806;canvas.height=606;document.body.append(canvas);
    const ctx=canvas.getContext('2d'),calls=[],depth=[];
    // Instrumentation always delegates first to the real native Canvas method.
    for(const method of ['fillRect','arc','fill']){const native=ctx[method].bind(ctx);ctx[method]=function(...args){const value=native(...args),m=ctx.getTransform();calls.push({method,args,fill:ctx.fillStyle,matrix:[m.a,m.b,m.c,m.d,m.e,m.f]});return value;};}
    const renderer=createRenderer2D(canvas);
    for(const pitch of [0,.4,-.6]){calls.length=0;renderer.draw(root,{x:0,y:0,zoom:1,pitch});depth.push({pitch,calls:structuredClone(calls)});}
    canvas.remove();return {nodes,picking,depth};
  }
  function admit(n){
    // A detached runtime control is never relabeled as migrated old input.
    Object.assign(n.transform,toZUpTransform(n.transform));
    n.behaviors=Object.fromEntries(Object.entries(n.behaviors??{}).map(([k,v])=>[k,toZUpBehavior(v)]));
    n.children.forEach(admit);
  }
  let inputs=nested.frames.map(f=>({request:f.request,raw:f.raw}));
  if(surface==='tiles'){
    const {createTilemap,paintTiles}=await import('/src/tilemap.js');
    const old=deserializeScene(original,make),tile=createTilemap('persistence tile derivative',{columns:2,rows:2,layers:[{name:'trace',solid:true,solidTiles:[0],cells:[-1,-1,-1,-1]}]});
    tile.id='persistence-tile';Object.assign(tile.transform,structuredClone(old.children[1].transform));old.addChild(tile);
    // Paint old-chart data on an explicitly disposable derivative, never storage.
    inputs=[];
    for(const request of [['brush',0,0,0,0,0],['rectangle',0,0,0,1,1],['erase',1,0,0,1,0],['flood',0,1,0,0,1],['eyedropper',1,0,0,1,0]]){
      const result=paintTiles(tile,'trace',...request);inputs.push({request:{args:request,result},raw:s(serializeScene(old,name))});
    }
  }
  if(surface==='camera'){
    const {validateSchema17Project}=await import('/src/schema17-project-codec.js');
    const old=JSON.parse(original);old.schemaVersion=17;old.camera=structuredClone(nested.authored);
    // This is still old-chart data, independently checked by its frozen door.
    validateSchema17Project(old);inputs=[{request:{authored:nested.authored,commands:nested.frames.map(f=>f.request)},raw:s(old)}];
  }
  if(surface==='picking-depth')inputs=[{request:{pitches:[0,.4,-.6]},raw:original}];
  const result={surface,sourceChart:'authored-XY-old-depth',canonicalChart:'canonical-XZ-negative-Y-depth',admission:'explicit-disposable-basis-not-production-migration',productionMigration:false,cases:[]};
  for(const input of inputs){
    const old=deserializeScene(input.raw,make),oldSaved=s(serializeScene(old,name));
    const oldLoaded=deserializeScene(oldSaved,make),oldResaved=s(serializeScene(oldLoaded,name));
    const productionRuntime=observe(oldLoaded);
    const canonical=deserializeScene(input.raw,make);admit(canonical);
    if(surface==='camera')setCameraConfig(canonical,toZUpCameraConfig({camera:nested.authored}));
    const before=observe(canonical),saved=s(serializeScene(canonical,name));
    const loaded=deserializeScene(saved,make),resaved=s(serializeScene(loaded,name)),runtime=observe(loaded);
    if(oldSaved!==oldResaved)throw new Error('Old persistence bytes changed');
    if(saved!==resaved||s(before)!==s(runtime))throw new Error('Canonical persistence or runtime changed');
    result.cases.push({request:input.request,old:{raw:input.raw,saved:oldSaved,resaved:oldResaved,runtime:productionRuntime},canonical:{saved,resaved,before,runtime},canonicalRuntimeMatch:s(productionRuntime)===s(runtime)});
  }
  return s(result);
}

/** Measure, restart, and retain complete observation bytes without tolerance. */
async function surfaceCase(surface,fixture){
  const frozen=await readFile(new URL('./z-core-baseline.test.js',import.meta.url),'utf8');
  const original=JSON.parse(frozen.match(/const original = (".*");/)[1]);
  assert.equal(createHash('sha256').update(original).digest('hex'),'beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c');
  const input=JSON.parse(await readFile(new URL(fixture,import.meta.url),'utf8'));
  await withBrowser(async session=>{
    const run=()=>session.browser.evaluate('('+captureSurface.toString()+')('+JSON.stringify(original)+','+JSON.stringify(surface)+','+JSON.stringify(input)+')');
    const first=await run();await session.restart();const second=await run();
    assert.equal(first,second,'Fresh Chromium process retains every observation byte');
    assert.deepEqual(JSON.parse(first),JSON.parse(second),'Every numeric leaf retains zero signs');
    const expected=await readFile(new URL('./position-canonical-'+surface+'.json',import.meta.url),'utf8');
    assert.equal(first+'\n',expected,'Every envelope and runtime byte matches the measured golden');
    assert.deepEqual(JSON.parse(first),JSON.parse(expected),'Every measured numeric leaf retains signed zero');
    console.log('SURFACE_MAP_MATCH '+surface+' '+expected.length+' bytes; production migration is not established');
  });
}

test('Chromium maps nested canonical persistence without migration',{timeout:120000},async()=>{
  await surfaceCase('nested','./position-nested-before.json');
});

/** Freeze all five tile operation boundaries, including empty collider state. */
test('Chromium maps tile canonical persistence without migration',{timeout:120000},async()=>{
  await surfaceCase('tiles','./position-nested-before.json');
});

/** Preserve post-reload picking and delegated native draw order at three pitches. */
test('Chromium maps picking and depth persistence without migration',{timeout:120000},async()=>{
  await surfaceCase('picking-depth','./position-nested-before.json');
});

/** Persist old and explicitly admitted camera inputs before dynamic replay. */
test('Chromium maps dynamic camera canonical persistence without migration',{timeout:120000},async()=>{
  await surfaceCase('camera','./position-camera-before.json');
});
