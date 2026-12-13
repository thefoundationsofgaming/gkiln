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
 * Capture the standing workspace through real pre-migration production doors.
 * All scenes are disposable. The frozen workspace and its oracle are read only.
 * Canvas instrumentation delegates to the native methods before recording.
 * Lossless project text is the transport, so negative zero is never normalized.
 */
test('Chromium captures deterministic position before traces',{timeout:120000},async()=>{
  const frozen=await readFile(new URL('./z-core-baseline.test.js',import.meta.url),'utf8');
  const original=JSON.parse(frozen.match(/const original = (".*");/)[1]);
  assert.equal(original.length,1473);
  assert.equal(createHash('sha256').update(original).digest('hex'),'beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c');
  const expected=await readFile(new URL('./position-before-trace.json',import.meta.url),'utf8');
  await withBrowser(async session=>{
    const capture=async function(original){
      const {Node}=await import('/src/node.js');
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {toZUpTransform,toZUpBehavior}=await import('/src/z-up-authored.js');
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {worldEntries,snapNodePlacement}=await import('/editor/js/workspace-tools.js');
      const {composeWorldTransform,worldTransformAffine,projectWorldTransform}=await import('/src/transform.js');
      const {setCameraConfig,updateCamera,runtimeCameraView}=await import('/src/play-camera.js');
      const {createTilemap,paintTiles,tileCellAt,tilemapColliders}=await import('/src/tilemap.js');
      const {hitTouchNodes}=await import('/src/input.js');
      const {createRenderer2D}=await import('/src/renderer2d.js');
      const {createKeyState}=await import('/src/key-state.js');
      const {stepPlay}=await import('/src/play-step.js');
      const make=name=>new Node(name),pose=n=>({name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale}});
      function scene(admit=true){
        const root=deserializeScene(original,make);
        // The production codec still owns the old chart. This is the SAME
        // explicit disposable admission used by the frozen baseline test.
        function visit(n){Object.assign(n.transform,toZUpTransform(n.transform));n.behaviors=Object.fromEntries(Object.entries(n.behaviors??{}).map(([k,v])=>[k,toZUpBehavior(v)]));n.children.forEach(visit);}
        if(admit)visit(root);return root;
      }
      const inventory={placement:[],transforms:[],camera:[],tilePainting:[],picking:[],depthOrdering:[],magnetic:[],physics:[],save:null,load:null};
      const root=scene(),state=createEditorState();
      Object.assign(state.root,root);
      for(const child of state.root.children)child.parent=state.root;
      const moving=state.root.children[1];
      for(const [x,y,suppressed] of [[151,165,false],[153,167,true],[150.50252531694167,164.64466094067262,false]]){
        const accepted=state.moveNode(moving,{x,y},{suppressed});
        inventory.placement.push({request:{x,y,suppressed},accepted,pose:pose(moving),guides:structuredClone(state.snapGuides)});
      }
      function transforms(n,p=[1,0,0,1,0,0]){
        const m=composeWorldTransform(p,n.transform);
        inventory.transforms.push({pose:pose(n),affine:[...worldTransformAffine(m)],projection:projectWorldTransform(m,0)});
        n.children.forEach(c=>transforms(c,m));
      }
      transforms(scene());
      const cameraRoot=scene();setCameraConfig(cameraRoot,{enabled:true,followTarget:cameraRoot.children[1].id});
      for(const dt of [0,1/60,0.5]){const s=updateCamera(cameraRoot,dt,806,606);inventory.camera.push({dt,position:{...s.position},view:runtimeCameraView(cameraRoot,806,606)});}
      // The standing scene contains no tilemap. Exercise a named disposable
      // derivative at Slider's exact pose, not a claim that tiles were authored.
      const tileRoot=scene(),tile=createTilemap('trace-only tile derivative',{columns:2,rows:2,layers:[{name:'trace',solid:true,solidTiles:[0],cells:[-1,-1,-1,-1]}]});tile.id='trace-only-tile';
      Object.assign(tile.transform,structuredClone(tileRoot.children[1].transform));tileRoot.addChild(tile);
      const tileMatrix=projectWorldTransform(composeWorldTransform(composeWorldTransform([1,0,0,1,0,0],tileRoot.transform),tile.transform),0);
      for(const [tool,x,y,index,x2,y2] of [['brush',0,0,0,0,0],['rectangle',0,0,0,1,1],['erase',1,0,0,1,0],['flood',0,1,0,0,1],['eyedropper',1,0,0,1,0]]){
        const result=paintTiles(tile,'trace',tool,x,y,index,x2,y2);
        inventory.tilePainting.push({tool,result,map:structuredClone(tile.tilemap),cell:tileCellAt(tile,tileMatrix,tileMatrix[4]+16,tileMatrix[5]+16),colliders:tilemapColliders(tile).map(pose)});
      }
      const pickRoot=scene();
      for(const point of [{x:200,y:200},{x:150.50252531694167,y:164.64466094067262},{x:245,y:205},{x:0,y:0}])inventory.picking.push({point,hits:hitTouchNodes(pickRoot,point,{pitch:0})});
      const canvas=document.createElement('canvas');canvas.width=806;canvas.height=606;document.body.append(canvas);
      const ctx=canvas.getContext('2d'),calls=[];
      for(const method of ['fillRect','arc','fill']){const native=ctx[method].bind(ctx);ctx[method]=function(...args){const result=native(...args);const m=ctx.getTransform();calls.push({method,args,fill:ctx.fillStyle,matrix:[m.a,m.b,m.c,m.d,m.e,m.f]});return result;};}
      const renderer=createRenderer2D(canvas),drawRoot=scene();
      for(const pitch of [0,.4,-.6]){calls.length=0;renderer.draw(drawRoot,{x:0,y:0,zoom:1,pitch});inventory.depthOrdering.push({pitch,calls:structuredClone(calls)});}
      canvas.remove();
      const magnetRoot=scene(),magnetNode=magnetRoot.children[1];
      for(const suppressed of [false,true])for(const point of [{x:151,y:165},{x:200,y:200}])inventory.magnetic.push({point,suppressed,result:snapNodePlacement(magnetRoot,magnetNode,point,{suppressed,entries:worldEntries(magnetRoot)})});
      const physicsRoot=scene();let keys=createKeyState();
      for(let frame=0;frame<=120;frame++){
        keys=stepPlay(physicsRoot,frame===0?0:1/60,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});
        inventory.physics.push({frame,nodes:physicsRoot.children.map(n=>({pose:pose(n),color:n.shape?.color,behaviors:structuredClone(n.behaviors)}))});
      }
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
 * Capture the standing workspace through real pre-migration production doors.
 * All scenes are disposable. The frozen workspace and its oracle are read only.
 * Canvas instrumentation delegates to the native methods before recording.
 * Lossless project text is the transport, so negative zero is never normalized.
 */
test('Chromium captures deterministic position before traces',{timeout:120000},async()=>{
  const frozen=await readFile(new URL('./z-core-baseline.test.js',import.meta.url),'utf8');
  const original=JSON.parse(frozen.match(/const original = (".*");/)[1]);
  assert.equal(original.length,1473);
  assert.equal(createHash('sha256').update(original).digest('hex'),'beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c');
  const expected=await readFile(new URL('./position-before-trace.json',import.meta.url),'utf8');
  await withBrowser(async session=>{
    const capture=async function(original){
      const {Node}=await import('/src/node.js');
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {toZUpTransform,toZUpBehavior}=await import('/src/z-up-authored.js');
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {worldEntries,snapNodePlacement}=await import('/editor/js/workspace-tools.js');
      const {composeWorldTransform,worldTransformAffine,projectWorldTransform}=await import('/src/transform.js');
      const {setCameraConfig,updateCamera,runtimeCameraView}=await import('/src/play-camera.js');
      const {createTilemap,paintTiles,tileCellAt,tilemapColliders}=await import('/src/tilemap.js');
      const {hitTouchNodes}=await import('/src/input.js');
      const {createRenderer2D}=await import('/src/renderer2d.js');
      const {createKeyState}=await import('/src/key-state.js');
      const {stepPlay}=await import('/src/play-step.js');
      const make=name=>new Node(name),pose=n=>({name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale}});
      function scene(admit=true){
        const root=deserializeScene(original,make);
        // The production codec still owns the old chart. This is the SAME
        // explicit disposable admission used by the frozen baseline test.
        function visit(n){Object.assign(n.transform,toZUpTransform(n.transform));n.behaviors=Object.fromEntries(Object.entries(n.behaviors??{}).map(([k,v])=>[k,toZUpBehavior(v)]));n.children.forEach(visit);}
        if(admit)visit(root);return root;
      }
      const inventory={placement:[],transforms:[],camera:[],tilePainting:[],picking:[],depthOrdering:[],magnetic:[],physics:[],save:null,load:null};
      const root=scene(),state=createEditorState();
      Object.assign(state.root,root);
      for(const child of state.root.children)child.parent=state.root;
      const moving=state.root.children[1];
      for(const [x,y,suppressed] of [[151,165,false],[153,167,true],[150.50252531694167,164.64466094067262,false]]){
        const accepted=state.moveNode(moving,{x,y},{suppressed});
        inventory.placement.push({request:{x,y,suppressed},accepted,pose:pose(moving),guides:structuredClone(state.snapGuides)});
      }
      function transforms(n,p=[1,0,0,1,0,0]){
        const m=composeWorldTransform(p,n.transform);
        inventory.transforms.push({pose:pose(n),affine:[...worldTransformAffine(m)],projection:projectWorldTransform(m,0)});
        n.children.forEach(c=>transforms(c,m));
      }
      transforms(scene());
      const cameraRoot=scene();setCameraConfig(cameraRoot,{enabled:true,followTarget:cameraRoot.children[1].id});
      for(const dt of [0,1/60,0.5]){const s=updateCamera(cameraRoot,dt,806,606);inventory.camera.push({dt,position:{...s.position},view:runtimeCameraView(cameraRoot,806,606)});}
      // The standing scene contains no tilemap. Exercise a named disposable
      // derivative at Slider's exact pose, not a claim that tiles were authored.
      const tileRoot=scene(),tile=createTilemap('trace-only tile derivative',{columns:2,rows:2,layers:[{name:'trace',solid:true,solidTiles:[0],cells:[-1,-1,-1,-1]}]});tile.id='trace-only-tile';
      Object.assign(tile.transform,structuredClone(tileRoot.children[1].transform));tileRoot.addChild(tile);
      const tileMatrix=projectWorldTransform(composeWorldTransform(composeWorldTransform([1,0,0,1,0,0],tileRoot.transform),tile.transform),0);
      for(const [tool,x,y,index,x2,y2] of [['brush',0,0,0,0,0],['rectangle',0,0,0,1,1],['erase',1,0,0,1,0],['flood',0,1,0,0,1],['eyedropper',1,0,0,1,0]]){
        const result=paintTiles(tile,'trace',tool,x,y,index,x2,y2);
        inventory.tilePainting.push({tool,result,map:structuredClone(tile.tilemap),cell:tileCellAt(tile,tileMatrix,tileMatrix[4]+16,tileMatrix[5]+16),colliders:tilemapColliders(tile).map(pose)});
      }
      const pickRoot=scene();
      for(const point of [{x:200,y:200},{x:150.50252531694167,y:164.64466094067262},{x:245,y:205},{x:0,y:0}])inventory.picking.push({point,hits:hitTouchNodes(pickRoot,point,{pitch:0})});
      const canvas=document.createElement('canvas');canvas.width=806;canvas.height=606;document.body.append(canvas);
      const ctx=canvas.getContext('2d'),calls=[];
      for(const method of ['fillRect','arc','fill']){const native=ctx[method].bind(ctx);ctx[method]=function(...args){const result=native(...args);const m=ctx.getTransform();calls.push({method,args,fill:ctx.fillStyle,matrix:[m.a,m.b,m.c,m.d,m.e,m.f]});return result;};}
      const renderer=createRenderer2D(canvas),drawRoot=scene();
      for(const pitch of [0,.4,-.6]){calls.length=0;renderer.draw(drawRoot,{x:0,y:0,zoom:1,pitch});inventory.depthOrdering.push({pitch,calls:structuredClone(calls)});}
      canvas.remove();
      const magnetRoot=scene(),magnetNode=magnetRoot.children[1];
      for(const suppressed of [false,true])for(const point of [{x:151,y:165},{x:200,y:200}])inventory.magnetic.push({point,suppressed,result:snapNodePlacement(magnetRoot,magnetNode,point,{suppressed,entries:worldEntries(magnetRoot)})});
      const physicsRoot=scene();let keys=createKeyState();
      for(let frame=0;frame<=120;frame++){
        keys=stepPlay(physicsRoot,frame===0?0:1/60,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});
        inventory.physics.push({frame,nodes:physicsRoot.children.map(n=>({pose:pose(n),color:n.shape?.color,behaviors:structuredClone(n.behaviors)}))});
      }
      // Save and load are captured in their actual pre-migration authored chart.
      // Do not feed canonical runtime poses to an old-chart codec as a shortcut.
      inventory.save=serializeScene(scene(false),'Oriented collision proof');
      const loaded=deserializeScene(inventory.save,make);
      inventory.load={nodes:loaded.children.map(pose),savedAgain:serializeScene(loaded,'Oriented collision proof')};
      if(original.length!==1473)throw new Error('Standing source length changed');
      return stringifyProjectData(inventory);
    };
    const run=()=>session.browser.evaluate('('+capture.toString()+')('+JSON.stringify(original)+')');
    const first=await run(),second=await run();assert.equal(first,second,'Capture must be deterministic, including every signed zero');
    assert.equal(first+'\n',expected,'Every captured byte, including signed zero, must match the frozen before fixture');
    assert.deepEqual(JSON.parse(first),JSON.parse(expected),'Numeric bit identity includes Object.is negative zero semantics');
    console.log('POSITION_BEFORE_MATCH '+first.length+' characters; all ten position surfaces');
  });
});

/**
 * Observe persistence in its authored chart without disguising basis admission.
 * The raw source string is immutable evidence, not a normalized save candidate.
 * The chart wrapper inherits measured standing values, never computed poses.
 */
test('Chromium keeps chart labeled persistence envelopes lossless',{timeout:120000},async()=>{
  const frozen=await readFile(new URL('./z-core-baseline.test.js',import.meta.url),'utf8');
  const original=JSON.parse(frozen.match(/const original = (".*");/)[1]);
  const expected=await readFile(new URL('./position-persistence-before.json',import.meta.url),'utf8');
  const contract=JSON.parse(expected);
  assert.equal(contract.source.raw,original,'Raw old authored envelope is byte exact');
  assert.equal(createHash('sha256').update(original).digest('hex'),'beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c');
  await withBrowser(async session=>{
    const capture=async function(original,provenance){
      const {Node}=await import('/src/node.js');
      const {deserializeScene,serializeScene,saveWorkspace,loadWorkspace}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {toZUpTransform,toZUpBehavior}=await import('/src/z-up-authored.js');
      const make=name=>new Node(name),pose=n=>({name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale}});
      // An injected storage transport observes production persistence without
      // writing the standing workspace or the editor's own browser storage.
      let raw=original;
      const storage={getItem:()=>raw,setItem:(_key,value)=>{raw=value;}};
      const accepted=loadWorkspace(storage);
      if(raw!==original)throw new Error('Loading rewrote the raw source');
      const root=deserializeScene(accepted,make),saved=serializeScene(root,'Oriented collision proof');
      saveWorkspace('Oriented collision proof',root,storage);
      if(raw!==stringifyProjectData(saved,2)+'\n')throw new Error('Workspace transport changed export bytes');
      const loaded=deserializeScene(loadWorkspace(storage),make);
      const result={provenance,source:{chart:'authored-XY-old-depth',raw:original},
        save:{chart:'authored-XY-old-depth',raw:stringifyProjectData(saved)},
        load:{chart:'authored-XY-old-depth',nodes:loaded.children.map(pose),raw:stringifyProjectData(serializeScene(loaded,'Oriented collision proof'))},
        runtime:{chart:'canonical-XZ-negative-Y-depth',admission:'explicit-disposable-basis-not-production-migration',nodes:[]}};
      // Deliberately labeled: this is not production migration replay proof.
      function admit(n){Object.assign(n.transform,toZUpTransform(n.transform));n.behaviors=Object.fromEntries(Object.entries(n.behaviors??{}).map(([k,v])=>[k,toZUpBehavior(v)]));result.runtime.nodes.push(pose(n));n.children.forEach(admit);}
      admit(deserializeScene(original,make));
      // Probe both zero signs on a disposable authored envelope. No fixture or
      // standing source is changed to manufacture the expected result.
      const probe=structuredClone(saved);probe.world.position.x=-0;probe.world.position.y=0;
      const probeRoot=deserializeScene(stringifyProjectData(probe),make);
      saveWorkspace('zero probe',probeRoot,storage);
      const round=loadWorkspace(storage);
      if(!Object.is(round.world.position.x,-0)||!Object.is(round.world.position.y,0))throw new Error('Persistence lost a zero sign');
      return stringifyProjectData(result,2)+'\n';
    };
    const run=()=>session.browser.evaluate('('+capture.toString()+')('+JSON.stringify(original)+','+JSON.stringify(contract.provenance)+')');
    const first=await run(),second=await run();
    assert.equal(first,second,'Repeated production persistence observations retain every byte');
    assert.equal(first,expected,'Chart labeled observations match the committed lossless wrapper');
    assert.deepEqual(JSON.parse(first),contract,'Every numeric leaf retains Object.is zero semantics');
    console.log('POSITION_PERSISTENCE_MATCH '+first.length+' characters; raw authored and admitted runtime charts remain distinct');
  });
});

