/**
 * Actual Chromium acceptance for mounted persistence doors. The operating-system
 * browser is a test tool, not an engine dependency. CI must provide Chrome.
 * No substitute DOM, module-cache reset, skipped case or zero tolerance is used.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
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
  // Observe process ownership without delaying shutdown or changing its verdict.
  const launchedAt = performance.now(), processEvents = [];
  const observeProcess = (event, detail = {}) => processEvents.push({
    event, elapsedMs: performance.now() - launchedAt, pid: child.pid,
    exitCode: child.exitCode, signalCode: child.signalCode, ...detail
  });
  child.on('spawn', () => observeProcess('spawn'));
  child.on('exit', (code, signal) => observeProcess('exit', { code, signal }));
  child.on('close', (code, signal) => observeProcess('close', { code, signal }));
  child.on('error', error => observeProcess('error', { message: error.message }));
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
      observeProcess('shutdown-request', { pendingRequests: pending.size,
        socketState: socket.readyState });
      const timer = setTimeout(() => { forced = true;
        observeProcess('shutdown-deadline', { pendingRequests: pending.size,
          socketState: socket.readyState, stderr: output });
        child.kill('SIGKILL'); }, 5000);
      try {
        if (child.exitCode === null && child.signalCode === null) {
          // Browser.close may end its transport before acknowledging the request.
          // Process exit, not that optional acknowledgement, certifies shutdown.
          void send('Browser.close').then(
            () => observeProcess('browser-close-ack'),
            error => observeProcess('browser-close-error', { message: error.message }));
          await exited;
        }
      } finally {
        clearTimeout(timer); socket.close();
        for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error('Browser closed')); }
        pending.clear();
      }
      // Raw observations precede the unchanged assertion, including on failure.
      observeProcess('shutdown-result', { forced, stderr: output });
      console.error('MAGNETIC_PROCESS_EXIT ' + JSON.stringify({ profile,
        events: processEvents }));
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

/** Native target ties retain code-unit ownership through live mutations.
 * Expected X corrections are literal geometry, not the production resolver.
 * Vertical signed zero is checked with Object.is and never normalized.
 */
