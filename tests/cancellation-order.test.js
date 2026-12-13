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
  let serial = 0; const pending = new Map(), protocolTrace=[];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data), entry = pending.get(message.id);
    if(message.method==='Debugger.paused')protocolTrace.push({kind:'forced-pause',reason:message.params.reason,callFrameId:message.params.callFrames[0].callFrameId,url:message.params.callFrames[0].url,line:message.params.callFrames[0].location.lineNumber+1});
    if(message.method==='Runtime.bindingCalled' && message.params.name==='cancellationTrace')protocolTrace.push({kind:'callback',payload:JSON.parse(message.params.payload)});
    if(entry)protocolTrace.push({kind:'ack',id:message.id,method:entry.method});
    if (!entry) return;
    pending.delete(message.id); clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
    else entry.resolve(message.result);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++serial, timer = setTimeout(() => { pending.delete(id); reject(new Error('DevTools timed out: ' + method)); }, 20000);
      protocolTrace.push({kind:'send',id,method,params:method==='Input.dispatchTouchEvent'?params:undefined});
      pending.set(id, { resolve, reject, timer, method }); socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const value = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert.equal(value.exceptionDetails, undefined, JSON.stringify(value.exceptionDetails));
    return value.result.value;
  }
  return { pid: child.pid, evaluate, send, protocolTrace,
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

/** Passive callback and DevTools acknowledgement traces for paused cancellation.
 * The standing 24 assertions remain untouched in mounted-browser.test.js.
 * A forced early sample is explicitly artificial and never proves the flake.
 */
for(let repetition=0;repetition<8;repetition++)
for(const pitch of [-.6]) for(const layoutLost of [false]) for(const ending of ['cancel'])
test('Chromium passive cancellation ordering '+JSON.stringify({repetition,pitch,layoutLost,ending}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const snapshot=await session.browser.evaluate('JSON.stringify(Object.entries(localStorage).sort(([a],[b])=>a<b?-1:a>b?1:0))');
    console.log('CANCELLATION_WORKSPACE_BEFORE',snapshot);
    try {
    await session.browser.send('Runtime.enable');
    await session.browser.send('Runtime.addBinding',{name:'cancellationTrace'});
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const input=await import('/src/input.js');const camera=await import('/src/play-camera.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.transform.rotation.y=.3;state.root.transform.scale={x:1.4,y:1,z:.7};
      const node=state.addNode('rect');node.transform.position.y=27;node.transform.rotation.y=-.2;node.transform.scale.x=-1;
      state.setCameraConfig({enabled:true,pitch,zoom:1.25});
      camera.runtimeCamera(state.root,806,606);camera.executeCameraAction(state.root,{kind:'cameraMoveTo',x:0,y:0,z:0,duration:0});
      const canvas=document.createElement('canvas');canvas.width=806;canvas.height=606;canvas.style.cssText='position:fixed;left:40px;top:40px;width:403px;height:303px;z-index:99999;touch-action:pan-x;user-select:text';document.body.append(canvas);
      let active=true;
      const before=stringifyProjectData(serializeScene(state.root)),stop=input.startInput(state.root),unbind=input.bindTouchInput(canvas,state.root,()=>active);
      const view=camera.runtimeCameraView(state.root,806,606),base=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(base,node.transform),pitch);
      const screen={x:m[4]*view.zoom+view.x,y:m[5]*view.zoom+view.y},box=canvas.getBoundingClientRect();
      globalThis.nativeTouch={setActive:value=>{active=value;},state,node,canvas,input,camera,stop,unbind,before,stringifyProjectData,serializeScene};
      return {x:box.left+screen.x/2,y:box.top+screen.y/2,id:node.id};
    }.toString()+')('+pitch+')');
    await session.browser.evaluate('('+function(){
      const f=nativeTouch, generations=new Map();let serial=0;
      // Passive observers never sample, prevent, capture or retire a contact.
      // Tokens label observed begin lifetimes, not hidden production ownership.
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture'])for(const capture of [true,false]){
        const listener=e=>{
          if(e.pointerType!=='touch')return;
          if(capture&&type==='pointerdown')generations.set(e.pointerId,++serial);
          cancellationTrace(JSON.stringify({phase:capture?'capture':'bubble',type,id:e.pointerId,observedToken:generations.get(e.pointerId)??null,trusted:e.isTrusted,target:e.target===f.canvas?'canvas':e.target.nodeName,defaultPrevented:e.defaultPrevented,stamp:e.timeStamp,delivery:performance.now(),sampled:f.input.readInput(f.state.root)}));
        };
        document.addEventListener(type,listener,{capture,passive:true});
      }
    }.toString()+')()');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});
    const points=[{x:prepared.x,y:prepared.y,id:7},{x:prepared.x+1,y:prepared.y+1,id:8}];
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
    const begin=await session.browser.evaluate('(()=>{const f=nativeTouch;return f.input.sampleInput(f.state.root);})()');
    assert.equal(begin.activeCount,2);assert.equal(begin.events.length,2);
    for(const event of begin.events)assert.deepEqual(event.targets,[prepared.id]);
    await session.browser.evaluate('nativeTouch.setActive(false)');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points.map(p=>({...p,x:p.x+20}))});
    const paused=await session.browser.evaluate('(()=>{const f=nativeTouch;f.canvas.dispatchEvent(new PointerEvent("pointerdown",{pointerType:"touch",pointerId:999,clientX:42,clientY:42}));return f.input.sampleInput(f.state.root);})()');
    assert.deepEqual(paused.touches,begin.touches);assert.deepEqual(paused.events,[]);
    if(layoutLost)await session.browser.evaluate("nativeTouch.canvas.style.width='0px';nativeTouch.canvas.style.height='0px'");
    if(ending==='lost')await session.browser.evaluate('('+function(ids){const f=nativeTouch;for(const pointerId of ids)f.canvas.dispatchEvent(new PointerEvent('lostpointercapture',{pointerType:'touch',pointerId}));}.toString()+')('+JSON.stringify(begin.touches.map(e=>e.pointerId))+')');
    if(repetition%2===1){
      // Deliberately early observation models a stale sample, not a native flake.
      const early=await session.browser.evaluate('nativeTouch.input.sampleInput(nativeTouch.state.root)');
      console.log('CANCELLATION_FORCED_EARLY',JSON.stringify(early));assert.equal(early.activeCount,2);
    }
    await session.browser.send('Input.dispatchTouchEvent',{type:ending==='cancel'?'touchCancel':'touchEnd',touchPoints:[]});
    // Native completion, not protocol acknowledgement, precedes sampling.
    // Observe trusted callbacks only; never poll an expected reducer result.
    const delivered=()=>new Set(session.browser.protocolTrace.filter(e=>e.payload?.type==='pointercancel'&&e.payload.phase==='bubble'&&e.payload.trusted).map(e=>e.payload.id));
    for(let i=0;i<600&&!begin.touches.every(e=>delivered().has(e.pointerId));i++)await new Promise(r=>setTimeout(r,10));
    assert.ok(begin.touches.every(e=>delivered().has(e.pointerId)),'Both trusted cancellation callbacks were delivered');
    const end=await session.browser.evaluate('(()=>{const f=nativeTouch;f.setActive(true);const s=f.input.sampleInput(f.state.root);cancellationTrace(JSON.stringify({phase:"sample-before-unbind",activeCount:s.activeCount,events:s.events}));f.unbind();cancellationTrace(JSON.stringify({phase:"unbind-complete"}));const style={touchAction:f.canvas.style.touchAction,userSelect:f.canvas.style.userSelect};f.stop();return {s,style,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),stopped:f.input.readInput(f.state.root)};})()');
    console.log('CANCELLATION_END',JSON.stringify(end));
    assert.equal(end.s.activeCount,0);assert.equal(end.s.events.length,2);
    for(const event of end.s.events){const old=begin.touches.find(e=>e.pointerId===event.pointerId);assert.equal(event.type,'end');assert.equal(event.cancelled,true);assert.deepEqual(event.screen,old.screen);assert.deepEqual(event.targets,old.targets);}
    const callbacks=session.browser.protocolTrace.filter(e=>e.kind==='callback').map(e=>e.payload);
    for(const contact of begin.touches){
      const life=callbacks.filter(e=>e.id===contact.pointerId);
      assert.ok(life.some(e=>e.type==='pointerdown'&&e.phase==='capture'&&e.trusted));
      assert.ok(life.some(e=>e.type==='pointercancel'&&e.phase==='bubble'&&e.trusted));
      assert.equal(new Set(life.map(e=>e.observedToken)).size,1,'One observed lifetime per native pointer');
    }
    assert.deepEqual(end.style,{touchAction:'pan-x',userSelect:'text'});assert.equal(end.after,end.before);assert.equal(end.stopped.steps,0);
    }finally{
      await session.browser.evaluate('(async()=>{await new Promise(r=>setTimeout(r,100));})()');
      console.log('CANCELLATION_PROTOCOL',JSON.stringify(session.browser.protocolTrace));
      await session.browser.evaluate('localStorage.clear();for(const [key,value] of '+snapshot+')localStorage.setItem(key,value);');
      assert.equal(await session.browser.evaluate('JSON.stringify(Object.entries(localStorage).sort(([a],[b])=>a<b?-1:a>b?1:0))'),snapshot,'Restore exact pretest storage bytes');
    }
  });
});