/**
 * Measure a disposable three-level authored hierarchy in native Chromium.
 * Raw authored requests and envelopes are retained beside canonical observations.
 * This explicit basis capture is evidence, not production migration admission.
 */
test('Chromium measures mutated nested before traces',{timeout:120000},async()=>{
  const frozen=await readFile(new URL('./z-core-baseline.test.js',import.meta.url),'utf8');
  const original=JSON.parse(frozen.match(/const original = (".*");/)[1]);
  await withBrowser(async session=>{
    const capture=async function(original){
      const {Node}=await import('/src/node.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {toZUpTransform,toZUpBehavior}=await import('/src/z-up-authored.js');
      const {composeWorldTransform,worldTransformAffine,projectWorldTransform}=await import('/src/transform.js');
      const pose=n=>({name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale}});
      const old=deserializeScene(original,name=>new Node(name)),[wall,slider,corner]=old.children;
      old.children=[wall];wall.addChild(slider);slider.addChild(corner);
      const result={sourceChart:'authored-XY-old-depth',runtimeChart:'canonical-XZ-negative-Y-depth',admission:'explicit-disposable-basis-not-production-migration',frames:[]};
      const requests=[{x:-0,y:0,angle:0,sx:1,sy:1},{x:17,y:-23,angle:.37,sx:-1.5,sy:.75},{x:-11,y:29,angle:-.6,sx:.5,sy:2}];
      for(const request of requests){
        Object.assign(slider.transform.position,{x:request.x,y:request.y,z:-0});
        slider.transform.rotation.z=request.angle;slider.transform.scale.x=request.sx;slider.transform.scale.y=request.sy;
        const raw=stringifyProjectData(serializeScene(old,'nested before'));
        const runtime=deserializeScene(raw,name=>new Node(name));
        function admit(n){Object.assign(n.transform,toZUpTransform(n.transform));n.behaviors=Object.fromEntries(Object.entries(n.behaviors??{}).map(([k,v])=>[k,toZUpBehavior(v)]));n.children.forEach(admit);}
        admit(runtime);const nodes=[];
        function visit(n,parent=[1,0,0,1,0,0]){const matrix=composeWorldTransform(parent,n.transform);nodes.push({pose:pose(n),affine:[...worldTransformAffine(matrix)],views:[0,.4,-.6].map(pitch=>({pitch,matrix:projectWorldTransform(matrix,pitch)}))});n.children.forEach(c=>visit(c,matrix));}
        visit(runtime);result.frames.push({request,raw,nodes});
      }
      return stringifyProjectData(result);
    };
    const run=()=>session.browser.evaluate('('+capture.toString()+')('+JSON.stringify(original)+')');
    const first=await run(),second=await run();
    assert.equal(first,second,'Nested native capture must be byte deterministic');
    const expected=await readFile(new URL('./position-nested-before.json',import.meta.url),'utf8');
    assert.equal(first+'\n',expected,'Every measured nested trace byte is frozen');
    assert.deepEqual(JSON.parse(first),JSON.parse(expected),'Nested numeric structure retains every zero sign');
    console.log('POSITION_NESTED_MATCH '+first.length+' characters; three mutated hierarchy frames');
  });
});