for(const pitch of [0,.4,-.6])for(const releaseControl of [false,true])
test('Chromium target tie ownership '+JSON.stringify({pitch,releaseControl}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),errors=[],events=[],requests=[];let begins=0;
      state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const moving=state.addNode('rect',{x:100,y:100}),a=state.addNode('rect',{x:152,y:250}),b=state.addNode('rect',{x:104,y:250});
      moving.id='moving';a.id='a-target';b.id='b-target';
      for(const node of [moving,a,b]){node.shape.w=20;node.shape.h=20;node.transform.position.y=-0;}
      // A binary power origin survives the projected parent inverse exactly.
      // Assert the requested X too, so near-ties cannot masquerade as ties.
      const move=state.moveNode.bind(state);state.moveNode=(node,point,placement)=>{requests.push({id:node.id,x:point.x,y:point.y});return move(node,point,placement);};
      state.selectNode(moving);
      doc.defaultView.addEventListener('error',event=>errors.push({message:event.message,stack:event.error?.stack}));
      const api=createEditorUI(doc,state,{view:{x:0,y:0,zoom:1,pitch},error:message=>errors.push(message),beginGesture:()=>begins++});
      state.setEditorSettings({snapEnabled:true,gridSize:1,gridType:'square',nodeSnapThreshold:6});
      doc.querySelector('[data-tool=move]').click();
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','gotpointercapture'])doc.addEventListener(type,e=>events.push({type,trusted:e.isTrusted,id:e.pointerId,x:e.clientX,y:e.clientY,ctrl:e.ctrlKey,shift:e.shiftKey,buttons:e.buttons,target:e.target.id}),true);
      globalThis.tieProbe={state,moving,a,b,api,errors,events,requests,begins:()=>begins};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      return {x:outer.left+box.left+100,y:outer.top+box.top+Math.cos(pitch)*100};
    }.toString()+')('+pitch+')');
    let held=false;
    const send=async(type,dx,dy,modifiers=0)=>{
      const before=await session.browser.evaluate('tieProbe.events.length');
      await session.browser.send('Input.dispatchMouseEvent',{type,x:prepared.x+dx,y:prepared.y+dy,modifiers,button:type==='mouseMoved'&&!held?'none':'left',buttons:type==='mouseReleased'?0:type==='mousePressed'||held?1:0,clickCount:type==='mouseMoved'?0:1});
      // DevTools acknowledgement is not native callback delivery. Wait only on
      // the trusted event, never on a desired authored result or guide.
      if(type==='mousePressed')held=true;if(type==='mouseReleased')held=false;
      const nativeType={mouseMoved:'pointermove',mousePressed:'pointerdown',mouseReleased:'pointerup'}[type];
      await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(tieProbe.events.slice('+before+').some(e=>e.type==='+JSON.stringify(nativeType)+'))return;await new Promise(r=>setTimeout(r,20));}throw new Error("Native tie sample was not delivered");})()');
    };
    const observe=()=>session.browser.evaluate('(()=>{const f=tieProbe;return {x:f.moving.transform.position.x,signed:[f.moving,f.a,f.b].every(n=>Object.is(n.transform.position.y,-0)),guides:f.state.snapGuides,errors:f.errors,begins:f.begins(),events:f.events,requests:f.requests};})()');
    const verify=async(x,target,correction)=>{const result=await observe();console.log('MAGNETIC_SAMPLE',JSON.stringify(result));assert.equal(result.requests.at(-1)?.x,128,'The requested canonical X must be an exact tie origin');assert.equal(result.x,x);assert.equal(result.signed,true);assert.deepEqual(result.errors,[]);assert.equal(result.begins,1);const guide=result.guides.find(g=>g.axis==='x');if(target){assert.equal(guide?.targetId,target);assert.equal(guide.correction,correction);}else assert.deepEqual(result.guides,[]);};
    await send('mouseMoved',0,0);await send('mousePressed',0,0);
    await send('mouseMoved',28,0);await verify(132,'a-target',4);
    await session.browser.evaluate('tieProbe.state.root.children.reverse()');
    await send('mouseMoved',28,1,2);await verify(128,null);
    await session.browser.evaluate('tieProbe.a.transform.position.x=154');
    await send('mouseMoved',28,0);await verify(124,'b-target',-4);
    await session.browser.evaluate('tieProbe.a.transform.position.x=152;tieProbe.state.root.children.reverse()');
    await send('mouseMoved',28,1,8);await verify(132,'a-target',4);
    await send('mouseReleased',29,0,releaseControl?2:0);
    const end=await observe();assert.equal(end.x,releaseControl?129:132);assert.equal(end.signed,true);assert.deepEqual(end.errors,[]);assert.equal(end.begins,1);assert.ok(end.events.every(e=>e.trusted));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.shift));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.ctrl));assert.equal(end.events.filter(e=>e.type==='pointerup').length,1);
  });
});

/** Native anchor ties retain target then moving anchor order through mutations.
 * Expected X corrections are literal geometry, not the production resolver.
 * Vertical signed zero is checked with Object.is and never normalized.
 */