/** Force a native callback-entry observation using a temporary source breakpoint.
 * Private reducer ownership is read without mutation, then both contacts retire.
 * This scheduling control is not a reproduction of the intermittent final sample.
 */
test('Chromium forced callback-entry cancellation ownership',{timeout:120000},async()=>{
  const repetition=0,pitch=-.6,layoutLost=false,ending='cancel';
  await withBrowser(async session=>{
    const snapshot=await session.browser.evaluate('JSON.stringify(Object.entries(localStorage).sort(([a],[b])=>a<b?-1:a>b?1:0))');
    console.log('CANCELLATION_WORKSPACE_BEFORE',snapshot);
    try {
    await session.browser.send('Runtime.enable');
    await session.browser.send('Runtime.addBinding',{name:'cancellationTrace'});
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const input=await import('/src/input.js');const camera=await import('/src/play-camera.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.transform.rotation.y=.3;state.root.transform.scale={x:1.4,y:1,z:.7};
      const node=state.addNode('rect');node.transform.position.y=27;node.transform.rotation.y=-.2;node.transform.scale.x=-1;
      state.setCameraConfig({enabled:true,pitch,zoom:1.25});
      camera.runtimeCamera(state.root,806,606);camera.executeCameraAction(state.root,{kind:'cameraMoveTo',x:0,y:0,z:0,duration:0});
      const canvas=document.createElement('canvas');canvas.width=806;canvas.height=606;canvas.style.cssText='position:fixed;left:40px;top:40px;width:403px;height:303px;z-index:99999;touch-action:pan-x;user-select:text';document.body.append(canvas);
      let active=true;
      const before=stringifyProjectData(serializeScene(state.root)),stop=input.startInput(state.root),unbind=input.bindTouchInput(canvas,state.root,()=>active);
      const view=camera.runtimeCameraView(state.root,806,606),base=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(base,node.transform),pitch);
      const screen={x:m[4]*view.zoom+view.x,y:m[5]*view.zoom+view.y},box=canvas.getBoundingClientRect();
      globalThis.nativeTouch={setActive:value=>{active=value;},state,node,canvas,input,camera,stop,unbind,before,stringifyProjectData,serializeScene};
      return {x:box.left+screen.x/2,y:box.top+screen.y/2,id:node.id};
    }.toString()+')('+pitch+')');
    await session.browser.evaluate('('+function(){
      const f=nativeTouch, generations=new Map();let serial=0;
      // Passive observers never sample, prevent, capture or retire a contact.
      // Tokens label observed begin lifetimes, not hidden production ownership.
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture'])for(const capture of [true,false]){
        const listener=e=>{
          if(e.pointerType!=='touch')return;
          if(capture&&type==='pointerdown')generations.set(e.pointerId,++serial);
          cancellationTrace(JSON.stringify({phase:capture?'capture':'bubble',type,id:e.pointerId,observedToken:generations.get(e.pointerId)??null,trusted:e.isTrusted,target:e.target===f.canvas?'canvas':e.target.nodeName,defaultPrevented:e.defaultPrevented,stamp:e.timeStamp,delivery:performance.now(),sampled:f.input.readInput(f.state.root)}));
        };
        document.addEventListener(type,listener,{capture,passive:true});
      }
    }.toString()+')()');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});
    const points=[{x:prepared.x,y:prepared.y,id:7},{x:prepared.x+1,y:prepared.y+1,id:8}];
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
    const begin=await session.browser.evaluate('(()=>{const f=nativeTouch;return f.input.sampleInput(f.state.root);})()');
    assert.equal(begin.activeCount,2);assert.equal(begin.events.length,2);
    for(const event of begin.events)assert.deepEqual(event.targets,[prepared.id]);
    await session.browser.evaluate('nativeTouch.setActive(false)');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points.map(p=>({...p,x:p.x+20}))});
    const paused=await session.browser.evaluate('(()=>{const f=nativeTouch;f.canvas.dispatchEvent(new PointerEvent("pointerdown",{pointerType:"touch",pointerId:999,clientX:42,clientY:42}));return f.input.sampleInput(f.state.root);})()');
    assert.deepEqual(paused.touches,begin.touches);assert.deepEqual(paused.events,[]);
    if(layoutLost)await session.browser.evaluate("nativeTouch.canvas.style.width='0px';nativeTouch.canvas.style.height='0px'");
    if(ending==='lost')await session.browser.evaluate('('+function(ids){const f=nativeTouch;for(const pointerId of ids)f.canvas.dispatchEvent(new PointerEvent('lostpointercapture',{pointerType:'touch',pointerId}));}.toString()+')('+JSON.stringify(begin.touches.map(e=>e.pointerId))+')');
    if(repetition%2===1){
      // Deliberately early observation models a stale sample, not a native flake.
      const early=await session.browser.evaluate('nativeTouch.input.sampleInput(nativeTouch.state.root)');
      console.log('CANCELLATION_FORCED_EARLY',JSON.stringify(early));assert.equal(early.activeCount,2);
    }
    await session.browser.send('Debugger.enable');
    const breakpoint=await session.browser.send('Debugger.setBreakpointByUrl',{url:session.origin+'/src/input.js',lineNumber:179,condition:'e.type==="pointercancel"'});
    const cancellation=session.browser.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    for(let i=0;i<1000&&!session.browser.protocolTrace.some(e=>e.kind==='forced-pause');i++)await new Promise(r=>setTimeout(r,10));
    const boundary=session.browser.protocolTrace.find(e=>e.kind==='forced-pause');
    assert.ok(boundary,'The actual input callback must reach the source breakpoint');
    const inspected=await session.browser.send('Debugger.evaluateOnCallFrame',{callFrameId:boundary.callFrameId,returnByValue:true,expression:'({pointerId:e.pointerId,event:e.type,branch:type,active:active(),owners:Array.from(s.pointers,([key,value])=>({key,...value}))})'});
    assert.equal(inspected.exceptionDetails,undefined);const held=inspected.result.value;
    console.log('CANCELLATION_FORCED_CALLBACK_ENTRY',JSON.stringify(held));
    assert.equal(held.active,false);assert.equal(held.branch,'cancel');assert.equal(held.owners.length,2);
    assert.deepEqual(held.owners.map(e=>e.key),begin.touches.map(e=>e.pointerId));
    for(const owner of held.owners){const old=begin.touches.find(e=>e.pointerId===owner.key);assert.deepEqual(owner.screen,old.screen);assert.deepEqual(owner.targets,old.targets);}
    await session.browser.send('Debugger.removeBreakpoint',{breakpointId:breakpoint.breakpointId});
    await session.browser.send('Debugger.resume');await cancellation;
    // A forced breakpoint is an active scheduling control, not passive evidence
    // that the intermittent standing failure has reproduced or been repaired.
    for(let i=0;i<1000&&session.browser.protocolTrace.filter(e=>e.payload?.type==='pointercancel'&&e.payload.phase==='bubble').length<2;i++)await new Promise(r=>setTimeout(r,10));

    const end=await session.browser.evaluate('(()=>{const f=nativeTouch;f.setActive(true);const s=f.input.sampleInput(f.state.root);cancellationTrace(JSON.stringify({phase:"sample-before-unbind",activeCount:s.activeCount,events:s.events}));f.unbind();cancellationTrace(JSON.stringify({phase:"unbind-complete"}));const style={touchAction:f.canvas.style.touchAction,userSelect:f.canvas.style.userSelect};f.stop();return {s,style,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),stopped:f.input.readInput(f.state.root)};})()');
    console.log('CANCELLATION_END',JSON.stringify(end));
    assert.equal(end.s.activeCount,0);assert.equal(end.s.events.length,2);
    for(const event of end.s.events){const old=begin.touches.find(e=>e.pointerId===event.pointerId);assert.equal(event.type,'end');assert.equal(event.cancelled,true);assert.deepEqual(event.screen,old.screen);assert.deepEqual(event.targets,old.targets);}
    const callbacks=session.browser.protocolTrace.filter(e=>e.kind==='callback').map(e=>e.payload);
    for(const contact of begin.touches){
      const life=callbacks.filter(e=>e.id===contact.pointerId);
      assert.ok(life.some(e=>e.type==='pointerdown'&&e.phase==='capture'&&e.trusted));
      assert.ok(life.some(e=>e.type==='pointercancel'&&e.phase==='bubble'&&e.trusted));
      assert.equal(new Set(life.map(e=>e.observedToken)).size,1,'One observed lifetime per native pointer');
    }
    assert.deepEqual(end.style,{touchAction:'pan-x',userSelect:'text'});assert.equal(end.after,end.before);assert.equal(end.stopped.steps,0);
    }finally{
      await session.browser.send('Debugger.disable');
      await session.browser.evaluate('(async()=>{await new Promise(r=>setTimeout(r,100));})()');
      console.log('CANCELLATION_PROTOCOL',JSON.stringify(session.browser.protocolTrace));
      await session.browser.evaluate('localStorage.clear();for(const [key,value] of '+snapshot+')localStorage.setItem(key,value);');
      assert.equal(await session.browser.evaluate('JSON.stringify(Object.entries(localStorage).sort(([a],[b])=>a<b?-1:a>b?1:0))'),snapshot,'Restore exact pretest storage bytes');
    }
  });
});