/** Measure moving follow, zoom, pitch, bounds and seeded shake without a mock. */
test('Chromium measures dynamic camera before traces',{timeout:120000},async()=>{
  const frozen=await readFile(new URL('./z-core-baseline.test.js',import.meta.url),'utf8');
  const original=JSON.parse(frozen.match(/const original = (".*");/)[1]);
  await withBrowser(async session=>{
    const capture=async function(original){
      const {Node}=await import('/src/node.js');
      const {deserializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {toZUpTransform,toZUpBehavior,toZUpCameraConfig,toZUpCameraAction}=await import('/src/z-up-authored.js');
      const {toZUpVector}=await import('/src/z-up-basis.js');
      const {setCameraConfig,updateCamera,runtimeCameraView,runtimeCamera,executeCameraAction}=await import('/src/play-camera.js');
      const root=deserializeScene(original,name=>new Node(name));
      function admit(n){Object.assign(n.transform,toZUpTransform(n.transform));n.behaviors=Object.fromEntries(Object.entries(n.behaviors??{}).map(([k,v])=>[k,toZUpBehavior(v)]));n.children.forEach(admit);}
      admit(root);const target=root.children[1];
      const authored={enabled:true,followTarget:target.id,smoothingX:.25,smoothingY:.5,offsetX:3,offsetY:-7,zoom:1,pitch:0,bounds:{minX:-100,maxX:250,minY:-100,maxY:250},shake:{strength:12,duration:.5,seed:42}};
      setCameraConfig(root,toZUpCameraConfig({camera:authored}));
      const requests=[{dt:0,x:150,y:164,pitch:0},{dt:1/60,x:180,y:190,pitch:.4,action:{kind:'cameraZoomTo',zoom:2,duration:.5,easing:'linear'}},{dt:.25,x:400,y:350,pitch:-.6,action:{kind:'cameraShake'}},{dt:.25,x:-300,y:-200,pitch:0},{dt:.5,x:90,y:40,pitch:.4,action:{kind:'cameraMoveTo',x:120,y:80,duration:.5,easing:'easeIn'}},{dt:.25,x:90,y:40,pitch:-.6},{dt:.25,x:90,y:40,pitch:0,action:{kind:'cameraFollow',nodeId:target.id}}];
      const result={sourceChart:'authored-XY-old-depth',runtimeChart:'canonical-XZ-negative-Y-depth',admission:'explicit-disposable-basis-not-production-migration',rawSource:original,authored,frames:[]};
      for(const request of requests){
        Object.assign(target.transform.position,toZUpVector({x:request.x,y:request.y,z:-0}));
        setCameraConfig(root,{pitch:request.pitch});
        // Authored pitch initializes a play session. This capture also uses the
        // public mutable runtime camera for an explicit in-session pitch edit.
        runtimeCamera(root).pitch=request.pitch;
        const accepted=request.action?executeCameraAction(root,toZUpCameraAction(request.action)):null;
        const state=updateCamera(root,request.dt,806,606);
        result.frames.push({request,accepted,state:structuredClone(state),view:runtimeCameraView(root,806,606)});
      }
      return stringifyProjectData(result);
    };
    const run=()=>session.browser.evaluate('('+capture.toString()+')('+JSON.stringify(original)+')');
    const first=await run(),second=await run();
    assert.equal(first,second,'Dynamic native camera capture must be byte deterministic');
    const expected=await readFile(new URL('./position-camera-before.json',import.meta.url),'utf8');
    assert.equal(first+'\n',expected,'Every measured camera trace byte is frozen');
    assert.deepEqual(JSON.parse(first),JSON.parse(expected),'Camera numeric structure retains every zero sign');
    console.log('POSITION_CAMERA_MATCH '+first.length+' characters; seven dynamic camera frames');
  });
});

/**
 * Observe authored animation, variable bridges, moves, births and planar physics.
 * Every rig is disposable; raw authored envelopes precede explicit admission.
 * Production modules own all updates, contacts and sampled numeric state.
 */
test('Chromium measures broader authored system before traces',{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const capture=async function(){
      const {Node}=await import('/src/node.js');
      const {serializeScene,deserializeScene,snapshotNode}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {toZUpTransform,toZUpBehavior,toZUpGravity,toZUpJoints,toZUpClips,toZUpAuthoredAction,toZUpMoveAction,toZUpPositionReadAction}=await import('/src/z-up-authored.js');
      const {setClips,playAnimation,updateAnimations,animationState}=await import('/src/animation.js');
      const {createVariable,getVariable,copyPositionToVariables}=await import('/src/variables.js');
      const {update,startMove,copyBehavior,readQueueState}=await import('/src/systems/movement.js');
      const {runRules}=await import('/src/systems/rules.js');
      const {addJoint,jointPoints}=await import('/src/joints.js');
      const {collectTouches}=await import('/src/systems/collision.js');
      const pose=n=>({name:n.name,position:{...n.transform.position},rotation:{...n.transform.rotation},scale:{...n.transform.scale}});
      const make=name=>{const n=new Node(name);n.id=name;return n;};
      function rig(){const root=make('World'),actor=make('Actor');Object.assign(actor.transform.position,{x:7,y:-11,z:-0});root.addChild(actor);return {root,actor};}
      function admit(raw){const root=deserializeScene(raw,make);function visit(n){Object.assign(n.transform,toZUpTransform(n.transform));n.behaviors=Object.fromEntries(Object.entries(n.behaviors??{}).map(([k,v])=>[k,toZUpBehavior(v)]));n.children.forEach(visit);}visit(root);if(root.gravity!==undefined)root.gravity=toZUpGravity(root.gravity);if(root.joints!==undefined)root.joints=toZUpJoints(root.joints);if(root.clips!==undefined)root.clips=toZUpClips(root.clips);return root;}
      const result={sourceChart:'authored-XY-old-depth',runtimeChart:'canonical-XZ-negative-Y-depth',admission:'explicit-disposable-basis-not-production-migration',animationVariables:null,movementSpawn:null,forceServo:[],jointCollider:null};
      {
        const f=rig();createVariable(f.root,'observedX',-0);createVariable(f.root,'observedY',0);
        setClips(f.root,[{name:'Measured',loop:false,tracks:[{property:'x',keys:[{time:0,value:7,easing:'linear'},{time:1,value:31,easing:'linear'}]},{property:'y',keys:[{time:0,value:-11,easing:'linear'},{time:1,value:13,easing:'linear'}]}]}]);
        const raw=stringifyProjectData(serializeScene(f.root,'animation before')),root=admit(raw),actor=root.children[0];
        const request={kind:'copyPositionToVariables',nodeId:actor.id,xVariable:'observedX',yVariable:'observedY'},leaf=toZUpPositionReadAction(request);
        const accepted=playAnimation(root,actor,'Measured'),frames=[];
        for(const dt of [0,.25,.25,.5,.25]){updateAnimations(root,dt);const copied=copyPositionToVariables(root,leaf.nodeId,leaf.xVariable,leaf.yVariable,leaf.zVariable,leaf.multipliers);frames.push({dt,copied,pose:pose(actor),state:structuredClone(animationState(actor)),variables:{x:getVariable(root,'observedX'),y:getVariable(root,'observedY')}});}
        result.animationVariables={raw,request,accepted,frames};
      }
      {
        const f=rig(),birth=make('Birth');birth.shape={kind:'circle',r:2,color:'#123456'};
        const raw=stringifyProjectData(serializeScene(f.root,'movement birth before')),root=admit(raw),actor=root.children[0];
        const spawn={kind:'spawn',template:snapshotNode(birth),atOwner:true,space:'local',x:3,y:-4,initialVelocity:{x:2,y:3,z:-0}};
        actor.rules=[{id:'measured-birth',when:{kind:'worldStart'},then:toZUpAuthoredAction(spawn)}];runRules(root,[],true);
        const move={kind:'moveBy',dx:12,dy:-6,seconds:1,easing:'linear'},accepted=startMove(actor,toZUpMoveAction(move)),frames=[];
        for(const dt of [0,.25,.25,.5,.25]){update(root,dt);frames.push({dt,nodes:root.children.map(n=>({pose:pose(n),behaviors:structuredClone(n.behaviors??{})})),queue:readQueueState(actor)});}
        result.movementSpawn={raw,spawn,move,accepted,frames};
      }
      for(const servo of [false,true]){
        const f=rig();f.root.gravity={x:2,y:9,z:0};f.root.transform.rotation.z=.2;f.actor.shape={kind:'circle',r:2,color:'#ffffff'};
        f.actor.behaviors={drift:{kind:'drift',vx:2,vy:-3,vz:-0},physics:copyBehavior({kind:'physics',mass:2,gravityScale:.75,...(servo?{positionServo:{enabled:true,target:{x:30,y:40,z:0},speed:120,strength:360}}:{})})};
        const raw=stringifyProjectData(serializeScene(f.root,'force servo before')),root=admit(raw),actor=root.children[0],frames=[];
        for(const dt of [0,1/60,1/30,.25,.5]){update(root,dt);frames.push({dt,pose:pose(actor),behaviors:structuredClone(actor.behaviors)});}
        result.forceServo.push({servo,raw,frames});
      }
      {
        const f=rig(),other=make('Other');Object.assign(f.actor.transform.position,{x:0,y:0,z:0});Object.assign(other.transform.position,{x:8,y:0,z:0});f.root.addChild(other);
        for(const [n,mass] of [[f.actor,1],[other,3]]){n.shape={kind:'circle',r:5,color:'#ffffff'};n.behaviors={physics:copyBehavior({kind:'physics',mass,gravityScale:0})};}
        addJoint(f.root,{name:'Measured link',kind:'RIGID',a:{nodeId:'Actor',x:0,y:0,z:0},b:{nodeId:'Other',x:0,y:0,z:0},distance:8});
        const raw=stringifyProjectData(serializeScene(f.root,'joint collider before')),root=admit(raw),frames=[];
        for(const dt of [0,1/60,1/60,1/30,.25]){update(root,dt);const touches=collectTouches(root,dt);frames.push({dt,nodes:root.children.map(n=>({pose:pose(n),behaviors:structuredClone(n.behaviors??{})})),points:jointPoints(root,root.joints[0]),contacts:touches.map(pair=>pair.map(n=>n.name))});}
        result.jointCollider={raw,frames};
      }
      return stringifyProjectData(result);
    };
    const run=()=>session.browser.evaluate('('+capture.toString()+')()');
    const first=await run();
    // Queue segment identities belong to an actual process session. Restart the
    // browser, not a module cache, before the independent literal recapture.
    await session.restart();const second=await run();
    assert.equal(first,second,'Broader fresh-process system captures must be byte deterministic');
    const expected=await readFile(new URL('./position-systems-before.json',import.meta.url),'utf8');
    assert.equal(first+'\n',expected,'Every broader measured system byte is frozen');
    assert.deepEqual(JSON.parse(first),JSON.parse(expected),'Broader numeric structure retains every zero sign');
    console.log('POSITION_SYSTEMS_MATCH '+first.length+' characters; animation variables movement spawn force servo joint and collider paths');
  });
});