for(const pitch of [0,.4,-.6])for(const releaseControl of [false,true])
test('Chromium anchor tie ownership '+JSON.stringify({pitch,releaseControl}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),errors=[],events=[],requests=[];let begins=0;
      state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const moving=state.addNode('rect',{x:100,y:100}),a=state.addNode('rect',{x:133,y:250}),b=state.addNode('rect',{x:400,y:250});
      moving.id='moving';a.id='a-target';b.id='b-target';
      for(const node of [moving,a,b]){node.shape.w=20;node.shape.h=20;node.transform.position.y=-0;}
      a.shape.w=40;
      // A binary power origin survives the projected parent inverse exactly.
      // Assert the requested X too, so near-ties cannot masquerade as ties.
      const move=state.moveNode.bind(state);state.moveNode=(node,point,placement)=>{requests.push({id:node.id,x:point.x,y:point.y});return move(node,point,placement);};
      state.selectNode(moving);
      doc.defaultView.addEventListener('error',event=>errors.push({message:event.message,stack:event.error?.stack}));
      const api=createEditorUI(doc,state,{view:{x:0,y:0,zoom:1,pitch},error:message=>errors.push(message),beginGesture:()=>begins++});
      state.setEditorSettings({snapEnabled:true,gridSize:1,gridType:'square',nodeSnapThreshold:6});
      doc.querySelector('[data-tool=move]').click();
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','gotpointercapture'])doc.addEventListener(type,e=>events.push({type,trusted:e.isTrusted,id:e.pointerId,x:e.clientX,y:e.clientY,ctrl:e.ctrlKey,shift:e.shiftKey,buttons:e.buttons,target:e.target.id}),true);
      globalThis.tieProbe={state,moving,a,b,api,errors,events,requests,begins:()=>begins};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      return {x:outer.left+box.left+100,y:outer.top+box.top+Math.cos(pitch)*100};
    }.toString()+')('+pitch+')');
    let held=false;
    const send=async(type,dx,dy,modifiers=0)=>{
      const before=await session.browser.evaluate('tieProbe.events.length');
      await session.browser.send('Input.dispatchMouseEvent',{type,x:prepared.x+dx,y:prepared.y+dy,modifiers,button:type==='mouseMoved'&&!held?'none':'left',buttons:type==='mouseReleased'?0:type==='mousePressed'||held?1:0,clickCount:type==='mouseMoved'?0:1});
      // DevTools acknowledgement is not native callback delivery. Wait only on
      // the trusted event, never on a desired authored result or guide.
      if(type==='mousePressed')held=true;if(type==='mouseReleased')held=false;
      const nativeType={mouseMoved:'pointermove',mousePressed:'pointerdown',mouseReleased:'pointerup'}[type];
      await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(tieProbe.events.slice('+before+').some(e=>e.type==='+JSON.stringify(nativeType)+'))return;await new Promise(r=>setTimeout(r,20));}throw new Error("Native tie sample was not delivered");})()');
    };
    const observe=()=>session.browser.evaluate('(()=>{const f=tieProbe;return {x:f.moving.transform.position.x,signed:[f.moving,f.a,f.b].every(n=>Object.is(n.transform.position.y,-0)),guides:f.state.snapGuides,errors:f.errors,begins:f.begins(),events:f.events,requests:f.requests};})()');
    const verify=async(x,target,correction)=>{const result=await observe();console.log('MAGNETIC_SAMPLE',JSON.stringify(result));assert.equal(result.requests.at(-1)?.x,128,'The requested canonical X must be an exact tie origin');assert.equal(result.x,x);assert.equal(result.signed,true);assert.deepEqual(result.errors,[]);assert.equal(result.begins,1);const guide=result.guides.find(g=>g.axis==='x');if(target){assert.equal(guide?.targetId,target);assert.equal(guide.correction,correction);}else assert.deepEqual(result.guides,[]);};
    await send('mouseMoved',0,0);await send('mousePressed',0,0);
    await send('mouseMoved',28,0);await verify(123,'a-target',-5);
    await session.browser.evaluate('tieProbe.state.root.children.reverse()');
    await send('mouseMoved',28,1,2);await verify(128,null);
    await session.browser.evaluate('tieProbe.a.shape.w=20');
    await send('mouseMoved',28,0);await verify(133,'a-target',5);
    await session.browser.evaluate('tieProbe.a.shape.w=40;tieProbe.state.root.children.reverse()');
    await send('mouseMoved',28,1,8);await verify(123,'a-target',-5);
    await send('mouseReleased',29,0,releaseControl?2:0);
    const end=await observe();assert.equal(end.x,releaseControl?129:133);assert.equal(end.signed,true);assert.deepEqual(end.errors,[]);assert.equal(end.begins,1);assert.ok(end.events.every(e=>e.trusted));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.shift));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.ctrl));assert.equal(end.events.filter(e=>e.type==='pointerup').length,1);
  });
});

/** Native vertical target ties retain code-unit ownership through live mutations.
 * Expected canonical height corrections are literal geometry, not the production resolver.
 * Vertical signed zero is checked with Object.is and never normalized.
 */
for(const pitch of [0,.4,-.6])for(const releaseControl of [false,true])
test('Chromium vertical target tie ownership '+JSON.stringify({pitch,releaseControl}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),errors=[],events=[],requests=[];let begins=0;
      state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const moving=state.addNode('rect',{x:100,y:100}),a=state.addNode('rect',{x:250,y:152}),b=state.addNode('rect',{x:250,y:104});
      moving.id='moving';a.id='a-target';b.id='b-target';
      for(const node of [moving,a,b]){node.shape.w=20;node.shape.h=20;node.transform.position.y=-0;}
      // Reciprocal camera zoom retains native integer pointer samples at each pitch.
      // The projected parent inverse must still deliver the literal height 128.
      // Assert the requested height too, so near-ties cannot masquerade as ties.
      const move=state.moveNode.bind(state);state.moveNode=(node,point,placement)=>{requests.push({id:node.id,x:point.x,y:point.y});return move(node,point,placement);};
      state.selectNode(moving);
      doc.defaultView.addEventListener('error',event=>errors.push({message:event.message,stack:event.error?.stack}));
      const api=createEditorUI(doc,state,{view:{x:0,y:0,zoom:1/Math.cos(pitch),pitch},error:message=>errors.push(message),beginGesture:()=>begins++});
      state.setEditorSettings({snapEnabled:true,gridSize:1,gridType:'square',nodeSnapThreshold:6});
      doc.querySelector('[data-tool=move]').click();
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','gotpointercapture'])doc.addEventListener(type,e=>events.push({type,trusted:e.isTrusted,id:e.pointerId,x:e.clientX,y:e.clientY,ctrl:e.ctrlKey,shift:e.shiftKey,buttons:e.buttons,target:e.target.id}),true);
      globalThis.tieProbe={state,moving,a,b,api,errors,events,requests,begins:()=>begins};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      return {x:outer.left+box.left+100/Math.cos(pitch),y:outer.top+box.top+100};
    }.toString()+')('+pitch+')');
    let held=false;
    const send=async(type,dx,dy,modifiers=0)=>{
      const before=await session.browser.evaluate('tieProbe.events.length');
      await session.browser.send('Input.dispatchMouseEvent',{type,x:prepared.x+dy,y:prepared.y+dx,modifiers,button:type==='mouseMoved'&&!held?'none':'left',buttons:type==='mouseReleased'?0:type==='mousePressed'||held?1:0,clickCount:type==='mouseMoved'?0:1});
      // DevTools acknowledgement is not native callback delivery. Wait only on
      // the trusted event, never on a desired authored result or guide.
      if(type==='mousePressed')held=true;if(type==='mouseReleased')held=false;
      const nativeType={mouseMoved:'pointermove',mousePressed:'pointerdown',mouseReleased:'pointerup'}[type];
      await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(tieProbe.events.slice('+before+').some(e=>e.type==='+JSON.stringify(nativeType)+'))return;await new Promise(r=>setTimeout(r,20));}throw new Error("Native tie sample was not delivered");})()');
    };
    const observe=()=>session.browser.evaluate('(()=>{const f=tieProbe;return {x:-f.moving.transform.position.z,signed:[f.moving,f.a,f.b].every(n=>Object.is(n.transform.position.y,-0)),guides:f.state.snapGuides,errors:f.errors,begins:f.begins(),events:f.events,requests:f.requests};})()');
    const verify=async(x,target,correction)=>{const result=await observe();console.log('VERTICAL_MAGNETIC_SAMPLE',JSON.stringify(result));assert.equal(result.requests.at(-1)?.y,128,'The requested canonical height must be an exact tie origin');assert.equal(result.x,x);assert.equal(result.signed,true);assert.deepEqual(result.errors,[]);assert.equal(result.begins,1);const guide=result.guides.find(g=>g.axis==='y');if(target){assert.equal(guide?.targetId,target);assert.equal(guide.correction,correction);}else assert.deepEqual(result.guides,[]);};
    await send('mouseMoved',0,0);await send('mousePressed',0,0);
    await send('mouseMoved',28,0);await verify(132,'a-target',4);
    await session.browser.evaluate('tieProbe.state.root.children.reverse()');
    await send('mouseMoved',28,1,2);await verify(128,null);
    await session.browser.evaluate('tieProbe.a.transform.position.z=-154');
    await send('mouseMoved',28,0);await verify(124,'b-target',-4);
    await session.browser.evaluate('tieProbe.a.transform.position.z=-152;tieProbe.state.root.children.reverse()');
    await send('mouseMoved',28,1,8);await verify(132,'a-target',4);
    await send('mouseReleased',29,0,releaseControl?2:0);
    const end=await observe();assert.equal(end.x,releaseControl?129:132);assert.equal(end.signed,true);assert.deepEqual(end.errors,[]);assert.equal(end.begins,1);assert.ok(end.events.every(e=>e.trusted));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.shift));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.ctrl));assert.equal(end.events.filter(e=>e.type==='pointerup').length,1);
  });
});