/**
 * Report actual editor startup without a test-only basis admission shim.
 * A green diagnostic is not migration acceptance: the emitted verdict is data.
 * This isolated profile never touches the standing workspace or its backups.
 */
test('Chromium reports production startup replay chart without admission',{timeout:120000},async()=>{
  const frozen=await readFile(new URL('./z-core-baseline.test.js',import.meta.url),'utf8');
  const original=JSON.parse(frozen.match(/const original = (".*");/)[1]);
  const expected=JSON.parse(await readFile(new URL('./position-persistence-before.json',import.meta.url),'utf8'));
  await withBrowser(async session=>{
    await session.browser.evaluate('localStorage.setItem("gkiln.workspace",'+JSON.stringify(original)+')');
    await session.restart();
    const read=()=>session.browser.evaluate('(async()=>{const {stringifyProjectData}=await import("/src/project-json.js");const project=gkilnCreation.inspect().project,nodes=[];function visit(n){nodes.push({name:n.name,position:n.position,rotation:n.rotation,scale:n.scale});n.children.forEach(visit);}visit(project.world);return stringifyProjectData({publishedSchema:project.schemaVersion,nodes,childCount:project.world.children.length,stored:localStorage.getItem("gkiln.workspace")});})()');
    const first=await read();await session.restart();const second=await read();
    assert.equal(first,second,'Production startup replay must survive a real process restart');
    // The old source has no root ID. The editor assigns a fresh session ID;
    // position observations select poses, while the entire raw source stays exact.
    const observed=JSON.parse(first),nodes=observed.nodes;
    // Exact leaf comparisons report the gate honestly. They do not repair zeros
    // or make the old production chart pretend to be an admitted runtime chart.
    const same=(a,b)=>{if(typeof a!==typeof b)return false;if(a===null||typeof a!=='object')return Object.is(a,b);const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));};
    console.log('POSITION_PRODUCTION_REPLAY '+JSON.stringify({manualAdmission:false,publishedSchema:observed.publishedSchema,canonicalRuntimeMatch:same(nodes,expected.runtime.nodes),wall:nodes.find(n=>n.name==='Wall'),expectedCanonicalWall:expected.runtime.nodes.find(n=>n.name==='Wall')}));
    assert.equal(observed.childCount,3,'Production replay must not inject an existing-project floor');
  });
});