/** Native vertical anchor ties retain target then moving anchor order through mutations.
 * Expected canonical height corrections are literal geometry, not the production resolver.
 * Vertical signed zero is checked with Object.is and never normalized.
 */
for(const pitch of [0,.4,-.6])for(const releaseControl of [false,true])
test('Chromium vertical anchor tie ownership '+JSON.stringify({pitch,releaseControl}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),errors=[],events=[],requests=[];let begins=0;
      state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const moving=state.addNode('rect',{x:100,y:100}),a=state.addNode('rect',{x:250,y:133}),b=state.addNode('rect',{x:250,y:400});
      moving.id='moving';a.id='a-target';b.id='b-target';
      for(const node of [moving,a,b]){node.shape.w=20;node.shape.h=20;node.transform.position.y=-0;}
      a.shape.h=40;
      // Reciprocal camera zoom retains native integer pointer samples at each pitch.
      // The projected parent inverse must still deliver the literal height 128.
      // Assert the requested height too, so near-ties cannot masquerade as ties.
      const move=state.moveNode.bind(state);state.moveNode=(node,point,placement)=>{requests.push({id:node.id,x:point.x,y:point.y});return move(node,point,placement);};
      state.selectNode(moving);
      doc.defaultView.addEventListener('error',event=>errors.push({message:event.message,stack:event.error?.stack}));
      const api=createEditorUI(doc,state,{view:{x:0,y:0,zoom:1/Math.cos(pitch),pitch},error:message=>errors.push(message),beginGesture:()=>begins++});
      state.setEditorSettings({snapEnabled:true,gridSize:1,gridType:'square',nodeSnapThreshold:6});
      doc.querySelector('[data-tool=move]').click();
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','gotpointercapture'])doc.addEventListener(type,e=>events.push({type,trusted:e.isTrusted,id:e.pointerId,x:e.clientX,y:e.clientY,ctrl:e.ctrlKey,shift:e.shiftKey,buttons:e.buttons,target:e.target.id}),true);
      globalThis.tieProbe={state,moving,a,b,api,errors,events,requests,begins:()=>begins};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      return {x:outer.left+box.left+100/Math.cos(pitch),y:outer.top+box.top+100};
    }.toString()+')('+pitch+')');
    let held=false;
    const send=async(type,dx,dy,modifiers=0)=>{
      const before=await session.browser.evaluate('tieProbe.events.length');
      await session.browser.send('Input.dispatchMouseEvent',{type,x:prepared.x+dy,y:prepared.y+dx,modifiers,button:type==='mouseMoved'&&!held?'none':'left',buttons:type==='mouseReleased'?0:type==='mousePressed'||held?1:0,clickCount:type==='mouseMoved'?0:1});
      // DevTools acknowledgement is not native callback delivery. Wait only on
      // the trusted event, never on a desired authored result or guide.
      if(type==='mousePressed')held=true;if(type==='mouseReleased')held=false;
      const nativeType={mouseMoved:'pointermove',mousePressed:'pointerdown',mouseReleased:'pointerup'}[type];
      await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(tieProbe.events.slice('+before+').some(e=>e.type==='+JSON.stringify(nativeType)+'))return;await new Promise(r=>setTimeout(r,20));}throw new Error("Native tie sample was not delivered");})()');
    };
    const observe=()=>session.browser.evaluate('(()=>{const f=tieProbe;return {x:-f.moving.transform.position.z,signed:[f.moving,f.a,f.b].every(n=>Object.is(n.transform.position.y,-0)),guides:f.state.snapGuides,errors:f.errors,begins:f.begins(),events:f.events,requests:f.requests};})()');
    const verify=async(x,target,correction)=>{const result=await observe();console.log('VERTICAL_MAGNETIC_SAMPLE',JSON.stringify(result));assert.equal(result.requests.at(-1)?.y,128,'The requested canonical height must be an exact tie origin');assert.equal(result.x,x);assert.equal(result.signed,true);assert.deepEqual(result.errors,[]);assert.equal(result.begins,1);const guide=result.guides.find(g=>g.axis==='y');if(target){assert.equal(guide?.targetId,target);assert.equal(guide.correction,correction);}else assert.deepEqual(result.guides,[]);};
    await send('mouseMoved',0,0);await send('mousePressed',0,0);
    await send('mouseMoved',28,0);await verify(123,'a-target',-5);
    await session.browser.evaluate('tieProbe.state.root.children.reverse()');
    await send('mouseMoved',28,1,2);await verify(128,null);
    await session.browser.evaluate('tieProbe.a.shape.h=20');
    await send('mouseMoved',28,0);await verify(133,'a-target',5);
    await session.browser.evaluate('tieProbe.a.shape.h=40;tieProbe.state.root.children.reverse()');
    await send('mouseMoved',28,1,8);await verify(123,'a-target',-5);
    await send('mouseReleased',29,0,releaseControl?2:0);
    const end=await observe();assert.equal(end.x,releaseControl?129:133);assert.equal(end.signed,true);assert.deepEqual(end.errors,[]);assert.equal(end.begins,1);assert.ok(end.events.every(e=>e.trusted));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.shift));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.ctrl));assert.equal(end.events.filter(e=>e.type==='pointerup').length,1);
  });
});

/** Native vertical target ties retain code-unit ownership through live mutations.
 * Expected canonical height corrections are literal geometry, not the production resolver.
 * Vertical signed zero is checked with Object.is and never normalized.
 */
for(const pitch of [0,.4,-.6])for(const releaseControl of [false,true])
test('Chromium unit-zoom vertical target tie ownership '+JSON.stringify({pitch,releaseControl}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),errors=[],events=[],requests=[];let begins=0;
      state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const moving=state.addNode('rect',{x:100,y:128}),a=state.addNode('rect',{x:250,y:152}),b=state.addNode('rect',{x:250,y:104});
      moving.id='moving';a.id='a-target';b.id='b-target';
      for(const node of [moving,a,b]){node.shape.w=20;node.shape.h=20;node.transform.position.y=-0;}
      // Native pitched pointer coordinates are quantized at ordinary unit zoom.
      // Keep their delivered height fixed while changing tie ownership.
      // A one-pixel release tests literal inverse-pitch input before grid rounding.
      // Control suppresses magnets, not the independent one-unit grid.
      // Assert the requested height too, so near-ties cannot masquerade as ties.
      const move=state.moveNode.bind(state);state.moveNode=(node,point,placement)=>{requests.push({id:node.id,x:point.x,y:point.y});return move(node,point,placement);};
      state.selectNode(moving);
      doc.defaultView.addEventListener('error',event=>errors.push({message:event.message,stack:event.error?.stack}));
      const api=createEditorUI(doc,state,{view:{x:0,y:0,zoom:1,pitch},error:message=>errors.push(message),beginGesture:()=>begins++});
      state.setEditorSettings({snapEnabled:true,gridSize:1,gridType:'square',nodeSnapThreshold:6});
      doc.querySelector('[data-tool=move]').click();
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','gotpointercapture'])doc.addEventListener(type,e=>events.push({type,trusted:e.isTrusted,id:e.pointerId,x:e.clientX,y:e.clientY,ctrl:e.ctrlKey,shift:e.shiftKey,buttons:e.buttons,target:e.target.id}),true);
      globalThis.tieProbe={state,moving,a,b,api,errors,events,requests,begins:()=>begins};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      return {x:outer.left+box.left+100,y:outer.top+box.top+Math.cos(pitch)*128};
    }.toString()+')('+pitch+')');
    let held=false;
    const send=async(type,dx,dy,modifiers=0)=>{
      const before=await session.browser.evaluate('tieProbe.events.length');
      await session.browser.send('Input.dispatchMouseEvent',{type,x:prepared.x+dy,y:prepared.y+dx,modifiers,button:type==='mouseMoved'&&!held?'none':'left',buttons:type==='mouseReleased'?0:type==='mousePressed'||held?1:0,clickCount:type==='mouseMoved'?0:1});
      // DevTools acknowledgement is not native callback delivery. Wait only on
      // the trusted event, never on a desired authored result or guide.
      if(type==='mousePressed')held=true;if(type==='mouseReleased')held=false;
      const nativeType={mouseMoved:'pointermove',mousePressed:'pointerdown',mouseReleased:'pointerup'}[type];
      await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(tieProbe.events.slice('+before+').some(e=>e.type==='+JSON.stringify(nativeType)+'))return;await new Promise(r=>setTimeout(r,20));}throw new Error("Native tie sample was not delivered");})()');
    };
    const observe=()=>session.browser.evaluate('(()=>{const f=tieProbe;return {x:-f.moving.transform.position.z,signed:[f.moving,f.a,f.b].every(n=>Object.is(n.transform.position.y,-0)),guides:f.state.snapGuides,errors:f.errors,begins:f.begins(),events:f.events,requests:f.requests};})()');
    const verify=async(x,target,correction)=>{const result=await observe();console.log('UNIT_ZOOM_VERTICAL_SAMPLE',JSON.stringify(result));assert.equal(result.requests.at(-1)?.y,128,'The requested canonical height must be an exact tie origin');assert.equal(result.x,x);assert.equal(result.signed,true);assert.deepEqual(result.errors,[]);assert.equal(result.begins,1);const guide=result.guides.find(g=>g.axis==='y');if(target){assert.equal(guide?.targetId,target);assert.equal(guide.correction,correction);}else assert.deepEqual(result.guides,[]);};
    await send('mouseMoved',0,0);await send('mousePressed',0,0);
    await send('mouseMoved',0,1);await verify(132,'a-target',4);
    await session.browser.evaluate('tieProbe.state.root.children.reverse()');
    await send('mouseMoved',0,2,2);await verify(128,null);
    await session.browser.evaluate('tieProbe.a.transform.position.z=-154');
    await send('mouseMoved',0,1);await verify(124,'b-target',-4);
    await session.browser.evaluate('tieProbe.a.transform.position.z=-152;tieProbe.state.root.children.reverse()');
    await send('mouseMoved',0,2,8);await verify(132,'a-target',4);
    await send('mouseReleased',1,0,releaseControl?2:0);
    const end=await observe();console.log("UNIT_ZOOM_VERTICAL_RELEASE",JSON.stringify(end));assert.equal(end.requests.at(-1)?.y,({0:129,0.4:129.08570442838325,[-0.6]:129.21162831451232}[pitch]),"Native release inverse is literal before the independent unit grid");assert.equal(end.x,releaseControl?129:132);assert.equal(end.signed,true);assert.deepEqual(end.errors,[]);assert.equal(end.begins,1);assert.ok(end.events.every(e=>e.trusted));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.shift));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.ctrl));assert.equal(end.events.filter(e=>e.type==='pointerup').length,1);
  });
});