/**
 * Measure recursive captured births and dormant presets at the chart boundary.
 * Frozen old admission owns source validity. Production may reject that chart.
 * A prepared candidate is data only, not a canonical runtime replay claim.
 */
test('Chromium measures recursive birth and unused preset persistence',{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const capture=async function(){
      const {Node}=await import('/src/node.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {validateSchema17Project}=await import('/src/schema17-project-codec.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {prepareZUpAuthoredProject}=await import('/src/z-up-authored.js');
      const make=name=>{const n=new Node(name);n.id=name;return n;};
      const rule=then=>({id:'birth-rule',when:{kind:'worldStart'},then});
      const node=(id,position)=>({id,name:id,tags:[],position,behaviors:[],rules:[],children:[]});
      const zeros=value=>{const out=[];function visit(v,path){if(typeof v==='number'&&v===0)out.push({path,negative:Object.is(v,-0)});else if(v&&typeof v==='object')for(const [key,child]of Object.entries(v))visit(child,path+'.'+key);}visit(value,'$');return out;};
      const result={sourceChart:'authored-XY-old-depth',saveChart:'authored-XY-old-depth',candidateChart:'canonical-XZ-negative-Y-depth',candidateAdmission:'prepared-payload-not-production-runtime',cases:[]};
      for(const positionalLeaf of [false,true]){
        const source=serializeScene(make('Recursive world'),'recursive persistence before');
        const birth=node('Captured birth',{x:7,y:-11,z:-0}),inner=node('Inner birth',{x:-0,y:0,z:5});
        if(positionalLeaf)inner.rules=[rule({kind:'moveBy',dx:-0,dy:0,seconds:1,easing:'linear'})];
        birth.rules=[rule({kind:'spawn',template:inner,x:-0,y:0,atOwner:true,space:'local'})];
        source.world=node('Recursive world',{x:-0,y:0,z:-0});
        source.world.rules=[rule({kind:'spawn',template:birth,x:3,y:-4,atOwner:true,space:'local',initialVelocity:{x:-0,y:2,z:-0}})];
        source.sequencePresets=[{id:'unused-birth',name:'Unused birth',actions:[{kind:'spawn',template:birth,x:-0,y:0},...(positionalLeaf?[{kind:'moveBy',dx:-0,dy:0,seconds:1,easing:'linear'}]:[])]}];
        validateSchema17Project(source);
        const raw=stringifyProjectData(source),candidate=prepareZUpAuthoredProject(source);
        if(stringifyProjectData(source)!==raw)throw new Error('Candidate preparation mutated source');
        let production;
        try{
          const saved=stringifyProjectData(serializeScene(deserializeScene(raw,make),source.name));
          const resaved=stringifyProjectData(serializeScene(deserializeScene(saved,make),source.name));
          if(saved!==resaved)throw new Error('Recursive production save doors disagree');
          production={accepted:true,saved,resaved,zeroSigns:{saved:zeros(JSON.parse(saved)),resaved:zeros(JSON.parse(resaved))}};
        }catch(error){production={accepted:false,error:error.message};}
        if(production.accepted===positionalLeaf)throw new Error('Observed production chart gate changed; review before updating golden');
        if(positionalLeaf&&production.error!=='Invalid sequence preset action data.')throw new Error(production.error);
        result.cases.push({positionalLeaf,raw,candidate,zeroSigns:{source:zeros(source),candidate:zeros(candidate)},production});
      }
      return stringifyProjectData(result);
    };
    const run=()=>session.browser.evaluate('('+capture.toString()+')()');
    const first=await run(),second=await run();
    assert.equal(first,second,'Repeated recursive persistence measurement retains every byte');
    console.log('POSITION_RECURSIVE_PERSISTENCE '+first);
  });
});
    