/** Native vertical anchor ties retain target then moving anchor order through mutations.
 * Expected canonical height corrections are literal geometry, not the production resolver.
 * Vertical signed zero is checked with Object.is and never normalized.
 */
for(const pitch of [0,.4,-.6])for(const releaseControl of [false,true])
test('Chromium unit-zoom vertical anchor tie ownership '+JSON.stringify({pitch,releaseControl}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),errors=[],events=[],requests=[];let begins=0;
      state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const moving=state.addNode('rect',{x:100,y:128}),a=state.addNode('rect',{x:250,y:133}),b=state.addNode('rect',{x:250,y:400});
      moving.id='moving';a.id='a-target';b.id='b-target';
      for(const node of [moving,a,b]){node.shape.w=20;node.shape.h=20;node.transform.position.y=-0;}
      a.shape.h=40;
      // Native pitched pointer coordinates are quantized at ordinary unit zoom.
      // Keep their delivered height fixed while changing tie ownership.
      // A one-pixel release tests literal inverse-pitch input before grid rounding.
      // Control suppresses magnets, not the independent one-unit grid.
      // Assert the requested height too, so near-ties cannot masquerade as ties.
      const move=state.moveNode.bind(state);state.moveNode=(node,point,placement)=>{requests.push({id:node.id,x:point.x,y:point.y});return move(node,point,placement);};
      state.selectNode(moving);
      doc.defaultView.addEventListener('error',event=>errors.push({message:event.message,stack:event.error?.stack}));
      const api=createEditorUI(doc,state,{view:{x:0,y:0,zoom:1,pitch},error:message=>errors.push(message),beginGesture:()=>begins++});
      state.setEditorSettings({snapEnabled:true,gridSize:1,gridType:'square',nodeSnapThreshold:6});
      doc.querySelector('[data-tool=move]').click();
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','gotpointercapture'])doc.addEventListener(type,e=>events.push({type,trusted:e.isTrusted,id:e.pointerId,x:e.clientX,y:e.clientY,ctrl:e.ctrlKey,shift:e.shiftKey,buttons:e.buttons,target:e.target.id}),true);
      globalThis.tieProbe={state,moving,a,b,api,errors,events,requests,begins:()=>begins};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      return {x:outer.left+box.left+100,y:outer.top+box.top+Math.cos(pitch)*128};
    }.toString()+')('+pitch+')');
    let held=false;
    const send=async(type,dx,dy,modifiers=0)=>{
      const before=await session.browser.evaluate('tieProbe.events.length');
      await session.browser.send('Input.dispatchMouseEvent',{type,x:prepared.x+dy,y:prepared.y+dx,modifiers,button:type==='mouseMoved'&&!held?'none':'left',buttons:type==='mouseReleased'?0:type==='mousePressed'||held?1:0,clickCount:type==='mouseMoved'?0:1});
      // DevTools acknowledgement is not native callback delivery. Wait only on
      // the trusted event, never on a desired authored result or guide.
      if(type==='mousePressed')held=true;if(type==='mouseReleased')held=false;
      const nativeType={mouseMoved:'pointermove',mousePressed:'pointerdown',mouseReleased:'pointerup'}[type];
      await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(tieProbe.events.slice('+before+').some(e=>e.type==='+JSON.stringify(nativeType)+'))return;await new Promise(r=>setTimeout(r,20));}throw new Error("Native tie sample was not delivered");})()');
    };
    const observe=()=>session.browser.evaluate('(()=>{const f=tieProbe;return {x:-f.moving.transform.position.z,signed:[f.moving,f.a,f.b].every(n=>Object.is(n.transform.position.y,-0)),guides:f.state.snapGuides,errors:f.errors,begins:f.begins(),events:f.events,requests:f.requests};})()');
    const verify=async(x,target,correction)=>{const result=await observe();console.log('UNIT_ZOOM_VERTICAL_SAMPLE',JSON.stringify(result));assert.equal(result.requests.at(-1)?.y,128,'The requested canonical height must be an exact tie origin');assert.equal(result.x,x);assert.equal(result.signed,true);assert.deepEqual(result.errors,[]);assert.equal(result.begins,1);const guide=result.guides.find(g=>g.axis==='y');if(target){assert.equal(guide?.targetId,target);assert.equal(guide.correction,correction);}else assert.deepEqual(result.guides,[]);};
    await send('mouseMoved',0,0);await send('mousePressed',0,0);
    await send('mouseMoved',0,1);await verify(123,'a-target',-5);
    await session.browser.evaluate('tieProbe.state.root.children.reverse()');
    await send('mouseMoved',0,2,2);await verify(128,null);
    await session.browser.evaluate('tieProbe.a.shape.h=20');
    await send('mouseMoved',0,1);await verify(133,'a-target',5);
    await session.browser.evaluate('tieProbe.a.shape.h=40;tieProbe.state.root.children.reverse()');
    await send('mouseMoved',0,2,8);await verify(123,'a-target',-5);
    await send('mouseReleased',1,0,releaseControl?2:0);
    const end=await observe();console.log("UNIT_ZOOM_VERTICAL_RELEASE",JSON.stringify(end));assert.equal(end.requests.at(-1)?.y,({0:129,0.4:129.08570442838325,[-0.6]:129.21162831451232}[pitch]),"Native release inverse is literal before the independent unit grid");assert.equal(end.x,releaseControl?129:133);assert.equal(end.signed,true);assert.deepEqual(end.errors,[]);assert.equal(end.begins,1);assert.ok(end.events.every(e=>e.trusted));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.shift));assert.ok(end.events.some(e=>e.type==='pointermove'&&e.ctrl));assert.equal(end.events.filter(e=>e.type==='pointerup').length,1);
  });
});
