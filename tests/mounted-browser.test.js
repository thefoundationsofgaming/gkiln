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

/** Capture with the production exact serializer in the mounted page realm. */
const capture = String.raw`(async()=>{const {stringifyProjectData}=await import('/src/project-json.js');return stringifyProjectData(gkilnCreation.inspect().project);})()`;

/** Native signed support data must cross real storage, reload and process death. */
test('actual mounted editor restores exact native graphs after a browser process restart', { timeout: 120000 }, async () => {
  await withBrowser(async session => {
    const expected = await session.browser.evaluate(String.raw`(async()=>{
      const {Node}=await import('/src/node.js');
      const {saveWorkspace,serializeScene,WORKSPACE_KEY}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const root=new Node('Scene'), parent=new Node('Parent'), body=new Node('Body');
      root.id='restart-root';parent.id='restart-parent';body.id='restart-body';
      root.addChild(parent);parent.addChild(body);
      parent.transform.position={x:-0,y:13,z:-19};parent.transform.rotation.y=.4;
      parent.transform.scale={x:-2,y:0,z:.5};
      body.transform.position={x:-0,y:-0,z:-0};body.transform.scale={x:0,y:-0,z:-2};
      body.behaviors={physics:{kind:'physics',groundHeight:-0,groundAxis:'y'}};
      body.rules=[{id:'restart-state',when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:-0}}];
      saveWorkspace('Restart acceptance',root);
      return {text:stringifyProjectData(serializeScene(root,'Restart acceptance')),stored:localStorage.getItem(WORKSPACE_KEY)};
    })()`);
    // Navigation discards the entire page realm, then the editor reads storage.
    await session.browser.open(session.origin + '/editor/');
    assert.equal(await session.browser.evaluate(capture), expected.text);
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.canUndo'), false);
    await session.restart();
    assert.equal(await session.browser.evaluate(capture), expected.text);
    assert.equal(await session.browser.evaluate("localStorage.getItem('gkiln.workspace')"), expected.stored);
    assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'), {canUndo:false,canRedo:false,gesture:false});
    // A real mounted palette edit, Undo and Redo must still work after restart.
    await session.browser.evaluate("document.querySelector('[data-shape=rect]').click()");
    const changed = await session.browser.evaluate(capture);
    assert.notEqual(changed, expected.text);
    await session.browser.evaluate("document.querySelector('#workspace-undo').click()");
    assert.equal(await session.browser.evaluate(capture), expected.text);
    await session.browser.evaluate("document.querySelector('#workspace-redo').click()");
    assert.equal(await session.browser.evaluate(capture), changed);
    await session.restart();
    assert.equal(await session.browser.evaluate(capture), changed);
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.canUndo'), false);
  });
});

/** Real editor group inspector keeps independent support data through history. */
test('actual mounted group support edit retains collapsed signed graphs through history and restart', {timeout:120000}, async()=>{
  await withBrowser(async session=>{
    await session.browser.evaluate(String.raw`(async()=>{
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace}=await import('/editor/js/project.js');
      const state=createEditorState();state.root.id='group-root';
      for(let i=0;i<3;i++){
        const node=state.addNode('rect',{x:100+i*140,y:150+i*30});node.id='group-'+i;node.name='Grouped '+i;
        node.transform.position.y=i===1?0:-0;node.transform.scale[['x','y','z'][i]]=-0;
        state.attachBehavior(node,{kind:'physics',groundAxis:'y',groundHeight:i===1?0:-0});
        state.addRule(node,{id:'group-state-'+i,when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:i===1?0:-0}});
      }
      saveWorkspace('Mounted group support',state.root);
    })()`);
    await session.browser.open(session.origin+'/editor/');
    const before=await session.browser.evaluate(capture);
    await session.browser.evaluate(String.raw`(()=>{
      for(let i=0;i<3;i++){
        const button=document.querySelector('[data-node-id="group-'+i+'"] .tree-label');
        if(!button)throw new Error('Missing mounted tree selection '+i);
        button.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:i>0}));
      }
      const label=[...document.querySelectorAll('#inspector label')].find(n=>n.firstChild?.textContent.trim()==='Ground axis');
      const axis=label?.querySelector('select');if(!axis)throw new Error('Missing real grouped support selector');
      axis.value='x';axis.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    const after=await session.browser.evaluate(capture);
    assert.notEqual(after,before);
    // Check signs in the page realm, before CDP's own JSON can erase them.
    assert.equal(await session.browser.evaluate(String.raw`(()=>{
      const nodes=gkilnCreation.inspect().project.world.children;
      return nodes.length===3&&nodes.every((n,i)=>n.behaviors.find(b=>b.kind==='physics').groundAxis==='x'
        &&Object.is(n.behaviors.find(b=>b.kind==='physics').groundHeight,i===1?0:-0)
        &&Object.is(n.position.y,i===1?0:-0)&&Object.is(n.scale[['x','y','z'][i]],-0)
        &&n.rules[0].then.axis==='y'&&Object.is(n.rules[0].then.value,i===1?0:-0));
    })()`),true);
    await session.browser.evaluate("document.querySelector('#workspace-undo').click()");
    assert.equal(await session.browser.evaluate(capture),before);
    await session.browser.evaluate("document.querySelector('#workspace-redo').click()");
    assert.equal(await session.browser.evaluate(capture),after);
    await session.restart();
    assert.equal(await session.browser.evaluate(capture),after);
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.canUndo'),false);
  });
});

/** Native DOM and trusted pointer input cover tilted mixed-parent group doors.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true])
test('Chromium mounted mixed-parent Move '+JSON.stringify({pitch,collapsed}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.scale.x=collapsed?0:1;
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message)});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const poses=[row(a,rootWorld),row(b,parentWorld)],pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{dx:13,dy:7,placement:{suppressed:false,entries:[],excludedRoots:[copies.get(a.id),copies.get(b.id)]}});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool=move]').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(dx,dy){transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{dx,dy,placement:{suppressed:false,entries:[],excludedRoots:[copies.get(a.id),copies.get(b.id)]}});return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+poses[0].matrix.e+10,y:outer.top+box.top+poses[0].matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('mountedPlane.api.snapEvidence.active'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointerup');
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(up.point.x-down.point.x,up.point.y-down.point.y),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});

/** File and both link transports mount the actual standalone player unchanged. */
for(const door of ['file','raw','gzip']) test('Chromium signed tilted player admission through '+door,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('(async()=>{const door='+JSON.stringify(door)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {exportFile,validateProject}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {packProject}=await import('/editor/js/sharing.js');
      const state=createEditorState();state.root.id='player-native-root';
      const parent=state.addNode('rect',{x:100,y:100}),body=state.addNode('rect',{x:20,y:30},parent);
      parent.id='player-parent';body.id='player-body';parent.transform.rotation.y=.4;parent.transform.scale.x=-2;
      parent.transform.position.y=17;body.transform.position={x:-0,y:-0,z:-0};body.transform.scale.y=-0;
      state.attachBehavior(body,{kind:'physics',groundAxis:'y',groundHeight:-0});
      state.addRule(body,{id:'player-state',when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:-0}});
      state.setCameraConfig({enabled:true,pitch:door==='raw'?-.6:.4,offsetY:-0,offsetZ:-0});
      const text=exportFile('Tilted signed player',state.root),expected=stringifyProjectData(validateProject(JSON.parse(text)));
      return {text,expected,hash:await packProject(text,{Compression:door==='gzip'?CompressionStream:null})};
    })()`);
    // Hold only the platform frame queue so admission/start is observed at step 0.
    // The production loop, renderer, input and shared step modules are unchanged.
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];requestAnimationFrame=callback=>acceptanceFrames.push(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/player/'+(door==='file'?'':'#'+fixture.hash),'globalThis.gkilnPlayer');
    if(door==='file')await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(['+JSON.stringify(fixture.text)+'],"native.gkiln",{type:"application/json"}));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().name)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    const snapshot=String.raw`(async()=>{const {stringifyProjectData}=await import('/src/project-json.js');return stringifyProjectData(gkilnPlayer.inspect().project);})()`;
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    const start=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...start,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().steps'),0);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    await session.browser.evaluate('document.querySelector("#return-start").click()');
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    // A new invalid import must retire, not retain, the formerly valid game.
    await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(["{}"],"bad.gkiln"));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().project===null&&document.querySelector("#start").disabled)return true;await new Promise(r=>setTimeout(r,20));}return false;})()'),true);
  });
});

/** Real popup receiveWorld execution uses its own unmodified module graph.
 * Hold only the platform scheduler after ready, then drive genuine loop frames.
 * Every captured graph must equal shared-step parity, not merely admission.
 */
for (const pitch of [0,.4,-.6]) test('detached structured clone executes 120 exact tilted steps at '+pitch,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const result=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {stepPlay}=await import('/src/play-step.js');
      const {createKeyState}=await import('/src/key-state.js');
      const state=createEditorState();state.root.id='detached-root';
      const parent=state.addNode('rect',{x:100,y:100}),body=state.addNode('rect',{x:20,y:30},parent);
      parent.id='detached-parent';body.id='detached-body';
      parent.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale.x=-2;
      body.transform.position={x:-0,y:-0,z:-0};
      state.attachBehavior(body,{kind:'drift',vx:7,vy:3,vz:-11});
      state.setCameraConfig({enabled:true,pitch,offsetY:-0,offsetZ:-0});
      const project=serializeScene(state.root,'Detached execution'),authored=stringifyProjectData(project);
      const reference=deserializeScene(project,name=>new Node(name));let keys=createKeyState();
      let popup;
      const ready=new Promise(resolve=>{function receive(event){if(event.source===popup&&event.origin===location.origin&&event.data?.type==='gkiln-play-ready'){removeEventListener('message',receive);resolve();}}addEventListener('message',receive);});
      popup=window.open('/editor/play.html','detached-acceptance');
      if(!popup)throw new Error('Actual detached popup did not open');
      try{
        await ready;
        await popup.eval('('+async function(){
          const {Node}=await import('/src/node.js?b=2026-12-07');
          const original=Node.prototype.addChild,request=requestAnimationFrame,cancel=cancelAnimationFrame;
          let world=null,serial=0;const queue=new Map();
          Node.prototype.addChild=function(child){const result=original.call(this,child);if(this.id==='detached-root')world=this;return result;};
          globalThis.requestAnimationFrame=callback=>{const id=++serial;queue.set(id,callback);return id;};
          globalThis.cancelAnimationFrame=id=>queue.delete(id);
          globalThis.detachedProbe={get world(){return world;},frame(now){const batch=[...queue.values()];queue.clear();for(const callback of batch)callback(now);},restore(){Node.prototype.addChild=original;globalThis.requestAnimationFrame=request;globalThis.cancelAnimationFrame=cancel;}};
        }.toString()+')()');
        popup.postMessage({type:'gkiln-play-world',project},location.origin);
        for(let i=0;i<300&&!popup.detachedProbe.world;i++)await new Promise(r=>setTimeout(r,10));
        if(!popup.detachedProbe.world)throw new Error(popup.document.querySelector('#status').textContent);
        const snapshot=root=>stringifyProjectData(serializeScene(root,'Detached execution'));
        const admitted=snapshot(popup.detachedProbe.world)===authored;
        const trace=[],expected=[];
        for(let frame=0;frame<=120;frame++){
          popup.detachedProbe.frame(frame*1000/60);
          keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});
          trace.push(snapshot(popup.detachedProbe.world));expected.push(snapshot(reference));
        }
        const pause=[...popup.document.querySelectorAll('button')].find(button=>button.textContent==='Pause');
        pause.click();const beforePause=snapshot(popup.detachedProbe.world);popup.detachedProbe.frame(5000);
        const paused=snapshot(popup.detachedProbe.world)===beforePause&&popup.gkilnChoreography.inspect().paused;
        pause.click();popup.detachedProbe.frame(6000);
        const rebased=snapshot(popup.detachedProbe.world)===beforePause;
        popup.document.querySelector('#stop').click();popup.detachedProbe.frame(7000);
        return {admitted,trace,expected,paused,rebased,stopped:snapshot(popup.detachedProbe.world)===beforePause&&popup.document.querySelector('#stop').disabled,detached:stringifyProjectData(project)===authored};
      }finally{popup.detachedProbe?.restore();popup.close();}
    }.toString()+')('+pitch+')');
    assert.equal(result.admitted,true,'Structured clone retains exact signed graph');
    assert.equal(result.trace.length,121);assert.deepEqual(result.trace,result.expected);
    assert.notEqual(result.trace[120],result.trace[0],'The actual runtime advanced, not only its gate');
    assert.equal(result.paused,true);assert.equal(result.rebased,true);assert.equal(result.stopped,true);
    assert.equal(result.detached,true,'The opener authored graph remains untouched');
  });
});
/** Native DOM and trusted pointer input cover tilted mixed-parent group doors.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true])
test('Chromium mounted mixed-parent native '+JSON.stringify({tool,pitch,collapsed}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.scale.x=collapsed?0:1;
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});

/** Stepped file and link runtime parity retains real platform entry and shared passes. */
for(const door of ['file','raw','gzip']) test('Chromium signed tilted player executes 120 fixed steps through '+door,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('(async()=>{const door='+JSON.stringify(door)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {exportFile,validateProject}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {packProject}=await import('/editor/js/sharing.js');
      const state=createEditorState();state.root.id='player-native-root';
      const parent=state.addNode('rect',{x:100,y:100}),body=state.addNode('rect',{x:20,y:30},parent);
      parent.id='player-parent';body.id='player-body';parent.transform.rotation.y=.4;parent.transform.scale.x=-2;
      parent.transform.position.y=17;body.transform.position={x:-0,y:-0,z:-0};body.transform.scale.y=-0;
      state.attachBehavior(body,{kind:'physics',groundAxis:'y',groundHeight:-0});
      state.attachBehavior(body,{kind:'drift',vx:7,vy:3,vz:-11});
      state.addRule(body,{id:'player-state',when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:-0}});
      state.setCameraConfig({enabled:true,pitch:door==='raw'?-.6:.4,offsetY:-0,offsetZ:-0});
      const text=exportFile('Tilted signed player',state.root),expected=stringifyProjectData(validateProject(JSON.parse(text)));
      return {text,expected,hash:await packProject(text,{Compression:door==='gzip'?CompressionStream:null})};
    })()`);
    // Hold only the platform frame queue so admission/start is observed at step 0.
    // The production loop, renderer, input and shared step modules are unchanged.
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];requestAnimationFrame=callback=>acceptanceFrames.push(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/player/'+(door==='file'?'':'#'+fixture.hash),'globalThis.gkilnPlayer');
    if(door==='file')await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(['+JSON.stringify(fixture.text)+'],"native.gkiln",{type:"application/json"}));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().name)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    const snapshot=String.raw`(async()=>{const {stringifyProjectData}=await import('/src/project-json.js');return stringifyProjectData(gkilnPlayer.inspect().project);})()`;
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    const start=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...start,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().steps'),0);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);

    const stepped=await session.browser.evaluate('('+async function(text){
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stepPlay}=await import('/src/play-step.js');
      const {createKeyState}=await import('/src/key-state.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const project=JSON.parse(text),reference=deserializeScene(project,name=>new Node(name));
      let keys=createKeyState();const actual=[],expected=[],steps=[];
      for(let frame=0;frame<=120;frame++){
        const callbacks=acceptanceFrames.splice(0);
        if(callbacks.length!==1)throw new Error('Expected one actual player loop callback, got '+callbacks.length);
        callbacks[0](frame*1000/60);
        keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});
        const state=gkilnPlayer.inspect();steps.push(state.steps);
        actual.push(stringifyProjectData(state.project));
        expected.push(stringifyProjectData(serializeScene(reference,project.name)));
      }
      return {actual,expected,steps};
    }.toString()+')('+JSON.stringify(fixture.text)+')');
    assert.deepEqual(stepped.actual,stepped.expected);
    assert.deepEqual(stepped.steps,Array.from({length:121},(_,i)=>i+1),'Initialization plus 120 genuine fixed updates');
    assert.notEqual(stepped.actual[120],stepped.actual[0]);
    await session.browser.evaluate('document.querySelector("#return-start").click()');
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    // A new invalid import must retire, not retain, the formerly valid game.
    await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(["{}"],"bad.gkiln"));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().project===null&&document.querySelector("#start").disabled)return true;await new Promise(r=>setTimeout(r,20));}return false;})()'),true);
  });
});

/** Native palette drag and keyboard creation use projected root inversion.
 * A collapsed root is an honest refusal, never a guessed local coordinate.
 */
for(const door of ['drag','keyboard']) for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true])
test('Chromium native palette '+JSON.stringify({door,pitch,collapsed}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,collapsed){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {parentDelta,screenToWorld}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette" style="position:fixed;left:180px;top:0"><button data-shape="rect">Rectangle</button></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),view={x:17,y:-13,zoom:1.25,pitch};state.root.id='creation-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      state.root.transform.position={x:23,y:19,z:-31};state.root.transform.rotation.y=.3;state.root.transform.scale={x:collapsed?0:-2,y:1,z:.5};
      const api=createEditorUI(doc,state,{view}),before=stringifyProjectData(serializeScene(state.root));
      const events=[];for(const type of ['pointerdown','pointerup','click','keydown','keyup'])doc.addEventListener(type,event=>{const box=doc.querySelector('#viewport').getBoundingClientRect();events.push({type,detail:event.detail,target:event.target.dataset?.shape??event.target.id,x:(event.clientX-box.left)*806/box.width,y:(event.clientY-box.top)*606/box.height});},true);
      const expected=point=>{const p=screenToWorld(view,point),world=composeWorldTransform([1,0,0,1,0,0],state.root.transform),[a,b,c,d,e,f]=projectWorldTransform(world,pitch),local=parentDelta({a,b,c,d},p.x-e,p.y-f);return local?{x:local.x,y:0,z:-local.y}:null;};
      globalThis.nativeCreation={state,api,events,before,expected,serializeScene,stringifyProjectData,frame};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      const outer=frame.getBoundingClientRect(),button=doc.querySelector('[data-shape=rect]').getBoundingClientRect(),box=doc.querySelector('#viewport').getBoundingClientRect();
      return {button:{x:outer.left+button.left+button.width/2,y:outer.top+button.top+button.height/2},drop:{x:outer.left+box.left+423,y:outer.top+box.top+323}};
    }.toString()+')('+pitch+','+collapsed+')');
    if(door==='keyboard'){
      await session.browser.evaluate("nativeCreation.frame.contentWindow.focus();nativeCreation.frame.contentDocument.querySelector('[data-shape=rect]').focus()");
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    }else{
      await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.button});
      await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.button,button:'left',buttons:1,clickCount:1});
      await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.drop,button:'left',buttons:1});
      await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.drop,button:'left',buttons:0,clickCount:1});
    }
    const result=await session.browser.evaluate('('+function(door){const f=nativeCreation,up=f.events.find(e=>e.type==='pointerup'),click=f.events.find(e=>e.type==='click');const point=door==='keyboard'?{x:403,y:303}:up;return {count:f.state.root.children.length,position:f.state.root.children[0]?.transform.position??null,expected:f.expected(point),before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),activated:door==='keyboard'?click?.detail===0:!!up,events:f.events};}.toString()+')('+JSON.stringify(door)+')');
    assert.equal(result.activated,true,JSON.stringify(result.events));
    assert.equal(result.count,collapsed?0:1,JSON.stringify(result.events));assert.deepEqual(result.position,result.expected);
    if(collapsed)assert.equal(result.after,result.before);
  });
});

/** Actual Alt-drag reparenting shares the complete native pose preparation.
 * A descendant drop rejects the whole edit, retaining the authored graph.
 */
for(const pitch of [0,.4,-.6]) for(const cycle of [false,true])
test('Chromium tilted native reparent '+JSON.stringify({pitch,cycle}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,cycle){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='reparent-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const body=state.addNode('rect',{x:120,y:100}),target=state.addNode('rect',{x:cycle?280:400,y:cycle?200:300},cycle?body:state.root);
      body.id='reparent-body';target.id='reparent-target';body.transform.position.y=-0;body.transform.rotation.y=.2;body.transform.scale.y=-0;
      target.transform.position.y=37;target.transform.rotation.y=.4;target.transform.scale={x:-2,y:1,z:2};
      state.selectNode(body);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message)});doc.querySelector('[data-tool=move]').click();
      const before=stringifyProjectData(serializeScene(state.root)),copy=deserializeScene(JSON.parse(before),name=>new Node(name));
      const probe=createEditorState();Object.assign(probe.root,copy);const cbody=copy.children[0],ctarget=cycle?cbody.children[0]:copy.children[1];probe.selectNode(cbody);
      const admission=probe.reparentSelection(cbody,ctarget),expected=stringifyProjectData(serializeScene(probe.root));
      const base=composeWorldTransform([1,0,0,1,0,0],state.root.transform),bw=composeWorldTransform(base,body.transform),tw=composeWorldTransform(cycle?bw:base,target.transform);
      const b=projectWorldTransform(bw,pitch),t=projectWorldTransform(tw,pitch),outer=frame.getBoundingClientRect(),box=doc.querySelector('#viewport').getBoundingClientRect();
      const events=[];doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY,alt:e.altKey}),true);
      globalThis.nativeReparent={state,api,errors,before,expected,admission,events,stringifyProjectData,serializeScene};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {start:{x:outer.left+box.left+b[4],y:outer.top+box.top+b[5]},end:{x:outer.left+box.left+t[4],y:outer.top+box.top+t[5]},admission};
    }.toString()+')('+pitch+','+cycle+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start,modifiers:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,modifiers:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1,modifiers:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.end,button:'left',buttons:0,modifiers:1,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeReparent;return {before:f.before,expected:f.expected,actual:f.stringifyProjectData(f.serializeScene(f.state.root)),errors:f.errors,events:f.events};})()');
    assert.equal(result.events.length,1);assert.equal(result.events[0].alt,true);
    assert.equal(prepared.admission.changed,!cycle);assert.equal(result.actual,result.expected);
    if(cycle){assert.equal(result.actual,result.before);assert.deepEqual(result.errors,[prepared.admission.reason]);}
    else {assert.notEqual(result.actual,result.before);assert.deepEqual(result.errors,[]);}
  });
});

/** Native tile strokes keep their owning inherited plane across selection edits.
 * Trusted pointer delivery covers pitched shear/reflection and collapsed refusal.
 * Exact whole-map expectations use authored integer cells, not a second inverse.
 */
for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true]) for(const tool of ['brush','rectangle'])
test('Chromium native tile ownership '+JSON.stringify({pitch,collapsed,tool}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,collapsed,tool){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountTiles}=await import('/editor/js/tiles-panel.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><body style="margin:0"><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><button id="tab-tiles">Tiles</button><div id="dock-tiles"></div>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch};
      state.root.transform.position={x:400,y:19,z:-110};state.root.transform.rotation.y=.2;state.root.transform.scale={x:1.3,y:1,z:.8};
      const node=state.addNode('tilemap'),other=state.addNode('tilemap',{x:90,y:50});
      node.transform.position.y=-0;node.transform.rotation.y=-.4;node.transform.scale={x:collapsed?0:-.8,y:1,z:1.1};
      for(const n of [node,other])state.setTilemap(n,{...n.tilemap,columns:6,rows:4,layers:[{name:'Ground',solid:false,solidTiles:[],cells:Array(24).fill(-1)}]});
      state.selectNode(node);const hooks={begin:0,end:0},errors=[],events=[],controller=new AbortController();
      doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY}),true);
      const api=mountTiles(doc,state,{active:()=>true,refresh:()=>{},report:message=>errors.push(message),signal:controller.signal,view,beginGesture:()=>hooks.begin++,endGesture:()=>hooks.end++});
      [...doc.querySelectorAll('button')].find(b=>b.textContent===tool).click();
      const parent=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(parent,node.transform),pitch);
      const outer=frame.getBoundingClientRect(),box=doc.querySelector('canvas').getBoundingClientRect();
      const screen=(x,y)=>({x:outer.left+box.left+m[0]*x+m[2]*y+m[4],y:outer.top+box.top+m[1]*x+m[3]*y+m[5]});
      const before=stringifyProjectData(serializeScene(state.root));
      globalThis.nativeTiles={state,node,other,api,controller,hooks,errors,events,before,stringifyProjectData,serializeScene};
      return {start:screen(16,16),end:screen(144,80)};
    }.toString()+')('+pitch+','+collapsed+','+JSON.stringify(tool)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,clickCount:1});
    await session.browser.evaluate('nativeTiles.state.selectNode(nativeTiles.other)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.end,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeTiles;return {cells:f.node.tilemap.layers[0].cells,other:f.other.tilemap.layers[0].cells,hooks:f.hooks,errors:f.errors,events:f.events,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root))};})()');
    assert.equal(result.events.length,1);assert.deepEqual(result.other,Array(24).fill(-1));
    const expected=Array(24).fill(-1);
    if(!collapsed){if(tool==='rectangle'){for(let y=0;y<=2;y++)for(let x=0;x<=4;x++)expected[y*6+x]=0;}else for(const [x,y] of [[0,0],[1,1],[2,1],[3,2],[4,2]])expected[y*6+x]=0;}
    assert.deepEqual(result.cells,expected);assert.deepEqual(result.hooks,collapsed?{begin:0,end:0}:{begin:1,end:1});
    if(collapsed){assert.equal(result.after,result.before);assert.equal(result.errors.length,1);}else assert.deepEqual(result.errors,[]);
    await session.browser.evaluate('nativeTiles.controller.abort()');
  });
});

/** Native touch delivery uses the real camera inverse and captured target set.
 * CSS/backing-store scaling, inherited shear and layout-loss retirement share
 * the production reducer. No phone hardware or canvas-pixel proof is implied.
 */
for(const pitch of [0,.4,-.6]) for(const layoutLost of [false,true])
test('Chromium native touch camera and retirement '+JSON.stringify({pitch,layoutLost}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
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
      const before=stringifyProjectData(serializeScene(state.root)),stop=input.startInput(state.root),unbind=input.bindTouchInput(canvas,state.root,()=>true);
      const view=camera.runtimeCameraView(state.root,806,606),base=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(base,node.transform),pitch);
      const screen={x:m[4]*view.zoom+view.x,y:m[5]*view.zoom+view.y},box=canvas.getBoundingClientRect();
      globalThis.nativeTouch={state,node,canvas,input,camera,stop,unbind,before,stringifyProjectData,serializeScene};
      return {x:box.left+screen.x/2,y:box.top+screen.y/2,id:node.id};
    }.toString()+')('+pitch+')');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:prepared.x,y:prepared.y,id:7}]});
    const begin=await session.browser.evaluate('(()=>{const f=nativeTouch,s=f.input.sampleInput(f.state.root),e=s.events[0],v=f.camera.runtimeCameraView(f.state.root,806,606);return {s,expected:f.input.touchWorldPosition(f.state.root,e.screen,806,606,v)};})()');
    assert.equal(begin.s.activeCount,1);assert.equal(begin.s.events.length,1);assert.deepEqual(begin.s.events[0].targets,[prepared.id]);
    assert.deepEqual(begin.s.events[0].world,begin.expected);assert.equal(begin.s.events[0].world.y,0);
    if(layoutLost)await session.browser.evaluate("nativeTouch.canvas.style.width='0px';nativeTouch.canvas.style.height='0px'");
    else await session.browser.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:prepared.x+120,y:prepared.y+60,id:7}]});
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(()=>{const f=nativeTouch,s=f.input.sampleInput(f.state.root);f.unbind();const style={touchAction:f.canvas.style.touchAction,userSelect:f.canvas.style.userSelect};f.stop();return {s,style,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),stopped:f.input.readInput(f.state.root)};})()');
    assert.equal(end.s.activeCount,0);const event=end.s.events.at(-1);assert.equal(event.type,'end');assert.deepEqual(event.targets,[prepared.id]);
    assert.equal(event.cancelled,layoutLost);if(layoutLost)assert.deepEqual(event.screen,begin.s.events[0].screen);
    assert.deepEqual(end.style,{touchAction:'pan-x',userSelect:'text'});assert.equal(end.after,end.before);assert.equal(end.stopped.steps,0);
  });
});

/** Native keyboard and wheel controls share the disposable XYZ camera session.
 * Mounted authored fields use the same validated state methods as code. Stop
 * removes zoom listeners without changing the authored project or pitch.
 */
for(const pitch of [0,.4,-.6])
test('Chromium camera controls XYZ shortcut and zoom '+pitch,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountPlaySettings,bindPlayZoom}=await import('/editor/js/play-camera-controls.js');
      const camera=await import('/src/play-camera.js');const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.setCameraConfig({enabled:true,pitch,smoothingX:.2,smoothingY:.2,smoothingZ:.2});
      const host=document.createElement('div');host.style.cssText='position:fixed;inset:0;overflow:auto;background:white;z-index:99999';document.body.append(host);
      mountPlaySettings(host,state);host.querySelector('details').open=true;
      const canvas=document.createElement('canvas');canvas.width=806;canvas.height=606;canvas.tabIndex=0;canvas.style.cssText='position:fixed;right:0;top:0;width:100px;height:100px;z-index:100000';document.body.append(canvas);
      camera.runtimeCamera(state.root,806,606);
      const f={state,host,canvas,camera,serializeScene,stringifyProjectData,paused:false};
      f.unbind=bindPlayZoom(canvas,state.root,()=>f.paused);globalThis.nativeCamera=f;
    }.toString()+')('+pitch+')');
    async function edit(selector,text){
      await session.browser.evaluate('(()=>{const e=nativeCamera.host.querySelector('+JSON.stringify(selector)+');e.scrollIntoView();e.focus();})()');
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',modifiers:2,windowsVirtualKeyCode:65});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',modifiers:2,windowsVirtualKeyCode:65});
      await session.browser.send('Input.insertText',{text});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
    }
    await edit('#camera-smoothingZ','0.5');
    const split=await session.browser.evaluate("({config:nativeCamera.camera.readCameraConfig(nativeCamera.state.root),quick:nativeCamera.host.querySelector('#play-cameraSmoothing').value})");
    assert.equal(split.config.smoothingZ,.5);assert.equal(split.config.smoothingX,.2);assert.equal(split.config.smoothingY,.2);assert.equal(split.quick,'');
    await edit('#play-cameraSmoothing','0.7');
    const equal=await session.browser.evaluate("nativeCamera.camera.readCameraConfig(nativeCamera.state.root)");
    for(const key of ['smoothingX','smoothingY','smoothingZ'])assert.equal(equal[key],.7);
    const before=await session.browser.evaluate('nativeCamera.stringifyProjectData(nativeCamera.serializeScene(nativeCamera.state.root))');
    await session.browser.evaluate('nativeCamera.canvas.focus()');
    // CDP uses bit 8 for Shift. Bit 1 is Alt, which production correctly ignores.
    async function plus(){await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'+',code:'Equal',modifiers:8});await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'+',code:'Equal',modifiers:8});}
    await plus();assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1.25);
    const point=await session.browser.evaluate('(()=>{const b=nativeCamera.canvas.getBoundingClientRect();return {x:b.left+20,y:b.top+20};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:100});
    await session.browser.evaluate('(async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);})()');
    assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1);
    await session.browser.evaluate('nativeCamera.paused=true');await plus();
    assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1);
    await session.browser.evaluate("nativeCamera.paused=false;nativeCamera.host.querySelector('#play-cameraSmoothing').focus()");await plus();
    assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1);
    await session.browser.evaluate('nativeCamera.unbind();nativeCamera.canvas.focus()');await plus();
    const after=await session.browser.evaluate('(()=>{const f=nativeCamera;return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),zoom:f.camera.playCameraSession(f.state.root).zoom,pitch:f.camera.playCameraSession(f.state.root).pitch};})()');
    assert.equal(after.zoom,1);assert.equal(after.pitch,pitch);assert.equal(after.text,before);
  });
});

/** Native inherited shear and finite-authored overflow exercise group admission.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['shear','overflow'])
test('Chromium mounted inherited shear or overflow '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=mode==='overflow';
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:collapsed?1e308:1.7,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:collapsed?1e308:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});


/** Native tile strokes keep their owning inherited plane across selection edits.
 * Trusted pointer delivery covers pitched shear/reflection and collapsed refusal.
 * Exact whole-map expectations use authored integer cells, not a second inverse.
 */
for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true]) for(const tool of ['erase','flood','eyedropper'])
test('Chromium native tile effect tools '+JSON.stringify({pitch,collapsed,tool}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,collapsed,tool){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountTiles}=await import('/editor/js/tiles-panel.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><body style="margin:0"><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><button id="tab-tiles">Tiles</button><div id="dock-tiles"></div>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch};
      state.root.transform.position={x:400,y:19,z:-110};state.root.transform.rotation.y=.2;state.root.transform.scale={x:1.3,y:1,z:.8};
      const node=state.addNode('tilemap'),other=state.addNode('tilemap',{x:90,y:50});
      node.transform.position.y=-0;node.transform.rotation.y=-.4;node.transform.scale={x:collapsed?0:-.8,y:1,z:1.1};
      for(const n of [node,other])state.setTilemap(n,{...n.tilemap,grid:{columns:2,rows:1},columns:6,rows:4,layers:[{name:'Ground',solid:false,solidTiles:[],cells:Array(24).fill(tool==='erase'?0:tool==='eyedropper'?1:-1)}]});
      state.selectNode(node);const hooks={begin:0,end:0},errors=[],events=[],controller=new AbortController();
      doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY}),true);
      const api=mountTiles(doc,state,{active:()=>true,refresh:()=>{},report:message=>errors.push(message),signal:controller.signal,view,beginGesture:()=>hooks.begin++,endGesture:()=>hooks.end++});
      [...doc.querySelectorAll('button')].find(b=>b.textContent===tool).click();
      const parent=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(parent,node.transform),pitch);
      const outer=frame.getBoundingClientRect(),box=doc.querySelector('canvas').getBoundingClientRect();
      const screen=(x,y)=>({x:outer.left+box.left+m[0]*x+m[2]*y+m[4],y:outer.top+box.top+m[1]*x+m[3]*y+m[5]});
      const before=stringifyProjectData(serializeScene(state.root));
      globalThis.nativeTiles={state,node,other,api,controller,hooks,errors,events,before,stringifyProjectData,serializeScene,chosen:()=>Number(doc.querySelector('[aria-label="Chosen tile index"]').value)};
      return {start:screen(16,16),end:screen(144,80)};
    }.toString()+')('+pitch+','+collapsed+','+JSON.stringify(tool)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,clickCount:1});
    await session.browser.evaluate('nativeTiles.state.selectNode(nativeTiles.other)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.end,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeTiles;return {cells:f.node.tilemap.layers[0].cells,other:f.other.tilemap.layers[0].cells,hooks:f.hooks,errors:f.errors,events:f.events,chosen:f.chosen(),before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root))};})()');
    assert.equal(result.events.length,1);assert.deepEqual(result.other,Array(24).fill(tool==='erase'?0:tool==='eyedropper'?1:-1));
    const expected=Array(24).fill(tool==='erase'?0:tool==='eyedropper'?1:-1);
    if(!collapsed){if(tool==='flood')expected.fill(0);if(tool==='erase')for(const [x,y] of [[0,0],[1,1],[2,1],[3,2],[4,2]])expected[y*6+x]=-1;}
    assert.equal(result.chosen,!collapsed&&tool==='eyedropper'?1:0);
    assert.deepEqual(result.cells,expected);assert.deepEqual(result.hooks,collapsed||tool==='eyedropper'?{begin:0,end:0}:{begin:1,end:1});
    if(collapsed||tool==='eyedropper')assert.equal(result.after,result.before);
    if(collapsed)assert.equal(result.errors.length,1);else assert.deepEqual(result.errors,[]);
    await session.browser.evaluate('nativeTiles.controller.abort()');
  });
});


/** Tile metadata and capture retirement use the real mounted panel handlers.
 * The last admitted rectangle is committed before changing a layer or grid.
 * Cancellation has no new inverse and may not invent a cell from event zeroes.
 */
for(const pitch of [0,.4,-.6]) for(const mode of ['resize','rename','remove','lost','invalid','cancel','abort'])
test('Chromium native tile metadata retirement '+JSON.stringify({pitch,mode}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountTiles}=await import('/editor/js/tiles-panel.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><body style="margin:0"><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><button id="tab-tiles">Tiles</button><div id="dock-tiles"></div>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch};
      state.root.transform.position={x:400,y:19,z:-110};state.root.transform.rotation.y=.2;state.root.transform.scale={x:1.3,y:1,z:.8};
      const collapsed=false,tool='rectangle';
      const node=state.addNode('tilemap'),other=state.addNode('tilemap',{x:90,y:50});
      node.transform.position.y=-0;node.transform.rotation.y=-.4;node.transform.scale={x:collapsed?0:-.8,y:1,z:1.1};
      for(const n of [node,other])state.setTilemap(n,{...n.tilemap,columns:6,rows:4,layers:[{name:'Ground',solid:false,solidTiles:[],cells:Array(24).fill(-1)},{name:'Other',solid:false,solidTiles:[],cells:Array(24).fill(-1)}]});
      state.selectNode(node);const hooks={begin:0,end:0},errors=[],events=[],controller=new AbortController();
      doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY}),true);
      const api=mountTiles(doc,state,{active:()=>true,refresh:()=>{},report:message=>errors.push(message),signal:controller.signal,view,beginGesture:()=>hooks.begin++,endGesture:()=>hooks.end++});
      [...doc.querySelectorAll('button')].find(b=>b.textContent===tool).click();
      const parent=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(parent,node.transform),pitch);
      const outer=frame.getBoundingClientRect(),box=doc.querySelector('canvas').getBoundingClientRect();
      const screen=(x,y)=>({x:outer.left+box.left+m[0]*x+m[2]*y+m[4],y:outer.top+box.top+m[1]*x+m[3]*y+m[5]});
      const before=stringifyProjectData(serializeScene(state.root));
      globalThis.nativeTiles={doc,view,canvas:doc.querySelector('canvas'),state,node,other,api,controller,hooks,errors,events,before,stringifyProjectData,serializeScene};
      return {start:screen(16,16),end:screen(144,80)};
    }.toString()+')('+pitch+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1});
    await session.browser.evaluate('('+function(mode){
      const f=nativeTiles;
      const field=(label,value)=>{const e=f.doc.querySelector('[aria-label="'+label+'"]');e.value=value;e.dispatchEvent(new Event('change'));};
      if(mode==='resize')field('Map columns','8');
      if(mode==='rename')field('Layer name','Renamed');
      if(mode==='remove')[...f.doc.querySelectorAll('button')].find(b=>b.textContent==='Remove tile layer').click();
      if(mode==='invalid')f.view.zoom=0;
      if(mode==='abort')f.controller.abort();
      if(['lost','cancel','invalid'].includes(mode))f.canvas.dispatchEvent(new PointerEvent(mode==='lost'?'lostpointercapture':'pointercancel',{pointerId:1,clientX:0,clientY:0,bubbles:true}));
    }.toString()+')('+JSON.stringify(mode)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.start,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeTiles;return {map:f.node.tilemap,hooks:f.hooks,errors:f.errors};})()');
    assert.deepEqual(result.hooks,{begin:1,end:1});assert.deepEqual(result.errors,[]);
    const columns=mode==='resize'?8:6,expected=Array(columns*4).fill(-1);
    if(mode!=='remove')for(let y=0;y<=2;y++)for(let x=0;x<=4;x++)expected[y*columns+x]=0;
    assert.equal(result.map.columns,columns);
    assert.equal(result.map.layers[0].name,mode==='rename'?'Renamed':mode==='remove'?'Other':'Ground');
    assert.deepEqual(result.map.layers[0].cells,expected);
    await session.browser.evaluate('nativeTiles.controller.abort()');
  });
});

/** Paused mounted touch bindings reject new samples but retire owned pointers.
 * Multiple retained target sets survive layout loss, end and capture loss.
 * These are Chromium surface events, not physical-device certification.
 */
for(const pitch of [0,.4,-.6]) for(const layoutLost of [false,true]) for(const ending of ['end','cancel','lost'])
test('Chromium paused multi-touch retirement '+JSON.stringify({pitch,layoutLost,ending}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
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
    await session.browser.send('Input.dispatchTouchEvent',{type:ending==='cancel'?'touchCancel':'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(()=>{const f=nativeTouch;f.setActive(true);const s=f.input.sampleInput(f.state.root);f.unbind();const style={touchAction:f.canvas.style.touchAction,userSelect:f.canvas.style.userSelect};f.stop();return {s,style,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),stopped:f.input.readInput(f.state.root)};})()');
    assert.equal(end.s.activeCount,0);assert.equal(end.s.events.length,2);
    for(const event of end.s.events){const old=begin.touches.find(e=>e.pointerId===event.pointerId);assert.equal(event.type,'end');assert.equal(event.cancelled,true);assert.deepEqual(event.screen,old.screen);assert.deepEqual(event.targets,old.targets);}
    assert.deepEqual(end.style,{touchAction:'pan-x',userSelect:'text'});assert.equal(end.after,end.before);assert.equal(end.stopped.steps,0);
  });
});

/** Actual main-editor Play keeps native camera state disposable through history.
 * A held platform frame queue drives the real loop, renderer and shared passes.
 * Follow, bounds and seeded shake are compared on independent complete graphs.
 */
for(const pitch of [0,.4,-.6])
test('Chromium main editor native camera Play history '+pitch,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.id='camera-editor-root';
      const target=state.addNode('rect');target.id='camera-follow-body';target.transform.position={x:100,y:40,z:-100};
      state.attachBehavior(target,{kind:'drift',vx:7,vy:3,vz:-11});
      state.setCameraConfig({enabled:true,followTarget:target.id,pitch,smoothingX:.2,smoothingY:.3,smoothingZ:.4,offsetX:5,offsetY:5,offsetZ:-2,
        bounds:{minX:120,maxX:160,minY:30,maxY:35,minZ:-140,maxZ:-110},shake:{strength:8,duration:.3,seed:17}});
      state.addRule(target,{id:'camera-start-shake',when:{kind:'worldStart'},then:{kind:'cameraShake'}});
      saveWorkspace('Native camera editor',state.root);
      return stringifyProjectData(serializeScene(state.root,'Native camera editor'));
    }.toString()+')('+pitch+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];const platformFrame=requestAnimationFrame.bind(window);requestAnimationFrame=callback=>callback.name==="frame"?acceptanceFrames.push(callback):platformFrame(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/editor/');
    assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#camera-offsetY").value="-0";document.querySelector("#camera-offsetY").dispatchEvent(new Event("change"))');
    const authored=await session.browser.evaluate(capture),history=await session.browser.evaluate('gkilnCreation.inspect().workspace');
    assert.notEqual(authored,fixture);assert.equal(history.canUndo,true);
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");globalThis.cameraAddChild=Node.prototype.addChild;Node.prototype.addChild=function(child){const result=cameraAddChild.call(this,child);if(this.id==="camera-editor-root")globalThis.nativeCameraRoot=this;return result;};})()');
    const play=await session.browser.evaluate('(()=>{const r=document.querySelector("#play-toggle").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...play,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...play,button:'left',buttons:0,clickCount:1});
    await session.browser.evaluate('new Promise(resolve=>setTimeout(resolve,100))');
    assert.equal(await session.browser.evaluate('gkilnRest.inspect().playing'),true);
    const trace=await session.browser.evaluate('('+async function(authored){
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');const {Node}=await import('/src/node.js');
      const {stepPlay}=await import('/src/play-step.js');const {createKeyState}=await import('/src/key-state.js');
      const camera=await import('/src/play-camera.js');const {stringifyProjectData}=await import('/src/project-json.js');
      const actualRoot=globalThis.nativeCameraRoot;
      const project=JSON.parse(authored),reference=deserializeScene(project,name=>new Node(name));
      // Reference deserialization also uses addChild. Restore the real captured
      // preview after construction, then retire the temporary interception.
      Node.prototype.addChild=cameraAddChild;
      const actual=[],expected=[],centers=[];let keys=createKeyState();
      const canvas=document.querySelector('#viewport'),width=canvas.width,height=canvas.height;
      for(let frame=0;frame<=120;frame++){
        const callbacks=acceptanceFrames.splice(0);if(callbacks.length!==1)throw new Error('Expected one main editor callback, got '+callbacks.length+' '+callbacks.map(callback=>callback.name).join(','));callbacks[0](frame*1000/60);
        keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:(root,dt)=>camera.updateCamera(root,dt,width,height)});
        actual.push(stringifyProjectData({project:serializeScene(actualRoot,project.name),camera:camera.runtimeCamera(actualRoot,width,height),view:camera.runtimeCameraView(actualRoot,width,height)}));
        expected.push(stringifyProjectData({project:serializeScene(reference,project.name),camera:camera.runtimeCamera(reference,width,height),view:camera.runtimeCameraView(reference,width,height)}));
        centers.push({...camera.runtimeCamera(actualRoot,width,height).position});
      }
      return {actual,expected,centers};
    }.toString()+')('+JSON.stringify(authored)+')');
    assert.deepEqual(trace.actual,trace.expected);
    for(const p of trace.centers){assert.ok(p.x>=120&&p.x<=160);assert.ok(p.y>=30&&p.y<=35);assert.ok(p.z>=-140&&p.z<=-110);}
    await session.browser.evaluate('document.querySelector("#play-pause").click()');
    const paused=await session.browser.evaluate('gkilnRest.inspect()');
    await session.browser.evaluate('acceptanceFrames.splice(0).forEach(callback=>callback(99999))');
    assert.deepEqual(await session.browser.evaluate('gkilnRest.inspect()'),paused);
    await session.browser.evaluate('document.querySelector("#play-toggle").click()');
    assert.equal(await session.browser.evaluate(capture),authored);assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'),history);
    await session.browser.evaluate('document.querySelector("#workspace-undo").click()');assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#workspace-redo").click()');assert.equal(await session.browser.evaluate(capture),authored);
  });
});

/** Actual standalone Start and Return/import retire every held input session.
 * Native multi-touch uses the player's real surface and unchanged input module.
 * A second Start owns a fresh world; old release events cannot leak into it.
 */
for(const pitch of [0,.4,-.6]) for(const retirement of ['return','invalid'])
test('Chromium standalone native touch lifecycle '+JSON.stringify({pitch,retirement}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const text=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');const {exportFile}=await import('/editor/js/project.js');
      const state=createEditorState();state.root.id='player-touch-root';const node=state.addNode('rect');node.id='player-touch-body';node.transform.position={x:480,y:20,z:-300};
      state.setCameraConfig({enabled:true,pitch,offsetY:-0,offsetZ:-0});return exportFile('Native player touch',state.root);
    }.toString()+')('+pitch+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];requestAnimationFrame=callback=>acceptanceFrames.push(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/player/','globalThis.gkilnPlayer');
    await session.browser.evaluate('('+async function(text){
      const {Node}=await import('/src/node.js');globalThis.playerAddChild=Node.prototype.addChild;
      Node.prototype.addChild=function(child){const result=playerAddChild.call(this,child);if(this.id==='player-touch-root')globalThis.playerTouchRoot=this;return result;};
      const transfer=new DataTransfer();transfer.items.add(new File([text],'touch.gkiln'));const field=document.querySelector('#game-file');field.files=transfer.files;field.dispatchEvent(new Event('change',{bubbles:true}));
      for(let i=0;i<300&&!gkilnPlayer.inspect().name;i++)await new Promise(resolve=>setTimeout(resolve,20));
      globalThis.playerTouchStyle={touchAction:document.querySelector('canvas').style.touchAction,userSelect:document.querySelector('canvas').style.userSelect};
    }.toString()+')('+JSON.stringify(text)+')');
    const start=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...start,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);

    const point=await session.browser.evaluate('(async()=>{const camera=await import("/src/play-camera.js");const c=document.querySelector("canvas"),v=camera.runtimeCameraView(playerTouchRoot,c.width,c.height),box=c.getBoundingClientRect();const y=Math.sin('+pitch+')*20-Math.cos('+pitch+')*(-300);return {x:box.left+(480*v.zoom+v.x)*box.width/c.width,y:box.top+(y*v.zoom+v.y)*box.height/c.height};})()');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:7},{x:point.x+1,y:point.y+1,id:8}]});
    const begin=await session.browser.evaluate('(async()=>{const input=await import("/src/input.js");globalThis.retiredPlayerRoot=playerTouchRoot;return input.sampleInput(playerTouchRoot);})()');
    assert.equal(begin.activeCount,2);for(const event of begin.events)assert.deepEqual(event.targets,['player-touch-body']);
    await session.browser.evaluate('('+function(retirement){if(retirement==='return')document.querySelector('#return-start').click();else{const transfer=new DataTransfer();transfer.items.add(new File(['{}'],'bad.gkiln'));const field=document.querySelector('#game-file');field.files=transfer.files;field.dispatchEvent(new Event('change',{bubbles:true}));}}.toString()+')('+JSON.stringify(retirement)+')');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(async()=>{const input=await import("/src/input.js"),c=document.querySelector("canvas");return {input:input.readInput(retiredPlayerRoot),playing:gkilnPlayer.inspect().playing,style:{touchAction:c.style.touchAction,userSelect:c.style.userSelect},before:playerTouchStyle};})()');
    assert.equal(end.playing,false);assert.equal(end.input.activeCount,0);assert.equal(end.input.steps,0);assert.deepEqual(end.input.events,[]);assert.deepEqual(end.style,end.before);
    if(retirement==='return'){
    const restart=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...restart,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...restart,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);

      const restarted=await session.browser.evaluate('(async()=>{const input=await import("/src/input.js");return {fresh:playerTouchRoot!==retiredPlayerRoot,input:input.sampleInput(playerTouchRoot)};})()');
      assert.equal(restarted.fresh,true);assert.equal(restarted.input.activeCount,0);assert.deepEqual(restarted.input.events,[]);
      await session.browser.evaluate('document.querySelector("#return-start").click()');
    }else assert.equal(await session.browser.evaluate('document.querySelector("#start").disabled'),true);
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");Node.prototype.addChild=playerAddChild;})()');
  });
});
/** Native singular and unrepresentable parent inverses exercise atomic admission.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['positive-zero','negative-zero','subnormal'])
test('Chromium mounted degenerate parent inverse '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=true;
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+',mode='+JSON.stringify(mode)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:mode==='positive-zero'?0:mode==='negative-zero'?-0:Number.MIN_VALUE,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});



/** Actual workspace tile transactions survive metadata, owner and layout changes.
 * Trusted mouse samples open the production stroke. DOM commands exercise the
 * mounted dock while capture is held; every undo edge compares the whole graph.
 * This is zero-pitch workspace acceptance, not a tilted-view certification.
 */
for(const mode of ['reorder','resize','mixed'])
test('Chromium main workspace tile history '+mode,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('('+async function(){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.id='tile-history-root';
      const node=state.addNode('tilemap');node.id='tile-history-map';node.transform.position={x:40,y:-0,z:-40};
      state.setTilemap(node,{...node.tilemap,tileWidth:16,tileHeight:16,columns:6,rows:4,layers:['Ground','Other'].map(name=>({name,solid:false,solidTiles:[],cells:Array(24).fill(-1)}))});
      const other=state.addNode('tilemap');other.id='tile-history-other';other.transform.position={x:220,y:17,z:-80};
      saveWorkspace('Tile history',state.root);return stringifyProjectData(serializeScene(state.root,'Tile history'));
    }.toString()+')()');
    await session.browser.open(session.origin+'/editor/');
    assert.equal(await session.browser.evaluate(capture),fixture);
    const points=await session.browser.evaluate(String.raw`(()=>{
      document.querySelector('[data-node-id="tile-history-map"] .tree-label').click();document.querySelector('#tab-tiles').click();
      [...document.querySelectorAll('#dock-tiles button')].find(b=>b.textContent==='rectangle').click();
      const canvas=document.querySelector('#viewport');window.addEventListener('pointerdown',e=>globalThis.tilePointer=e.pointerId,{capture:true});
      const r=canvas.getBoundingClientRect(),v=gkilnCreation.inspect().view;
      return [48,80].map((x,i)=>({x:r.left+(x*v.zoom+v.x)*r.width/canvas.width,y:r.top+((i?64:48)*v.zoom+v.y)*r.height/canvas.height}));
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...points[0],button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...points[1],button:'left',buttons:1});
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.gesture'),true);
    const expected=await session.browser.evaluate('('+async function(fixture,mode){
      const {stringifyProjectData}=await import('/src/project-json.js');
      const project=JSON.parse(fixture),map=project.world.children.find(n=>n.id==='tile-history-map').tilemap;
      for(let y=0;y<=1;y++)for(let x=0;x<=2;x++)map.layers[0].cells[y*6+x]=0;
      const stroke=stringifyProjectData(project);
      if(mode==='reorder')[map.layers[0],map.layers[1]]=[map.layers[1],map.layers[0]];
      else {for(const layer of map.layers)layer.cells=Array.from({length:16},(_,i)=>layer.cells[Math.floor(i/4)*6+i%4]);map.columns=4;}
      return {stroke,final:stringifyProjectData(project)};
    }.toString()+')('+JSON.stringify(fixture)+','+JSON.stringify(mode)+')');
    await session.browser.evaluate('('+function(mode){
      const field=(label,value)=>{const e=document.querySelector('[aria-label="'+label+'"]');e.value=value;e.dispatchEvent(new Event('change'));};
      if(mode==='mixed'){
        document.querySelector('[data-node-id="tile-history-other"] .tree-label').click();
        [...document.querySelectorAll('#dock-tiles button')].find(b=>b.textContent==='erase').click();
        const canvas=document.querySelector('#viewport');canvas.style.width='0px';canvas.style.height='0px';
        canvas.dispatchEvent(new PointerEvent('lostpointercapture',{pointerId:tilePointer}));
        canvas.style.width='';canvas.style.height='';
        document.querySelector('[data-node-id="tile-history-map"] .tree-label').click();document.querySelector('#tab-tiles').click();
      }
      if(mode==='reorder')[...document.querySelectorAll('#dock-tiles button')].find(b=>b.textContent==='Layer up').click();
      else field('Map columns','4');
    }.toString()+')('+JSON.stringify(mode)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...points[1],button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.gesture'),false);
    assert.equal(await session.browser.evaluate(capture),expected.final);
    for(const text of [expected.stroke,fixture]){await session.browser.evaluate('document.querySelector("#workspace-undo").click()');assert.equal(await session.browser.evaluate(capture),text);}
    for(const text of [expected.stroke,expected.final]){await session.browser.evaluate('document.querySelector("#workspace-redo").click()');assert.equal(await session.browser.evaluate(capture),text);}
    await session.restart();assert.equal(await session.browser.evaluate(capture),expected.final);
  });
});

/** Actual editor Pause/Resume and Stop retire native owned multi-pointer input.
 * The authored graph and history never become an input session. Replacement
 * Play must acquire a fresh root, including after a release during layout loss.
 */
for(const pitch of [0,.4,-.6])for(const layoutLost of [false,true])
test('Chromium main editor native multi-pointer pause replacement '+JSON.stringify({pitch,layoutLost}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');const {saveWorkspace}=await import('/editor/js/project.js');
      const s=createEditorState();s.root.id='main-touch-root';const n=s.addNode('rect');n.id='main-touch-body';n.transform.position={x:80,y:-0,z:-80};
      s.setCameraConfig({enabled:true,followTarget:n.id,pitch,offsetY:-0,offsetZ:-0});saveWorkspace('Main touch',s.root);
    }.toString()+')('+pitch+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];const pf=requestAnimationFrame.bind(window);requestAnimationFrame=callback=>callback.name==="frame"?acceptanceFrames.push(callback):pf(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/editor/');
    const authored=await session.browser.evaluate(capture),history=await session.browser.evaluate('gkilnCreation.inspect().workspace');
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");globalThis.touchAdd=Node.prototype.addChild;Node.prototype.addChild=function(child){const r=touchAdd.call(this,child);if(this.id==="main-touch-root")globalThis.mainTouchRoot=this;return r;};})()');
    const clickPlay=async()=>{
      const p=await session.browser.evaluate('(()=>{const r=document.querySelector("#play-toggle").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
      await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',buttons:0,clickCount:1});
      await session.browser.evaluate('new Promise(r=>setTimeout(r,100))');
    };
    await clickPlay();assert.equal(await session.browser.evaluate('gkilnRest.inspect().playing'),true);
    const point=await session.browser.evaluate('(async()=>{acceptanceFrames.splice(0).forEach(f=>f(0));const camera=await import("/src/play-camera.js");const c=document.querySelector("#viewport"),r=c.getBoundingClientRect(),v=camera.runtimeCameraView(mainTouchRoot,c.width,c.height);globalThis.touchStyle={touchAction:c.style.touchAction,userSelect:c.style.userSelect};return {x:r.left+(80*v.zoom+v.x)*r.width/c.width,y:r.top+('+Math.cos(pitch)*80+'*v.zoom+v.y)*r.height/c.height};})()');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});
    const points=[{...point,id:7},{x:point.x+1,y:point.y+1,id:8}];
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
    const begin=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.sampleInput(mainTouchRoot);})()');
    assert.equal(begin.activeCount,2);for(const e of begin.events)assert.deepEqual(e.targets,['main-touch-body']);
    await session.browser.evaluate('document.querySelector("#play-pause").click()');
    if(layoutLost)await session.browser.evaluate('document.querySelector("#viewport").style.width="0px"');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[points[0]]});
    const paused=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.sampleInput(mainTouchRoot);})()');
    assert.equal(paused.activeCount,1);assert.equal(paused.events.length,1);assert.equal(paused.events[0].cancelled,true);assert.deepEqual(paused.events[0].screen,begin.touches.find(t=>t.pointerId===paused.events[0].pointerId).screen);
    await session.browser.evaluate('document.querySelector("#viewport").style.width="";document.querySelector("#play-pause").click();acceptanceFrames.splice(0).forEach(f=>f(5000));');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x+2,y:point.y+2,id:9}]});
    const resumed=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.sampleInput(mainTouchRoot);})()');assert.equal(resumed.activeCount,2);
    await session.browser.evaluate('globalThis.retiredMainTouch=mainTouchRoot;document.querySelector("#play-toggle").click()');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const retired=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.readInput(retiredMainTouch);})()');assert.equal(retired.activeCount,0);assert.equal(retired.steps,0);assert.deepEqual(retired.events,[]);
    assert.equal(await session.browser.evaluate(capture),authored);assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'),history);
    await clickPlay();
    const fresh=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return {fresh:mainTouchRoot!==retiredMainTouch,input:i.sampleInput(mainTouchRoot)};})()');assert.equal(fresh.fresh,true);assert.equal(fresh.input.activeCount,0);assert.deepEqual(fresh.input.events,[]);
    await session.browser.evaluate('document.querySelector("#play-toggle").click();(async()=>{const {Node}=await import("/src/node.js");Node.prototype.addChild=touchAdd;})()');assert.equal(await session.browser.evaluate(capture),authored);
  });
});
/** Actual camera fallback and resize share the mounted Play and history door.
 * Missing and destroyed targets coexist with shake, zoom and authored offsets.
 * Resizing changes the view center, never the disposable world center by itself.
 */
for(const pitch of [0,.4,-.6])for(const mode of ['missing','destroyed'])
test('Chromium main editor camera fallback resize '+JSON.stringify({pitch,mode}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('('+async function(pitch,mode){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.id='camera-editor-root';
      const target=state.addNode('rect');target.id='camera-follow-body';target.transform.position={x:100,y:40,z:-100};
      state.attachBehavior(target,{kind:'drift',vx:7,vy:3,vz:-11});
      state.setCameraConfig({enabled:true,followTarget:mode==='missing'?'missing-camera-target':target.id,pitch,smoothingX:.2,smoothingY:.3,smoothingZ:.4,offsetX:5,offsetY:5,offsetZ:-2,
        bounds:{minX:120,maxX:160,minY:30,maxY:35,minZ:-140,maxZ:-110},shake:{strength:8,duration:.3,seed:17}});
      state.addRule(state.root,{id:'camera-start-shake',when:{kind:'worldStart'},then:{kind:'cameraShake'}});
      state.addRule(state.root,{id:'camera-start-zoom',when:{kind:'worldStart'},then:{kind:'cameraZoomTo',zoom:1.5,duration:.8,easing:'easeInOut'}});
      if(mode==='destroyed')state.addRule(target,{id:'remove-camera-target',when:{kind:'worldStart'},then:{kind:'destroy'}});
      saveWorkspace('Native camera editor',state.root);
      return stringifyProjectData(serializeScene(state.root,'Native camera editor'));
    }.toString()+')('+pitch+','+JSON.stringify(mode)+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];const platformFrame=requestAnimationFrame.bind(window);requestAnimationFrame=callback=>callback.name==="frame"?acceptanceFrames.push(callback):platformFrame(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/editor/');
    assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#camera-offsetY").value="-0";document.querySelector("#camera-offsetY").dispatchEvent(new Event("change"))');
    const authored=await session.browser.evaluate(capture),history=await session.browser.evaluate('gkilnCreation.inspect().workspace');
    assert.notEqual(authored,fixture);assert.equal(history.canUndo,true);
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");globalThis.cameraAddChild=Node.prototype.addChild;Node.prototype.addChild=function(child){const result=cameraAddChild.call(this,child);if(this.id==="camera-editor-root")globalThis.nativeCameraRoot=this;return result;};})()');
    const play=await session.browser.evaluate('(()=>{const r=document.querySelector("#play-toggle").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...play,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...play,button:'left',buttons:0,clickCount:1});
    await session.browser.evaluate('new Promise(resolve=>setTimeout(resolve,100))');
    assert.equal(await session.browser.evaluate('gkilnRest.inspect().playing'),true);
    const trace=await session.browser.evaluate('('+async function(authored){
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');const {Node}=await import('/src/node.js');
      const {stepPlay}=await import('/src/play-step.js');const {createKeyState}=await import('/src/key-state.js');
      const camera=await import('/src/play-camera.js');const {stringifyProjectData}=await import('/src/project-json.js');
      const actualRoot=globalThis.nativeCameraRoot;
      const project=JSON.parse(authored),reference=deserializeScene(project,name=>new Node(name));
      // Reference deserialization also uses addChild. Restore the real captured
      // preview after construction, then retire the temporary interception.
      Node.prototype.addChild=cameraAddChild;
      const actual=[],expected=[],centers=[];let keys=createKeyState();
      const canvas=document.querySelector('#viewport');let width=canvas.width,height=canvas.height;
      for(let frame=0;frame<=120;frame++){
        if(frame===10||frame===45){canvas.width+=64;canvas.height+=32;}
        width=canvas.width;height=canvas.height;
        const callbacks=acceptanceFrames.splice(0);if(callbacks.length!==1)throw new Error('Expected one main editor callback, got '+callbacks.length+' '+callbacks.map(callback=>callback.name).join(','));callbacks[0](frame*1000/60);
        keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:(root,dt)=>camera.updateCamera(root,dt,width,height)});
        actual.push(stringifyProjectData({project:serializeScene(actualRoot,project.name),camera:camera.runtimeCamera(actualRoot,width,height),view:camera.runtimeCameraView(actualRoot,width,height)}));
        expected.push(stringifyProjectData({project:serializeScene(reference,project.name),camera:camera.runtimeCamera(reference,width,height),view:camera.runtimeCameraView(reference,width,height)}));
        centers.push({...camera.runtimeCamera(actualRoot,width,height).position});
      }
      return {actual,expected,centers};
    }.toString()+')('+JSON.stringify(authored)+')');
    assert.deepEqual(trace.actual,trace.expected);
    for(const text of trace.actual)assert.equal(JSON.parse(text).project.world.children.some(n=>n.id==='camera-follow-body'),mode!=='destroyed');
    for(const p of trace.centers){assert.ok(p.x>=120&&p.x<=160);assert.ok(p.y>=30&&p.y<=35);assert.ok(p.z>=-140&&p.z<=-110);}
    await session.browser.evaluate('document.querySelector("#play-pause").click()');
    const paused=await session.browser.evaluate('gkilnRest.inspect()');
    await session.browser.evaluate('acceptanceFrames.splice(0).forEach(callback=>callback(99999))');
    assert.deepEqual(await session.browser.evaluate('gkilnRest.inspect()'),paused);
    await session.browser.evaluate('document.querySelector("#play-toggle").click()');
    assert.equal(await session.browser.evaluate(capture),authored);assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'),history);
    await session.browser.evaluate('document.querySelector("#workspace-undo").click()');assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#workspace-redo").click()');assert.equal(await session.browser.evaluate(capture),authored);
  });
});

/** Deep inherited singular planes refuse the entire native gesture atomically.
 * Two additional reflected, nonuniform ancestors retain independent support.
 * Capture loss closes ownership before later native release samples arrive.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['positive-zero','negative-zero','subnormal'])
test('Chromium mounted nested inverse capture retirement '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=true;
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+',mode='+JSON.stringify(mode)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),outerNode=state.addNode('rect',{x:0,y:0}),innerNode=state.addNode('rect',{x:0,y:0},outerNode),parent=state.addNode('rect',{x:400,y:300},innerNode),b=state.addNode('rect',{x:20,y:10},parent);
      outerNode.id='nested-outer';innerNode.id='nested-inner';
      outerNode.transform.scale={x:-2,y:3,z:.5};innerNode.transform.scale={x:.5,y:.25,z:-2};
      outerNode.transform.position.y=13;innerNode.transform.position.y=-0;
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:mode==='positive-zero'?0:mode==='negative-zero'?-0:Number.MIN_VALUE,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.evaluate('(()=>{const f=mountedPlane,c=f.frame.contentDocument.querySelector("#viewport"),p=f.events.find(e=>e.type==="pointerdown");c.dispatchEvent(new PointerEvent("lostpointercapture",{pointerId:p.id}));})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].children[0].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});




/** Real detached receiveWorld sessions own pause, layout and replacement input.
 * Dispatched DOM pointers exercise actual popup handlers, not physical hardware.
 * Each replacement is a fresh popup module realm with its own disposable world.
 */
for(const pitch of [0,.4,-.6])for(const layoutLost of [false,true])
test('detached multi-pointer pause and popup replacement '+JSON.stringify({pitch,layoutLost}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const result=await session.browser.evaluate('('+async function(pitch,layoutLost){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {serializeScene}=await import('/editor/js/project.js');const {stringifyProjectData}=await import('/src/project-json.js');
      const s=createEditorState();s.root.id='popup-touch-root';const n=s.addNode('rect');n.id='popup-touch-body';n.transform.position={x:480,y:-0,z:-300};
      s.setCameraConfig({enabled:true,followTarget:n.id,pitch,offsetY:-0,offsetZ:-0});
      const project=serializeScene(s.root,'Popup touch'),authored=stringifyProjectData(project),runs=[];
      for(let replacement=0;replacement<2;replacement++){
        let popup;const ready=new Promise(resolve=>{function receive(e){if(e.source===popup&&e.origin===location.origin&&e.data?.type==='gkiln-play-ready'){removeEventListener('message',receive);resolve();}}addEventListener('message',receive);});
        popup=window.open('/editor/play.html','touch-replacement-'+replacement);if(!popup)throw new Error('Popup unavailable');
        try{
          await ready;
          await popup.eval('('+async function(){
            const {Node}=await import('/src/node.js?b=2026-12-07');const input=await import('/src/input.js');
            const original=Node.prototype.addChild,request=requestAnimationFrame,cancel=cancelAnimationFrame;
            let world=null,serial=0;const queue=new Map();
            Node.prototype.addChild=function(child){const result=original.call(this,child);if(this.id==='popup-touch-root')world=this;return result;};
            requestAnimationFrame=callback=>{const id=++serial;queue.set(id,callback);return id;};cancelAnimationFrame=id=>queue.delete(id);
            globalThis.popupTouch={get world(){return world;},sample:()=>input.sampleInput(world),read:()=>input.readInput(world),frame(now){const callbacks=[...queue.values()];queue.clear();callbacks.forEach(f=>f(now));},restore(){Node.prototype.addChild=original;requestAnimationFrame=request;cancelAnimationFrame=cancel;}};
          }.toString()+')()');
          popup.postMessage({type:'gkiln-play-world',project},location.origin);
          for(let i=0;i<300&&(!popup.popupTouch.world||popup.document.querySelector('#viewport').hidden);i++)await new Promise(r=>setTimeout(r,10));
          if(!popup.popupTouch.world)throw new Error('No admitted popup world');
          const run=await popup.eval('('+async function(layoutLost){
            const p=popupTouch,c=document.querySelector('#viewport');p.frame(0);
            const fresh=p.sample(),style={touchAction:c.style.touchAction,userSelect:c.style.userSelect};
            const r=c.getBoundingClientRect(),point={clientX:r.left+r.width/2,clientY:r.top+r.height/2};
            const send=(type,id,at=point)=>c.dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:id,bubbles:true,cancelable:true,...at}));
            send('pointerdown',71);send('pointerdown',72);const begin=p.sample();
            const pause=[...document.querySelectorAll('button')].find(b=>b.textContent==='Pause');pause.click();
            if(layoutLost)c.style.width='0px';send('pointerup',71,{clientX:0,clientY:0});send('pointerdown',73);const paused=p.sample();
            c.style.width='';pause.click();p.frame(5000);send('pointerdown',73);const resumed=p.sample();
            document.querySelector('#stop').click();send('pointermove',72);send('pointerup',72);const retired=p.read();
            const {serializeScene}=await import('/editor/js/project.js');const {stringifyProjectData}=await import('/src/project-json.js');
            return {fresh,begin,paused,resumed,retired,style,afterStyle:{touchAction:c.style.touchAction,userSelect:c.style.userSelect},snapshot:stringifyProjectData(serializeScene(p.world,'Popup touch')),stopped:document.querySelector('#stop').disabled};
          }.toString()+')('+layoutLost+')');
          runs.push(run);
        }finally{popup.popupTouch?.restore();popup.close();}
      }
      return {runs,authored,unchanged:stringifyProjectData(project)===authored};
    }.toString()+')('+pitch+','+layoutLost+')');
    assert.equal(result.unchanged,true);
    for(const r of result.runs){
      assert.equal(r.fresh.activeCount,0);assert.deepEqual(r.fresh.events,[]);
      assert.equal(r.begin.activeCount,2);assert.equal(r.begin.events.length,2);for(const e of r.begin.events)assert.deepEqual(e.targets,['popup-touch-body']);
      assert.equal(r.paused.activeCount,1);assert.equal(r.paused.events.length,1);assert.equal(r.paused.events[0].cancelled,true);assert.deepEqual(r.paused.events[0].screen,r.begin.touches.find(t=>t.pointerId===71).screen);
      assert.equal(r.resumed.activeCount,2);assert.equal(r.retired.activeCount,0);assert.equal(r.retired.steps,0);assert.deepEqual(r.retired.events,[]);assert.equal(r.stopped,true);assert.equal(r.snapshot,result.authored);
      assert.deepEqual(r.afterStyle,{touchAction:'',userSelect:''});
    }
  });
});


/** Native gestures must not reuse a parent inverse after another authoring door
 * collapses or overflows that plane. All authored scalars remain finite.
 * The exact graph after the external edit is the independent refusal oracle.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['positive-zero','negative-zero','subnormal','overflow'])
test('Chromium mounted live parent inverse retirement '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=true;
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+',mode='+JSON.stringify(mode)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),outerNode=state.addNode('rect',{x:0,y:0}),innerNode=state.addNode('rect',{x:0,y:0},outerNode),parent=state.addNode('rect',{x:400,y:300},innerNode),b=state.addNode('rect',{x:20,y:10},parent);
      outerNode.id='nested-outer';innerNode.id='nested-inner';
      outerNode.transform.scale={x:-2,y:3,z:.5};innerNode.transform.scale={x:.5,y:.25,z:-2};
      outerNode.transform.position.y=13;innerNode.transform.position.y=-0;
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:1,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelect
/** Repeat the previously observed native cancellation boundary without retries.
 * Multiple retained target sets survive layout loss, end and capture loss.
 * These are Chromium surface events, not physical-device certification.
 */
for(let repetition=0;repetition<24;repetition++)
for(const pitch of [-.6]) for(const layoutLost of [false]) for(const ending of ['cancel'])
test('Chromium repeated paused cancellation '+JSON.stringify({repetition,pitch,layoutLost,ending}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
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
    await session.browser.send('Input.dispatchTouchEvent',{type:ending==='cancel'?'touchCancel':'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(()=>{const f=nativeTouch;f.setActive(true);const s=f.input.sampleInput(f.state.root);f.unbind();const style={touchAction:f.canvas.style.touchAction,userSelect:f.canvas.style.userSelect};f.stop();return {s,style,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),stopped:f.input.readInput(f.state.root)};})()');
    assert.equal(end.s.activeCount,0);assert.equal(end.s.events.length,2);
    for(const event of end.s.events){const old=begin.touches.find(e=>e.pointerId===event.pointerId);assert.equal(event.type,'end');assert.equal(event.cancelled,true);assert.deepEqual(event.screen,old.screen);assert.deepEqual(event.targets,old.targets);}
    assert.deepEqual(end.style,{touchAction:'pan-x',userSelect:'text'});assert.equal(end.after,end.before);assert.equal(end.stopped.steps,0);
  });
})/**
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

/** Capture with the production exact serializer in the mounted page realm. */
const capture = String.raw`(async()=>{const {stringifyProjectData}=await import('/src/project-json.js');return stringifyProjectData(gkilnCreation.inspect().project);})()`;

/** Native signed support data must cross real storage, reload and process death. */
test('actual mounted editor restores exact native graphs after a browser process restart', { timeout: 120000 }, async () => {
  await withBrowser(async session => {
    const expected = await session.browser.evaluate(String.raw`(async()=>{
      const {Node}=await import('/src/node.js');
      const {saveWorkspace,serializeScene,WORKSPACE_KEY}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const root=new Node('Scene'), parent=new Node('Parent'), body=new Node('Body');
      root.id='restart-root';parent.id='restart-parent';body.id='restart-body';
      root.addChild(parent);parent.addChild(body);
      parent.transform.position={x:-0,y:13,z:-19};parent.transform.rotation.y=.4;
      parent.transform.scale={x:-2,y:0,z:.5};
      body.transform.position={x:-0,y:-0,z:-0};body.transform.scale={x:0,y:-0,z:-2};
      body.behaviors={physics:{kind:'physics',groundHeight:-0,groundAxis:'y'}};
      body.rules=[{id:'restart-state',when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:-0}}];
      saveWorkspace('Restart acceptance',root);
      return {text:stringifyProjectData(serializeScene(root,'Restart acceptance')),stored:localStorage.getItem(WORKSPACE_KEY)};
    })()`);
    // Navigation discards the entire page realm, then the editor reads storage.
    await session.browser.open(session.origin + '/editor/');
    assert.equal(await session.browser.evaluate(capture), expected.text);
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.canUndo'), false);
    await session.restart();
    assert.equal(await session.browser.evaluate(capture), expected.text);
    assert.equal(await session.browser.evaluate("localStorage.getItem('gkiln.workspace')"), expected.stored);
    assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'), {canUndo:false,canRedo:false,gesture:false});
    // A real mounted palette edit, Undo and Redo must still work after restart.
    await session.browser.evaluate("document.querySelector('[data-shape=rect]').click()");
    const changed = await session.browser.evaluate(capture);
    assert.notEqual(changed, expected.text);
    await session.browser.evaluate("document.querySelector('#workspace-undo').click()");
    assert.equal(await session.browser.evaluate(capture), expected.text);
    await session.browser.evaluate("document.querySelector('#workspace-redo').click()");
    assert.equal(await session.browser.evaluate(capture), changed);
    await session.restart();
    assert.equal(await session.browser.evaluate(capture), changed);
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.canUndo'), false);
  });
});

/** Real editor group inspector keeps independent support data through history. */
test('actual mounted group support edit retains collapsed signed graphs through history and restart', {timeout:120000}, async()=>{
  await withBrowser(async session=>{
    await session.browser.evaluate(String.raw`(async()=>{
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace}=await import('/editor/js/project.js');
      const state=createEditorState();state.root.id='group-root';
      for(let i=0;i<3;i++){
        const node=state.addNode('rect',{x:100+i*140,y:150+i*30});node.id='group-'+i;node.name='Grouped '+i;
        node.transform.position.y=i===1?0:-0;node.transform.scale[['x','y','z'][i]]=-0;
        state.attachBehavior(node,{kind:'physics',groundAxis:'y',groundHeight:i===1?0:-0});
        state.addRule(node,{id:'group-state-'+i,when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:i===1?0:-0}});
      }
      saveWorkspace('Mounted group support',state.root);
    })()`);
    await session.browser.open(session.origin+'/editor/');
    const before=await session.browser.evaluate(capture);
    await session.browser.evaluate(String.raw`(()=>{
      for(let i=0;i<3;i++){
        const button=document.querySelector('[data-node-id="group-'+i+'"] .tree-label');
        if(!button)throw new Error('Missing mounted tree selection '+i);
        button.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:i>0}));
      }
      const label=[...document.querySelectorAll('#inspector label')].find(n=>n.firstChild?.textContent.trim()==='Ground axis');
      const axis=label?.querySelector('select');if(!axis)throw new Error('Missing real grouped support selector');
      axis.value='x';axis.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    const after=await session.browser.evaluate(capture);
    assert.notEqual(after,before);
    // Check signs in the page realm, before CDP's own JSON can erase them.
    assert.equal(await session.browser.evaluate(String.raw`(()=>{
      const nodes=gkilnCreation.inspect().project.world.children;
      return nodes.length===3&&nodes.every((n,i)=>n.behaviors.find(b=>b.kind==='physics').groundAxis==='x'
        &&Object.is(n.behaviors.find(b=>b.kind==='physics').groundHeight,i===1?0:-0)
        &&Object.is(n.position.y,i===1?0:-0)&&Object.is(n.scale[['x','y','z'][i]],-0)
        &&n.rules[0].then.axis==='y'&&Object.is(n.rules[0].then.value,i===1?0:-0));
    })()`),true);
    await session.browser.evaluate("document.querySelector('#workspace-undo').click()");
    assert.equal(await session.browser.evaluate(capture),before);
    await session.browser.evaluate("document.querySelector('#workspace-redo').click()");
    assert.equal(await session.browser.evaluate(capture),after);
    await session.restart();
    assert.equal(await session.browser.evaluate(capture),after);
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.canUndo'),false);
  });
});

/** Native DOM and trusted pointer input cover tilted mixed-parent group doors.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true])
test('Chromium mounted mixed-parent Move '+JSON.stringify({pitch,collapsed}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.scale.x=collapsed?0:1;
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message)});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const poses=[row(a,rootWorld),row(b,parentWorld)],pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{dx:13,dy:7,placement:{suppressed:false,entries:[],excludedRoots:[copies.get(a.id),copies.get(b.id)]}});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool=move]').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(dx,dy){transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{dx,dy,placement:{suppressed:false,entries:[],excludedRoots:[copies.get(a.id),copies.get(b.id)]}});return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+poses[0].matrix.e+10,y:outer.top+box.top+poses[0].matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('mountedPlane.api.snapEvidence.active'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointerup');
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(up.point.x-down.point.x,up.point.y-down.point.y),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});

/** File and both link transports mount the actual standalone player unchanged. */
for(const door of ['file','raw','gzip']) test('Chromium signed tilted player admission through '+door,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('(async()=>{const door='+JSON.stringify(door)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {exportFile,validateProject}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {packProject}=await import('/editor/js/sharing.js');
      const state=createEditorState();state.root.id='player-native-root';
      const parent=state.addNode('rect',{x:100,y:100}),body=state.addNode('rect',{x:20,y:30},parent);
      parent.id='player-parent';body.id='player-body';parent.transform.rotation.y=.4;parent.transform.scale.x=-2;
      parent.transform.position.y=17;body.transform.position={x:-0,y:-0,z:-0};body.transform.scale.y=-0;
      state.attachBehavior(body,{kind:'physics',groundAxis:'y',groundHeight:-0});
      state.addRule(body,{id:'player-state',when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:-0}});
      state.setCameraConfig({enabled:true,pitch:door==='raw'?-.6:.4,offsetY:-0,offsetZ:-0});
      const text=exportFile('Tilted signed player',state.root),expected=stringifyProjectData(validateProject(JSON.parse(text)));
      return {text,expected,hash:await packProject(text,{Compression:door==='gzip'?CompressionStream:null})};
    })()`);
    // Hold only the platform frame queue so admission/start is observed at step 0.
    // The production loop, renderer, input and shared step modules are unchanged.
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];requestAnimationFrame=callback=>acceptanceFrames.push(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/player/'+(door==='file'?'':'#'+fixture.hash),'globalThis.gkilnPlayer');
    if(door==='file')await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(['+JSON.stringify(fixture.text)+'],"native.gkiln",{type:"application/json"}));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().name)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    const snapshot=String.raw`(async()=>{const {stringifyProjectData}=await import('/src/project-json.js');return stringifyProjectData(gkilnPlayer.inspect().project);})()`;
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    const start=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...start,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().steps'),0);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    await session.browser.evaluate('document.querySelector("#return-start").click()');
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    // A new invalid import must retire, not retain, the formerly valid game.
    await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(["{}"],"bad.gkiln"));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().project===null&&document.querySelector("#start").disabled)return true;await new Promise(r=>setTimeout(r,20));}return false;})()'),true);
  });
});

/** Real popup receiveWorld execution uses its own unmodified module graph.
 * Hold only the platform scheduler after ready, then drive genuine loop frames.
 * Every captured graph must equal shared-step parity, not merely admission.
 */
for (const pitch of [0,.4,-.6]) test('detached structured clone executes 120 exact tilted steps at '+pitch,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const result=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {stepPlay}=await import('/src/play-step.js');
      const {createKeyState}=await import('/src/key-state.js');
      const state=createEditorState();state.root.id='detached-root';
      const parent=state.addNode('rect',{x:100,y:100}),body=state.addNode('rect',{x:20,y:30},parent);
      parent.id='detached-parent';body.id='detached-body';
      parent.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale.x=-2;
      body.transform.position={x:-0,y:-0,z:-0};
      state.attachBehavior(body,{kind:'drift',vx:7,vy:3,vz:-11});
      state.setCameraConfig({enabled:true,pitch,offsetY:-0,offsetZ:-0});
      const project=serializeScene(state.root,'Detached execution'),authored=stringifyProjectData(project);
      const reference=deserializeScene(project,name=>new Node(name));let keys=createKeyState();
      let popup;
      const ready=new Promise(resolve=>{function receive(event){if(event.source===popup&&event.origin===location.origin&&event.data?.type==='gkiln-play-ready'){removeEventListener('message',receive);resolve();}}addEventListener('message',receive);});
      popup=window.open('/editor/play.html','detached-acceptance');
      if(!popup)throw new Error('Actual detached popup did not open');
      try{
        await ready;
        await popup.eval('('+async function(){
          const {Node}=await import('/src/node.js?b=2026-12-07');
          const original=Node.prototype.addChild,request=requestAnimationFrame,cancel=cancelAnimationFrame;
          let world=null,serial=0;const queue=new Map();
          Node.prototype.addChild=function(child){const result=original.call(this,child);if(this.id==='detached-root')world=this;return result;};
          globalThis.requestAnimationFrame=callback=>{const id=++serial;queue.set(id,callback);return id;};
          globalThis.cancelAnimationFrame=id=>queue.delete(id);
          globalThis.detachedProbe={get world(){return world;},frame(now){const batch=[...queue.values()];queue.clear();for(const callback of batch)callback(now);},restore(){Node.prototype.addChild=original;globalThis.requestAnimationFrame=request;globalThis.cancelAnimationFrame=cancel;}};
        }.toString()+')()');
        popup.postMessage({type:'gkiln-play-world',project},location.origin);
        for(let i=0;i<300&&!popup.detachedProbe.world;i++)await new Promise(r=>setTimeout(r,10));
        if(!popup.detachedProbe.world)throw new Error(popup.document.querySelector('#status').textContent);
        const snapshot=root=>stringifyProjectData(serializeScene(root,'Detached execution'));
        const admitted=snapshot(popup.detachedProbe.world)===authored;
        const trace=[],expected=[];
        for(let frame=0;frame<=120;frame++){
          popup.detachedProbe.frame(frame*1000/60);
          keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});
          trace.push(snapshot(popup.detachedProbe.world));expected.push(snapshot(reference));
        }
        const pause=[...popup.document.querySelectorAll('button')].find(button=>button.textContent==='Pause');
        pause.click();const beforePause=snapshot(popup.detachedProbe.world);popup.detachedProbe.frame(5000);
        const paused=snapshot(popup.detachedProbe.world)===beforePause&&popup.gkilnChoreography.inspect().paused;
        pause.click();popup.detachedProbe.frame(6000);
        const rebased=snapshot(popup.detachedProbe.world)===beforePause;
        popup.document.querySelector('#stop').click();popup.detachedProbe.frame(7000);
        return {admitted,trace,expected,paused,rebased,stopped:snapshot(popup.detachedProbe.world)===beforePause&&popup.document.querySelector('#stop').disabled,detached:stringifyProjectData(project)===authored};
      }finally{popup.detachedProbe?.restore();popup.close();}
    }.toString()+')('+pitch+')');
    assert.equal(result.admitted,true,'Structured clone retains exact signed graph');
    assert.equal(result.trace.length,121);assert.deepEqual(result.trace,result.expected);
    assert.notEqual(result.trace[120],result.trace[0],'The actual runtime advanced, not only its gate');
    assert.equal(result.paused,true);assert.equal(result.rebased,true);assert.equal(result.stopped,true);
    assert.equal(result.detached,true,'The opener authored graph remains untouched');
  });
});
/** Native DOM and trusted pointer input cover tilted mixed-parent group doors.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true])
test('Chromium mounted mixed-parent native '+JSON.stringify({tool,pitch,collapsed}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.scale.x=collapsed?0:1;
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});

/** Stepped file and link runtime parity retains real platform entry and shared passes. */
for(const door of ['file','raw','gzip']) test('Chromium signed tilted player executes 120 fixed steps through '+door,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('(async()=>{const door='+JSON.stringify(door)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {exportFile,validateProject}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {packProject}=await import('/editor/js/sharing.js');
      const state=createEditorState();state.root.id='player-native-root';
      const parent=state.addNode('rect',{x:100,y:100}),body=state.addNode('rect',{x:20,y:30},parent);
      parent.id='player-parent';body.id='player-body';parent.transform.rotation.y=.4;parent.transform.scale.x=-2;
      parent.transform.position.y=17;body.transform.position={x:-0,y:-0,z:-0};body.transform.scale.y=-0;
      state.attachBehavior(body,{kind:'physics',groundAxis:'y',groundHeight:-0});
      state.attachBehavior(body,{kind:'drift',vx:7,vy:3,vz:-11});
      state.addRule(body,{id:'player-state',when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:-0}});
      state.setCameraConfig({enabled:true,pitch:door==='raw'?-.6:.4,offsetY:-0,offsetZ:-0});
      const text=exportFile('Tilted signed player',state.root),expected=stringifyProjectData(validateProject(JSON.parse(text)));
      return {text,expected,hash:await packProject(text,{Compression:door==='gzip'?CompressionStream:null})};
    })()`);
    // Hold only the platform frame queue so admission/start is observed at step 0.
    // The production loop, renderer, input and shared step modules are unchanged.
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];requestAnimationFrame=callback=>acceptanceFrames.push(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/player/'+(door==='file'?'':'#'+fixture.hash),'globalThis.gkilnPlayer');
    if(door==='file')await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(['+JSON.stringify(fixture.text)+'],"native.gkiln",{type:"application/json"}));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().name)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    const snapshot=String.raw`(async()=>{const {stringifyProjectData}=await import('/src/project-json.js');return stringifyProjectData(gkilnPlayer.inspect().project);})()`;
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    const start=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...start,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().steps'),0);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);

    const stepped=await session.browser.evaluate('('+async function(text){
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stepPlay}=await import('/src/play-step.js');
      const {createKeyState}=await import('/src/key-state.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const project=JSON.parse(text),reference=deserializeScene(project,name=>new Node(name));
      let keys=createKeyState();const actual=[],expected=[],steps=[];
      for(let frame=0;frame<=120;frame++){
        const callbacks=acceptanceFrames.splice(0);
        if(callbacks.length!==1)throw new Error('Expected one actual player loop callback, got '+callbacks.length);
        callbacks[0](frame*1000/60);
        keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});
        const state=gkilnPlayer.inspect();steps.push(state.steps);
        actual.push(stringifyProjectData(state.project));
        expected.push(stringifyProjectData(serializeScene(reference,project.name)));
      }
      return {actual,expected,steps};
    }.toString()+')('+JSON.stringify(fixture.text)+')');
    assert.deepEqual(stepped.actual,stepped.expected);
    assert.deepEqual(stepped.steps,Array.from({length:121},(_,i)=>i+1),'Initialization plus 120 genuine fixed updates');
    assert.notEqual(stepped.actual[120],stepped.actual[0]);
    await session.browser.evaluate('document.querySelector("#return-start").click()');
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    // A new invalid import must retire, not retain, the formerly valid game.
    await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(["{}"],"bad.gkiln"));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().project===null&&document.querySelector("#start").disabled)return true;await new Promise(r=>setTimeout(r,20));}return false;})()'),true);
  });
});

/** Native palette drag and keyboard creation use projected root inversion.
 * A collapsed root is an honest refusal, never a guessed local coordinate.
 */
for(const door of ['drag','keyboard']) for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true])
test('Chromium native palette '+JSON.stringify({door,pitch,collapsed}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,collapsed){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {parentDelta,screenToWorld}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette" style="position:fixed;left:180px;top:0"><button data-shape="rect">Rectangle</button></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),view={x:17,y:-13,zoom:1.25,pitch};state.root.id='creation-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      state.root.transform.position={x:23,y:19,z:-31};state.root.transform.rotation.y=.3;state.root.transform.scale={x:collapsed?0:-2,y:1,z:.5};
      const api=createEditorUI(doc,state,{view}),before=stringifyProjectData(serializeScene(state.root));
      const events=[];for(const type of ['pointerdown','pointerup','click','keydown','keyup'])doc.addEventListener(type,event=>{const box=doc.querySelector('#viewport').getBoundingClientRect();events.push({type,detail:event.detail,target:event.target.dataset?.shape??event.target.id,x:(event.clientX-box.left)*806/box.width,y:(event.clientY-box.top)*606/box.height});},true);
      const expected=point=>{const p=screenToWorld(view,point),world=composeWorldTransform([1,0,0,1,0,0],state.root.transform),[a,b,c,d,e,f]=projectWorldTransform(world,pitch),local=parentDelta({a,b,c,d},p.x-e,p.y-f);return local?{x:local.x,y:0,z:-local.y}:null;};
      globalThis.nativeCreation={state,api,events,before,expected,serializeScene,stringifyProjectData,frame};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      const outer=frame.getBoundingClientRect(),button=doc.querySelector('[data-shape=rect]').getBoundingClientRect(),box=doc.querySelector('#viewport').getBoundingClientRect();
      return {button:{x:outer.left+button.left+button.width/2,y:outer.top+button.top+button.height/2},drop:{x:outer.left+box.left+423,y:outer.top+box.top+323}};
    }.toString()+')('+pitch+','+collapsed+')');
    if(door==='keyboard'){
      await session.browser.evaluate("nativeCreation.frame.contentWindow.focus();nativeCreation.frame.contentDocument.querySelector('[data-shape=rect]').focus()");
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    }else{
      await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.button});
      await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.button,button:'left',buttons:1,clickCount:1});
      await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.drop,button:'left',buttons:1});
      await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.drop,button:'left',buttons:0,clickCount:1});
    }
    const result=await session.browser.evaluate('('+function(door){const f=nativeCreation,up=f.events.find(e=>e.type==='pointerup'),click=f.events.find(e=>e.type==='click');const point=door==='keyboard'?{x:403,y:303}:up;return {count:f.state.root.children.length,position:f.state.root.children[0]?.transform.position??null,expected:f.expected(point),before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),activated:door==='keyboard'?click?.detail===0:!!up,events:f.events};}.toString()+')('+JSON.stringify(door)+')');
    assert.equal(result.activated,true,JSON.stringify(result.events));
    assert.equal(result.count,collapsed?0:1,JSON.stringify(result.events));assert.deepEqual(result.position,result.expected);
    if(collapsed)assert.equal(result.after,result.before);
  });
});

/** Actual Alt-drag reparenting shares the complete native pose preparation.
 * A descendant drop rejects the whole edit, retaining the authored graph.
 */
for(const pitch of [0,.4,-.6]) for(const cycle of [false,true])
test('Chromium tilted native reparent '+JSON.stringify({pitch,cycle}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,cycle){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='reparent-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const body=state.addNode('rect',{x:120,y:100}),target=state.addNode('rect',{x:cycle?280:400,y:cycle?200:300},cycle?body:state.root);
      body.id='reparent-body';target.id='reparent-target';body.transform.position.y=-0;body.transform.rotation.y=.2;body.transform.scale.y=-0;
      target.transform.position.y=37;target.transform.rotation.y=.4;target.transform.scale={x:-2,y:1,z:2};
      state.selectNode(body);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message)});doc.querySelector('[data-tool=move]').click();
      const before=stringifyProjectData(serializeScene(state.root)),copy=deserializeScene(JSON.parse(before),name=>new Node(name));
      const probe=createEditorState();Object.assign(probe.root,copy);const cbody=copy.children[0],ctarget=cycle?cbody.children[0]:copy.children[1];probe.selectNode(cbody);
      const admission=probe.reparentSelection(cbody,ctarget),expected=stringifyProjectData(serializeScene(probe.root));
      const base=composeWorldTransform([1,0,0,1,0,0],state.root.transform),bw=composeWorldTransform(base,body.transform),tw=composeWorldTransform(cycle?bw:base,target.transform);
      const b=projectWorldTransform(bw,pitch),t=projectWorldTransform(tw,pitch),outer=frame.getBoundingClientRect(),box=doc.querySelector('#viewport').getBoundingClientRect();
      const events=[];doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY,alt:e.altKey}),true);
      globalThis.nativeReparent={state,api,errors,before,expected,admission,events,stringifyProjectData,serializeScene};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {start:{x:outer.left+box.left+b[4],y:outer.top+box.top+b[5]},end:{x:outer.left+box.left+t[4],y:outer.top+box.top+t[5]},admission};
    }.toString()+')('+pitch+','+cycle+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start,modifiers:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,modifiers:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1,modifiers:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.end,button:'left',buttons:0,modifiers:1,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeReparent;return {before:f.before,expected:f.expected,actual:f.stringifyProjectData(f.serializeScene(f.state.root)),errors:f.errors,events:f.events};})()');
    assert.equal(result.events.length,1);assert.equal(result.events[0].alt,true);
    assert.equal(prepared.admission.changed,!cycle);assert.equal(result.actual,result.expected);
    if(cycle){assert.equal(result.actual,result.before);assert.deepEqual(result.errors,[prepared.admission.reason]);}
    else {assert.notEqual(result.actual,result.before);assert.deepEqual(result.errors,[]);}
  });
});

/** Native tile strokes keep their owning inherited plane across selection edits.
 * Trusted pointer delivery covers pitched shear/reflection and collapsed refusal.
 * Exact whole-map expectations use authored integer cells, not a second inverse.
 */
for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true]) for(const tool of ['brush','rectangle'])
test('Chromium native tile ownership '+JSON.stringify({pitch,collapsed,tool}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,collapsed,tool){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountTiles}=await import('/editor/js/tiles-panel.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><body style="margin:0"><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><button id="tab-tiles">Tiles</button><div id="dock-tiles"></div>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch};
      state.root.transform.position={x:400,y:19,z:-110};state.root.transform.rotation.y=.2;state.root.transform.scale={x:1.3,y:1,z:.8};
      const node=state.addNode('tilemap'),other=state.addNode('tilemap',{x:90,y:50});
      node.transform.position.y=-0;node.transform.rotation.y=-.4;node.transform.scale={x:collapsed?0:-.8,y:1,z:1.1};
      for(const n of [node,other])state.setTilemap(n,{...n.tilemap,columns:6,rows:4,layers:[{name:'Ground',solid:false,solidTiles:[],cells:Array(24).fill(-1)}]});
      state.selectNode(node);const hooks={begin:0,end:0},errors=[],events=[],controller=new AbortController();
      doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY}),true);
      const api=mountTiles(doc,state,{active:()=>true,refresh:()=>{},report:message=>errors.push(message),signal:controller.signal,view,beginGesture:()=>hooks.begin++,endGesture:()=>hooks.end++});
      [...doc.querySelectorAll('button')].find(b=>b.textContent===tool).click();
      const parent=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(parent,node.transform),pitch);
      const outer=frame.getBoundingClientRect(),box=doc.querySelector('canvas').getBoundingClientRect();
      const screen=(x,y)=>({x:outer.left+box.left+m[0]*x+m[2]*y+m[4],y:outer.top+box.top+m[1]*x+m[3]*y+m[5]});
      const before=stringifyProjectData(serializeScene(state.root));
      globalThis.nativeTiles={state,node,other,api,controller,hooks,errors,events,before,stringifyProjectData,serializeScene};
      return {start:screen(16,16),end:screen(144,80)};
    }.toString()+')('+pitch+','+collapsed+','+JSON.stringify(tool)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,clickCount:1});
    await session.browser.evaluate('nativeTiles.state.selectNode(nativeTiles.other)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.end,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeTiles;return {cells:f.node.tilemap.layers[0].cells,other:f.other.tilemap.layers[0].cells,hooks:f.hooks,errors:f.errors,events:f.events,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root))};})()');
    assert.equal(result.events.length,1);assert.deepEqual(result.other,Array(24).fill(-1));
    const expected=Array(24).fill(-1);
    if(!collapsed){if(tool==='rectangle'){for(let y=0;y<=2;y++)for(let x=0;x<=4;x++)expected[y*6+x]=0;}else for(const [x,y] of [[0,0],[1,1],[2,1],[3,2],[4,2]])expected[y*6+x]=0;}
    assert.deepEqual(result.cells,expected);assert.deepEqual(result.hooks,collapsed?{begin:0,end:0}:{begin:1,end:1});
    if(collapsed){assert.equal(result.after,result.before);assert.equal(result.errors.length,1);}else assert.deepEqual(result.errors,[]);
    await session.browser.evaluate('nativeTiles.controller.abort()');
  });
});

/** Native touch delivery uses the real camera inverse and captured target set.
 * CSS/backing-store scaling, inherited shear and layout-loss retirement share
 * the production reducer. No phone hardware or canvas-pixel proof is implied.
 */
for(const pitch of [0,.4,-.6]) for(const layoutLost of [false,true])
test('Chromium native touch camera and retirement '+JSON.stringify({pitch,layoutLost}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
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
      const before=stringifyProjectData(serializeScene(state.root)),stop=input.startInput(state.root),unbind=input.bindTouchInput(canvas,state.root,()=>true);
      const view=camera.runtimeCameraView(state.root,806,606),base=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(base,node.transform),pitch);
      const screen={x:m[4]*view.zoom+view.x,y:m[5]*view.zoom+view.y},box=canvas.getBoundingClientRect();
      globalThis.nativeTouch={state,node,canvas,input,camera,stop,unbind,before,stringifyProjectData,serializeScene};
      return {x:box.left+screen.x/2,y:box.top+screen.y/2,id:node.id};
    }.toString()+')('+pitch+')');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:prepared.x,y:prepared.y,id:7}]});
    const begin=await session.browser.evaluate('(()=>{const f=nativeTouch,s=f.input.sampleInput(f.state.root),e=s.events[0],v=f.camera.runtimeCameraView(f.state.root,806,606);return {s,expected:f.input.touchWorldPosition(f.state.root,e.screen,806,606,v)};})()');
    assert.equal(begin.s.activeCount,1);assert.equal(begin.s.events.length,1);assert.deepEqual(begin.s.events[0].targets,[prepared.id]);
    assert.deepEqual(begin.s.events[0].world,begin.expected);assert.equal(begin.s.events[0].world.y,0);
    if(layoutLost)await session.browser.evaluate("nativeTouch.canvas.style.width='0px';nativeTouch.canvas.style.height='0px'");
    else await session.browser.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:prepared.x+120,y:prepared.y+60,id:7}]});
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(()=>{const f=nativeTouch,s=f.input.sampleInput(f.state.root);f.unbind();const style={touchAction:f.canvas.style.touchAction,userSelect:f.canvas.style.userSelect};f.stop();return {s,style,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),stopped:f.input.readInput(f.state.root)};})()');
    assert.equal(end.s.activeCount,0);const event=end.s.events.at(-1);assert.equal(event.type,'end');assert.deepEqual(event.targets,[prepared.id]);
    assert.equal(event.cancelled,layoutLost);if(layoutLost)assert.deepEqual(event.screen,begin.s.events[0].screen);
    assert.deepEqual(end.style,{touchAction:'pan-x',userSelect:'text'});assert.equal(end.after,end.before);assert.equal(end.stopped.steps,0);
  });
});

/** Native keyboard and wheel controls share the disposable XYZ camera session.
 * Mounted authored fields use the same validated state methods as code. Stop
 * removes zoom listeners without changing the authored project or pitch.
 */
for(const pitch of [0,.4,-.6])
test('Chromium camera controls XYZ shortcut and zoom '+pitch,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountPlaySettings,bindPlayZoom}=await import('/editor/js/play-camera-controls.js');
      const camera=await import('/src/play-camera.js');const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.setCameraConfig({enabled:true,pitch,smoothingX:.2,smoothingY:.2,smoothingZ:.2});
      const host=document.createElement('div');host.style.cssText='position:fixed;inset:0;overflow:auto;background:white;z-index:99999';document.body.append(host);
      mountPlaySettings(host,state);host.querySelector('details').open=true;
      const canvas=document.createElement('canvas');canvas.width=806;canvas.height=606;canvas.tabIndex=0;canvas.style.cssText='position:fixed;right:0;top:0;width:100px;height:100px;z-index:100000';document.body.append(canvas);
      camera.runtimeCamera(state.root,806,606);
      const f={state,host,canvas,camera,serializeScene,stringifyProjectData,paused:false};
      f.unbind=bindPlayZoom(canvas,state.root,()=>f.paused);globalThis.nativeCamera=f;
    }.toString()+')('+pitch+')');
    async function edit(selector,text){
      await session.browser.evaluate('(()=>{const e=nativeCamera.host.querySelector('+JSON.stringify(selector)+');e.scrollIntoView();e.focus();})()');
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',modifiers:2,windowsVirtualKeyCode:65});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',modifiers:2,windowsVirtualKeyCode:65});
      await session.browser.send('Input.insertText',{text});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
    }
    await edit('#camera-smoothingZ','0.5');
    const split=await session.browser.evaluate("({config:nativeCamera.camera.readCameraConfig(nativeCamera.state.root),quick:nativeCamera.host.querySelector('#play-cameraSmoothing').value})");
    assert.equal(split.config.smoothingZ,.5);assert.equal(split.config.smoothingX,.2);assert.equal(split.config.smoothingY,.2);assert.equal(split.quick,'');
    await edit('#play-cameraSmoothing','0.7');
    const equal=await session.browser.evaluate("nativeCamera.camera.readCameraConfig(nativeCamera.state.root)");
    for(const key of ['smoothingX','smoothingY','smoothingZ'])assert.equal(equal[key],.7);
    const before=await session.browser.evaluate('nativeCamera.stringifyProjectData(nativeCamera.serializeScene(nativeCamera.state.root))');
    await session.browser.evaluate('nativeCamera.canvas.focus()');
    // CDP uses bit 8 for Shift. Bit 1 is Alt, which production correctly ignores.
    async function plus(){await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'+',code:'Equal',modifiers:8});await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'+',code:'Equal',modifiers:8});}
    await plus();assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1.25);
    const point=await session.browser.evaluate('(()=>{const b=nativeCamera.canvas.getBoundingClientRect();return {x:b.left+20,y:b.top+20};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:100});
    await session.browser.evaluate('(async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);})()');
    assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1);
    await session.browser.evaluate('nativeCamera.paused=true');await plus();
    assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1);
    await session.browser.evaluate("nativeCamera.paused=false;nativeCamera.host.querySelector('#play-cameraSmoothing').focus()");await plus();
    assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1);
    await session.browser.evaluate('nativeCamera.unbind();nativeCamera.canvas.focus()');await plus();
    const after=await session.browser.evaluate('(()=>{const f=nativeCamera;return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),zoom:f.camera.playCameraSession(f.state.root).zoom,pitch:f.camera.playCameraSession(f.state.root).pitch};})()');
    assert.equal(after.zoom,1);assert.equal(after.pitch,pitch);assert.equal(after.text,before);
  });
});

/** Native inherited shear and finite-authored overflow exercise group admission.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['shear','overflow'])
test('Chromium mounted inherited shear or overflow '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=mode==='overflow';
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:collapsed?1e308:1.7,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:collapsed?1e308:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});


/** Native tile strokes keep their owning inherited plane across selection edits.
 * Trusted pointer delivery covers pitched shear/reflection and collapsed refusal.
 * Exact whole-map expectations use authored integer cells, not a second inverse.
 */
for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true]) for(const tool of ['erase','flood','eyedropper'])
test('Chromium native tile effect tools '+JSON.stringify({pitch,collapsed,tool}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,collapsed,tool){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountTiles}=await import('/editor/js/tiles-panel.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><body style="margin:0"><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><button id="tab-tiles">Tiles</button><div id="dock-tiles"></div>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch};
      state.root.transform.position={x:400,y:19,z:-110};state.root.transform.rotation.y=.2;state.root.transform.scale={x:1.3,y:1,z:.8};
      const node=state.addNode('tilemap'),other=state.addNode('tilemap',{x:90,y:50});
      node.transform.position.y=-0;node.transform.rotation.y=-.4;node.transform.scale={x:collapsed?0:-.8,y:1,z:1.1};
      for(const n of [node,other])state.setTilemap(n,{...n.tilemap,grid:{columns:2,rows:1},columns:6,rows:4,layers:[{name:'Ground',solid:false,solidTiles:[],cells:Array(24).fill(tool==='erase'?0:tool==='eyedropper'?1:-1)}]});
      state.selectNode(node);const hooks={begin:0,end:0},errors=[],events=[],controller=new AbortController();
      doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY}),true);
      const api=mountTiles(doc,state,{active:()=>true,refresh:()=>{},report:message=>errors.push(message),signal:controller.signal,view,beginGesture:()=>hooks.begin++,endGesture:()=>hooks.end++});
      [...doc.querySelectorAll('button')].find(b=>b.textContent===tool).click();
      const parent=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(parent,node.transform),pitch);
      const outer=frame.getBoundingClientRect(),box=doc.querySelector('canvas').getBoundingClientRect();
      const screen=(x,y)=>({x:outer.left+box.left+m[0]*x+m[2]*y+m[4],y:outer.top+box.top+m[1]*x+m[3]*y+m[5]});
      const before=stringifyProjectData(serializeScene(state.root));
      globalThis.nativeTiles={state,node,other,api,controller,hooks,errors,events,before,stringifyProjectData,serializeScene,chosen:()=>Number(doc.querySelector('[aria-label="Chosen tile index"]').value)};
      return {start:screen(16,16),end:screen(144,80)};
    }.toString()+')('+pitch+','+collapsed+','+JSON.stringify(tool)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,clickCount:1});
    await session.browser.evaluate('nativeTiles.state.selectNode(nativeTiles.other)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.end,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeTiles;return {cells:f.node.tilemap.layers[0].cells,other:f.other.tilemap.layers[0].cells,hooks:f.hooks,errors:f.errors,events:f.events,chosen:f.chosen(),before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root))};})()');
    assert.equal(result.events.length,1);assert.deepEqual(result.other,Array(24).fill(tool==='erase'?0:tool==='eyedropper'?1:-1));
    const expected=Array(24).fill(tool==='erase'?0:tool==='eyedropper'?1:-1);
    if(!collapsed){if(tool==='flood')expected.fill(0);if(tool==='erase')for(const [x,y] of [[0,0],[1,1],[2,1],[3,2],[4,2]])expected[y*6+x]=-1;}
    assert.equal(result.chosen,!collapsed&&tool==='eyedropper'?1:0);
    assert.deepEqual(result.cells,expected);assert.deepEqual(result.hooks,collapsed||tool==='eyedropper'?{begin:0,end:0}:{begin:1,end:1});
    if(collapsed||tool==='eyedropper')assert.equal(result.after,result.before);
    if(collapsed)assert.equal(result.errors.length,1);else assert.deepEqual(result.errors,[]);
    await session.browser.evaluate('nativeTiles.controller.abort()');
  });
});


/** Tile metadata and capture retirement use the real mounted panel handlers.
 * The last admitted rectangle is committed before changing a layer or grid.
 * Cancellation has no new inverse and may not invent a cell from event zeroes.
 */
for(const pitch of [0,.4,-.6]) for(const mode of ['resize','rename','remove','lost','invalid','cancel','abort'])
test('Chromium native tile metadata retirement '+JSON.stringify({pitch,mode}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountTiles}=await import('/editor/js/tiles-panel.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><body style="margin:0"><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><button id="tab-tiles">Tiles</button><div id="dock-tiles"></div>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch};
      state.root.transform.position={x:400,y:19,z:-110};state.root.transform.rotation.y=.2;state.root.transform.scale={x:1.3,y:1,z:.8};
      const collapsed=false,tool='rectangle';
      const node=state.addNode('tilemap'),other=state.addNode('tilemap',{x:90,y:50});
      node.transform.position.y=-0;node.transform.rotation.y=-.4;node.transform.scale={x:collapsed?0:-.8,y:1,z:1.1};
      for(const n of [node,other])state.setTilemap(n,{...n.tilemap,columns:6,rows:4,layers:[{name:'Ground',solid:false,solidTiles:[],cells:Array(24).fill(-1)},{name:'Other',solid:false,solidTiles:[],cells:Array(24).fill(-1)}]});
      state.selectNode(node);const hooks={begin:0,end:0},errors=[],events=[],controller=new AbortController();
      doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY}),true);
      const api=mountTiles(doc,state,{active:()=>true,refresh:()=>{},report:message=>errors.push(message),signal:controller.signal,view,beginGesture:()=>hooks.begin++,endGesture:()=>hooks.end++});
      [...doc.querySelectorAll('button')].find(b=>b.textContent===tool).click();
      const parent=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(parent,node.transform),pitch);
      const outer=frame.getBoundingClientRect(),box=doc.querySelector('canvas').getBoundingClientRect();
      const screen=(x,y)=>({x:outer.left+box.left+m[0]*x+m[2]*y+m[4],y:outer.top+box.top+m[1]*x+m[3]*y+m[5]});
      const before=stringifyProjectData(serializeScene(state.root));
      globalThis.nativeTiles={doc,view,canvas:doc.querySelector('canvas'),state,node,other,api,controller,hooks,errors,events,before,stringifyProjectData,serializeScene};
      return {start:screen(16,16),end:screen(144,80)};
    }.toString()+')('+pitch+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1});
    await session.browser.evaluate('('+function(mode){
      const f=nativeTiles;
      const field=(label,value)=>{const e=f.doc.querySelector('[aria-label="'+label+'"]');e.value=value;e.dispatchEvent(new Event('change'));};
      if(mode==='resize')field('Map columns','8');
      if(mode==='rename')field('Layer name','Renamed');
      if(mode==='remove')[...f.doc.querySelectorAll('button')].find(b=>b.textContent==='Remove tile layer').click();
      if(mode==='invalid')f.view.zoom=0;
      if(mode==='abort')f.controller.abort();
      if(['lost','cancel','invalid'].includes(mode))f.canvas.dispatchEvent(new PointerEvent(mode==='lost'?'lostpointercapture':'pointercancel',{pointerId:1,clientX:0,clientY:0,bubbles:true}));
    }.toString()+')('+JSON.stringify(mode)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.start,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeTiles;return {map:f.node.tilemap,hooks:f.hooks,errors:f.errors};})()');
    assert.deepEqual(result.hooks,{begin:1,end:1});assert.deepEqual(result.errors,[]);
    const columns=mode==='resize'?8:6,expected=Array(columns*4).fill(-1);
    if(mode!=='remove')for(let y=0;y<=2;y++)for(let x=0;x<=4;x++)expected[y*columns+x]=0;
    assert.equal(result.map.columns,columns);
    assert.equal(result.map.layers[0].name,mode==='rename'?'Renamed':mode==='remove'?'Other':'Ground');
    assert.deepEqual(result.map.layers[0].cells,expected);
    await session.browser.evaluate('nativeTiles.controller.abort()');
  });
});

/** Paused mounted touch bindings reject new samples but retire owned pointers.
 * Multiple retained target sets survive layout loss, end and capture loss.
 * These are Chromium surface events, not physical-device certification.
 */
for(const pitch of [0,.4,-.6]) for(const layoutLost of [false,true]) for(const ending of ['end','cancel','lost'])
test('Chromium paused multi-touch retirement '+JSON.stringify({pitch,layoutLost,ending}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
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
    await session.browser.send('Input.dispatchTouchEvent',{type:ending==='cancel'?'touchCancel':'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(()=>{const f=nativeTouch;f.setActive(true);const s=f.input.sampleInput(f.state.root);f.unbind();const style={touchAction:f.canvas.style.touchAction,userSelect:f.canvas.style.userSelect};f.stop();return {s,style,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),stopped:f.input.readInput(f.state.root)};})()');
    assert.equal(end.s.activeCount,0);assert.equal(end.s.events.length,2);
    for(const event of end.s.events){const old=begin.touches.find(e=>e.pointerId===event.pointerId);assert.equal(event.type,'end');assert.equal(event.cancelled,true);assert.deepEqual(event.screen,old.screen);assert.deepEqual(event.targets,old.targets);}
    assert.deepEqual(end.style,{touchAction:'pan-x',userSelect:'text'});assert.equal(end.after,end.before);assert.equal(end.stopped.steps,0);
  });
});

/** Actual main-editor Play keeps native camera state disposable through history.
 * A held platform frame queue drives the real loop, renderer and shared passes.
 * Follow, bounds and seeded shake are compared on independent complete graphs.
 */
for(const pitch of [0,.4,-.6])
test('Chromium main editor native camera Play history '+pitch,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.id='camera-editor-root';
      const target=state.addNode('rect');target.id='camera-follow-body';target.transform.position={x:100,y:40,z:-100};
      state.attachBehavior(target,{kind:'drift',vx:7,vy:3,vz:-11});
      state.setCameraConfig({enabled:true,followTarget:target.id,pitch,smoothingX:.2,smoothingY:.3,smoothingZ:.4,offsetX:5,offsetY:5,offsetZ:-2,
        bounds:{minX:120,maxX:160,minY:30,maxY:35,minZ:-140,maxZ:-110},shake:{strength:8,duration:.3,seed:17}});
      state.addRule(target,{id:'camera-start-shake',when:{kind:'worldStart'},then:{kind:'cameraShake'}});
      saveWorkspace('Native camera editor',state.root);
      return stringifyProjectData(serializeScene(state.root,'Native camera editor'));
    }.toString()+')('+pitch+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];const platformFrame=requestAnimationFrame.bind(window);requestAnimationFrame=callback=>callback.name==="frame"?acceptanceFrames.push(callback):platformFrame(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/editor/');
    assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#camera-offsetY").value="-0";document.querySelector("#camera-offsetY").dispatchEvent(new Event("change"))');
    const authored=await session.browser.evaluate(capture),history=await session.browser.evaluate('gkilnCreation.inspect().workspace');
    assert.notEqual(authored,fixture);assert.equal(history.canUndo,true);
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");globalThis.cameraAddChild=Node.prototype.addChild;Node.prototype.addChild=function(child){const result=cameraAddChild.call(this,child);if(this.id==="camera-editor-root")globalThis.nativeCameraRoot=this;return result;};})()');
    const play=await session.browser.evaluate('(()=>{const r=document.querySelector("#play-toggle").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...play,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...play,button:'left',buttons:0,clickCount:1});
    await session.browser.evaluate('new Promise(resolve=>setTimeout(resolve,100))');
    assert.equal(await session.browser.evaluate('gkilnRest.inspect().playing'),true);
    const trace=await session.browser.evaluate('('+async function(authored){
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');const {Node}=await import('/src/node.js');
      const {stepPlay}=await import('/src/play-step.js');const {createKeyState}=await import('/src/key-state.js');
      const camera=await import('/src/play-camera.js');const {stringifyProjectData}=await import('/src/project-json.js');
      const actualRoot=globalThis.nativeCameraRoot;
      const project=JSON.parse(authored),reference=deserializeScene(project,name=>new Node(name));
      // Reference deserialization also uses addChild. Restore the real captured
      // preview after construction, then retire the temporary interception.
      Node.prototype.addChild=cameraAddChild;
      const actual=[],expected=[],centers=[];let keys=createKeyState();
      const canvas=document.querySelector('#viewport'),width=canvas.width,height=canvas.height;
      for(let frame=0;frame<=120;frame++){
        const callbacks=acceptanceFrames.splice(0);if(callbacks.length!==1)throw new Error('Expected one main editor callback, got '+callbacks.length+' '+callbacks.map(callback=>callback.name).join(','));callbacks[0](frame*1000/60);
        keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:(root,dt)=>camera.updateCamera(root,dt,width,height)});
        actual.push(stringifyProjectData({project:serializeScene(actualRoot,project.name),camera:camera.runtimeCamera(actualRoot,width,height),view:camera.runtimeCameraView(actualRoot,width,height)}));
        expected.push(stringifyProjectData({project:serializeScene(reference,project.name),camera:camera.runtimeCamera(reference,width,height),view:camera.runtimeCameraView(reference,width,height)}));
        centers.push({...camera.runtimeCamera(actualRoot,width,height).position});
      }
      return {actual,expected,centers};
    }.toString()+')('+JSON.stringify(authored)+')');
    assert.deepEqual(trace.actual,trace.expected);
    for(const p of trace.centers){assert.ok(p.x>=120&&p.x<=160);assert.ok(p.y>=30&&p.y<=35);assert.ok(p.z>=-140&&p.z<=-110);}
    await session.browser.evaluate('document.querySelector("#play-pause").click()');
    const paused=await session.browser.evaluate('gkilnRest.inspect()');
    await session.browser.evaluate('acceptanceFrames.splice(0).forEach(callback=>callback(99999))');
    assert.deepEqual(await session.browser.evaluate('gkilnRest.inspect()'),paused);
    await session.browser.evaluate('document.querySelector("#play-toggle").click()');
    assert.equal(await session.browser.evaluate(capture),authored);assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'),history);
    await session.browser.evaluate('document.querySelector("#workspace-undo").click()');assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#workspace-redo").click()');assert.equal(await session.browser.evaluate(capture),authored);
  });
});

/** Actual standalone Start and Return/import retire every held input session.
 * Native multi-touch uses the player's real surface and unchanged input module.
 * A second Start owns a fresh world; old release events cannot leak into it.
 */
for(const pitch of [0,.4,-.6]) for(const retirement of ['return','invalid'])
test('Chromium standalone native touch lifecycle '+JSON.stringify({pitch,retirement}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const text=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');const {exportFile}=await import('/editor/js/project.js');
      const state=createEditorState();state.root.id='player-touch-root';const node=state.addNode('rect');node.id='player-touch-body';node.transform.position={x:480,y:20,z:-300};
      state.setCameraConfig({enabled:true,pitch,offsetY:-0,offsetZ:-0});return exportFile('Native player touch',state.root);
    }.toString()+')('+pitch+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];requestAnimationFrame=callback=>acceptanceFrames.push(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/player/','globalThis.gkilnPlayer');
    await session.browser.evaluate('('+async function(text){
      const {Node}=await import('/src/node.js');globalThis.playerAddChild=Node.prototype.addChild;
      Node.prototype.addChild=function(child){const result=playerAddChild.call(this,child);if(this.id==='player-touch-root')globalThis.playerTouchRoot=this;return result;};
      const transfer=new DataTransfer();transfer.items.add(new File([text],'touch.gkiln'));const field=document.querySelector('#game-file');field.files=transfer.files;field.dispatchEvent(new Event('change',{bubbles:true}));
      for(let i=0;i<300&&!gkilnPlayer.inspect().name;i++)await new Promise(resolve=>setTimeout(resolve,20));
      globalThis.playerTouchStyle={touchAction:document.querySelector('canvas').style.touchAction,userSelect:document.querySelector('canvas').style.userSelect};
    }.toString()+')('+JSON.stringify(text)+')');
    const start=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...start,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);

    const point=await session.browser.evaluate('(async()=>{const camera=await import("/src/play-camera.js");const c=document.querySelector("canvas"),v=camera.runtimeCameraView(playerTouchRoot,c.width,c.height),box=c.getBoundingClientRect();const y=Math.sin('+pitch+')*20-Math.cos('+pitch+')*(-300);return {x:box.left+(480*v.zoom+v.x)*box.width/c.width,y:box.top+(y*v.zoom+v.y)*box.height/c.height};})()');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:7},{x:point.x+1,y:point.y+1,id:8}]});
    const begin=await session.browser.evaluate('(async()=>{const input=await import("/src/input.js");globalThis.retiredPlayerRoot=playerTouchRoot;return input.sampleInput(playerTouchRoot);})()');
    assert.equal(begin.activeCount,2);for(const event of begin.events)assert.deepEqual(event.targets,['player-touch-body']);
    await session.browser.evaluate('('+function(retirement){if(retirement==='return')document.querySelector('#return-start').click();else{const transfer=new DataTransfer();transfer.items.add(new File(['{}'],'bad.gkiln'));const field=document.querySelector('#game-file');field.files=transfer.files;field.dispatchEvent(new Event('change',{bubbles:true}));}}.toString()+')('+JSON.stringify(retirement)+')');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(async()=>{const input=await import("/src/input.js"),c=document.querySelector("canvas");return {input:input.readInput(retiredPlayerRoot),playing:gkilnPlayer.inspect().playing,style:{touchAction:c.style.touchAction,userSelect:c.style.userSelect},before:playerTouchStyle};})()');
    assert.equal(end.playing,false);assert.equal(end.input.activeCount,0);assert.equal(end.input.steps,0);assert.deepEqual(end.input.events,[]);assert.deepEqual(end.style,end.before);
    if(retirement==='return'){
    const restart=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...restart,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...restart,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);

      const restarted=await session.browser.evaluate('(async()=>{const input=await import("/src/input.js");return {fresh:playerTouchRoot!==retiredPlayerRoot,input:input.sampleInput(playerTouchRoot)};})()');
      assert.equal(restarted.fresh,true);assert.equal(restarted.input.activeCount,0);assert.deepEqual(restarted.input.events,[]);
      await session.browser.evaluate('document.querySelector("#return-start").click()');
    }else assert.equal(await session.browser.evaluate('document.querySelector("#start").disabled'),true);
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");Node.prototype.addChild=playerAddChild;})()');
  });
});
/** Native singular and unrepresentable parent inverses exercise atomic admission.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['positive-zero','negative-zero','subnormal'])
test('Chromium mounted degenerate parent inverse '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=true;
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+',mode='+JSON.stringify(mode)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:mode==='positive-zero'?0:mode==='negative-zero'?-0:Number.MIN_VALUE,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});



/** Actual workspace tile transactions survive metadata, owner and layout changes.
 * Trusted mouse samples open the production stroke. DOM commands exercise the
 * mounted dock while capture is held; every undo edge compares the whole graph.
 * This is zero-pitch workspace acceptance, not a tilted-view certification.
 */
for(const mode of ['reorder','resize','mixed'])
test('Chromium main workspace tile history '+mode,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('('+async function(){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.id='tile-history-root';
      const node=state.addNode('tilemap');node.id='tile-history-map';node.transform.position={x:40,y:-0,z:-40};
      state.setTilemap(node,{...node.tilemap,tileWidth:16,tileHeight:16,columns:6,rows:4,layers:['Ground','Other'].map(name=>({name,solid:false,solidTiles:[],cells:Array(24).fill(-1)}))});
      const other=state.addNode('tilemap');other.id='tile-history-other';other.transform.position={x:220,y:17,z:-80};
      saveWorkspace('Tile history',state.root);return stringifyProjectData(serializeScene(state.root,'Tile history'));
    }.toString()+')()');
    await session.browser.open(session.origin+'/editor/');
    assert.equal(await session.browser.evaluate(capture),fixture);
    const points=await session.browser.evaluate(String.raw`(()=>{
      document.querySelector('[data-node-id="tile-history-map"] .tree-label').click();document.querySelector('#tab-tiles').click();
      [...document.querySelectorAll('#dock-tiles button')].find(b=>b.textContent==='rectangle').click();
      const canvas=document.querySelector('#viewport');window.addEventListener('pointerdown',e=>globalThis.tilePointer=e.pointerId,{capture:true});
      const r=canvas.getBoundingClientRect(),v=gkilnCreation.inspect().view;
      return [48,80].map((x,i)=>({x:r.left+(x*v.zoom+v.x)*r.width/canvas.width,y:r.top+((i?64:48)*v.zoom+v.y)*r.height/canvas.height}));
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...points[0],button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...points[1],button:'left',buttons:1});
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.gesture'),true);
    const expected=await session.browser.evaluate('('+async function(fixture,mode){
      const {stringifyProjectData}=await import('/src/project-json.js');
      const project=JSON.parse(fixture),map=project.world.children.find(n=>n.id==='tile-history-map').tilemap;
      for(let y=0;y<=1;y++)for(let x=0;x<=2;x++)map.layers[0].cells[y*6+x]=0;
      const stroke=stringifyProjectData(project);
      if(mode==='reorder')[map.layers[0],map.layers[1]]=[map.layers[1],map.layers[0]];
      else {for(const layer of map.layers)layer.cells=Array.from({length:16},(_,i)=>layer.cells[Math.floor(i/4)*6+i%4]);map.columns=4;}
      return {stroke,final:stringifyProjectData(project)};
    }.toString()+')('+JSON.stringify(fixture)+','+JSON.stringify(mode)+')');
    await session.browser.evaluate('('+function(mode){
      const field=(label,value)=>{const e=document.querySelector('[aria-label="'+label+'"]');e.value=value;e.dispatchEvent(new Event('change'));};
      if(mode==='mixed'){
        document.querySelector('[data-node-id="tile-history-other"] .tree-label').click();
        [...document.querySelectorAll('#dock-tiles button')].find(b=>b.textContent==='erase').click();
        const canvas=document.querySelector('#viewport');canvas.style.width='0px';canvas.style.height='0px';
        canvas.dispatchEvent(new PointerEvent('lostpointercapture',{pointerId:tilePointer}));
        canvas.style.width='';canvas.style.height='';
        document.querySelector('[data-node-id="tile-history-map"] .tree-label').click();document.querySelector('#tab-tiles').click();
      }
      if(mode==='reorder')[...document.querySelectorAll('#dock-tiles button')].find(b=>b.textContent==='Layer up').click();
      else field('Map columns','4');
    }.toString()+')('+JSON.stringify(mode)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...points[1],button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.gesture'),false);
    assert.equal(await session.browser.evaluate(capture),expected.final);
    for(const text of [expected.stroke,fixture]){await session.browser.evaluate('document.querySelector("#workspace-undo").click()');assert.equal(await session.browser.evaluate(capture),text);}
    for(const text of [expected.stroke,expected.final]){await session.browser.evaluate('document.querySelector("#workspace-redo").click()');assert.equal(await session.browser.evaluate(capture),text);}
    await session.restart();assert.equal(await session.browser.evaluate(capture),expected.final);
  });
});

/** Actual editor Pause/Resume and Stop retire native owned multi-pointer input.
 * The authored graph and history never become an input session. Replacement
 * Play must acquire a fresh root, including after a release during layout loss.
 */
for(const pitch of [0,.4,-.6])for(const layoutLost of [false,true])
test('Chromium main editor native multi-pointer pause replacement '+JSON.stringify({pitch,layoutLost}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');const {saveWorkspace}=await import('/editor/js/project.js');
      const s=createEditorState();s.root.id='main-touch-root';const n=s.addNode('rect');n.id='main-touch-body';n.transform.position={x:80,y:-0,z:-80};
      s.setCameraConfig({enabled:true,followTarget:n.id,pitch,offsetY:-0,offsetZ:-0});saveWorkspace('Main touch',s.root);
    }.toString()+')('+pitch+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];const pf=requestAnimationFrame.bind(window);requestAnimationFrame=callback=>callback.name==="frame"?acceptanceFrames.push(callback):pf(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/editor/');
    const authored=await session.browser.evaluate(capture),history=await session.browser.evaluate('gkilnCreation.inspect().workspace');
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");globalThis.touchAdd=Node.prototype.addChild;Node.prototype.addChild=function(child){const r=touchAdd.call(this,child);if(this.id==="main-touch-root")globalThis.mainTouchRoot=this;return r;};})()');
    const clickPlay=async()=>{
      const p=await session.browser.evaluate('(()=>{const r=document.querySelector("#play-toggle").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
      await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',buttons:0,clickCount:1});
      await session.browser.evaluate('new Promise(r=>setTimeout(r,100))');
    };
    await clickPlay();assert.equal(await session.browser.evaluate('gkilnRest.inspect().playing'),true);
    const point=await session.browser.evaluate('(async()=>{acceptanceFrames.splice(0).forEach(f=>f(0));const camera=await import("/src/play-camera.js");const c=document.querySelector("#viewport"),r=c.getBoundingClientRect(),v=camera.runtimeCameraView(mainTouchRoot,c.width,c.height);globalThis.touchStyle={touchAction:c.style.touchAction,userSelect:c.style.userSelect};return {x:r.left+(80*v.zoom+v.x)*r.width/c.width,y:r.top+('+Math.cos(pitch)*80+'*v.zoom+v.y)*r.height/c.height};})()');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});
    const points=[{...point,id:7},{x:point.x+1,y:point.y+1,id:8}];
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
    const begin=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.sampleInput(mainTouchRoot);})()');
    assert.equal(begin.activeCount,2);for(const e of begin.events)assert.deepEqual(e.targets,['main-touch-body']);
    await session.browser.evaluate('document.querySelector("#play-pause").click()');
    if(layoutLost)await session.browser.evaluate('document.querySelector("#viewport").style.width="0px"');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[points[0]]});
    const paused=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.sampleInput(mainTouchRoot);})()');
    assert.equal(paused.activeCount,1);assert.equal(paused.events.length,1);assert.equal(paused.events[0].cancelled,true);assert.deepEqual(paused.events[0].screen,begin.touches.find(t=>t.pointerId===paused.events[0].pointerId).screen);
    await session.browser.evaluate('document.querySelector("#viewport").style.width="";document.querySelector("#play-pause").click();acceptanceFrames.splice(0).forEach(f=>f(5000));');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x+2,y:point.y+2,id:9}]});
    const resumed=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.sampleInput(mainTouchRoot);})()');assert.equal(resumed.activeCount,2);
    await session.browser.evaluate('globalThis.retiredMainTouch=mainTouchRoot;document.querySelector("#play-toggle").click()');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const retired=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.readInput(retiredMainTouch);})()');assert.equal(retired.activeCount,0);assert.equal(retired.steps,0);assert.deepEqual(retired.events,[]);
    assert.equal(await session.browser.evaluate(capture),authored);assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'),history);
    await clickPlay();
    const fresh=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return {fresh:mainTouchRoot!==retiredMainTouch,input:i.sampleInput(mainTouchRoot)};})()');assert.equal(fresh.fresh,true);assert.equal(fresh.input.activeCount,0);assert.deepEqual(fresh.input.events,[]);
    await session.browser.evaluate('document.querySelector("#play-toggle").click();(async()=>{const {Node}=await import("/src/node.js");Node.prototype.addChild=touchAdd;})()');assert.equal(await session.browser.evaluate(capture),authored);
  });
});
/** Actual camera fallback and resize share the mounted Play and history door.
 * Missing and destroyed targets coexist with shake, zoom and authored offsets.
 * Resizing changes the view center, never the disposable world center by itself.
 */
for(const pitch of [0,.4,-.6])for(const mode of ['missing','destroyed'])
test('Chromium main editor camera fallback resize '+JSON.stringify({pitch,mode}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('('+async function(pitch,mode){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.id='camera-editor-root';
      const target=state.addNode('rect');target.id='camera-follow-body';target.transform.position={x:100,y:40,z:-100};
      state.attachBehavior(target,{kind:'drift',vx:7,vy:3,vz:-11});
      state.setCameraConfig({enabled:true,followTarget:mode==='missing'?'missing-camera-target':target.id,pitch,smoothingX:.2,smoothingY:.3,smoothingZ:.4,offsetX:5,offsetY:5,offsetZ:-2,
        bounds:{minX:120,maxX:160,minY:30,maxY:35,minZ:-140,maxZ:-110},shake:{strength:8,duration:.3,seed:17}});
      state.addRule(state.root,{id:'camera-start-shake',when:{kind:'worldStart'},then:{kind:'cameraShake'}});
      state.addRule(state.root,{id:'camera-start-zoom',when:{kind:'worldStart'},then:{kind:'cameraZoomTo',zoom:1.5,duration:.8,easing:'easeInOut'}});
      if(mode==='destroyed')state.addRule(target,{id:'remove-camera-target',when:{kind:'worldStart'},then:{kind:'destroy'}});
      saveWorkspace('Native camera editor',state.root);
      return stringifyProjectData(serializeScene(state.root,'Native camera editor'));
    }.toString()+')('+pitch+','+JSON.stringify(mode)+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];const platformFrame=requestAnimationFrame.bind(window);requestAnimationFrame=callback=>callback.name==="frame"?acceptanceFrames.push(callback):platformFrame(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/editor/');
    assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#camera-offsetY").value="-0";document.querySelector("#camera-offsetY").dispatchEvent(new Event("change"))');
    const authored=await session.browser.evaluate(capture),history=await session.browser.evaluate('gkilnCreation.inspect().workspace');
    assert.notEqual(authored,fixture);assert.equal(history.canUndo,true);
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");globalThis.cameraAddChild=Node.prototype.addChild;Node.prototype.addChild=function(child){const result=cameraAddChild.call(this,child);if(this.id==="camera-editor-root")globalThis.nativeCameraRoot=this;return result;};})()');
    const play=await session.browser.evaluate('(()=>{const r=document.querySelector("#play-toggle").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...play,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...play,button:'left',buttons:0,clickCount:1});
    await session.browser.evaluate('new Promise(resolve=>setTimeout(resolve,100))');
    assert.equal(await session.browser.evaluate('gkilnRest.inspect().playing'),true);
    const trace=await session.browser.evaluate('('+async function(authored){
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');const {Node}=await import('/src/node.js');
      const {stepPlay}=await import('/src/play-step.js');const {createKeyState}=await import('/src/key-state.js');
      const camera=await import('/src/play-camera.js');const {stringifyProjectData}=await import('/src/project-json.js');
      const actualRoot=globalThis.nativeCameraRoot;
      const project=JSON.parse(authored),reference=deserializeScene(project,name=>new Node(name));
      // Reference deserialization also uses addChild. Restore the real captured
      // preview after construction, then retire the temporary interception.
      Node.prototype.addChild=cameraAddChild;
      const actual=[],expected=[],centers=[];let keys=createKeyState();
      const canvas=document.querySelector('#viewport');let width=canvas.width,height=canvas.height;
      for(let frame=0;frame<=120;frame++){
        if(frame===10||frame===45){canvas.width+=64;canvas.height+=32;}
        width=canvas.width;height=canvas.height;
        const callbacks=acceptanceFrames.splice(0);if(callbacks.length!==1)throw new Error('Expected one main editor callback, got '+callbacks.length+' '+callbacks.map(callback=>callback.name).join(','));callbacks[0](frame*1000/60);
        keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:(root,dt)=>camera.updateCamera(root,dt,width,height)});
        actual.push(stringifyProjectData({project:serializeScene(actualRoot,project.name),camera:camera.runtimeCamera(actualRoot,width,height),view:camera.runtimeCameraView(actualRoot,width,height)}));
        expected.push(stringifyProjectData({project:serializeScene(reference,project.name),camera:camera.runtimeCamera(reference,width,height),view:camera.runtimeCameraView(reference,width,height)}));
        centers.push({...camera.runtimeCamera(actualRoot,width,height).position});
      }
      return {actual,expected,centers};
    }.toString()+')('+JSON.stringify(authored)+')');
    assert.deepEqual(trace.actual,trace.expected);
    for(const text of trace.actual)assert.equal(JSON.parse(text).project.world.children.some(n=>n.id==='camera-follow-body'),mode!=='destroyed');
    for(const p of trace.centers){assert.ok(p.x>=120&&p.x<=160);assert.ok(p.y>=30&&p.y<=35);assert.ok(p.z>=-140&&p.z<=-110);}
    await session.browser.evaluate('document.querySelector("#play-pause").click()');
    const paused=await session.browser.evaluate('gkilnRest.inspect()');
    await session.browser.evaluate('acceptanceFrames.splice(0).forEach(callback=>callback(99999))');
    assert.deepEqual(await session.browser.evaluate('gkilnRest.inspect()'),paused);
    await session.browser.evaluate('document.querySelector("#play-toggle").click()');
    assert.equal(await session.browser.evaluate(capture),authored);assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'),history);
    await session.browser.evaluate('document.querySelector("#workspace-undo").click()');assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#workspace-redo").click()');assert.equal(await session.browser.evaluate(capture),authored);
  });
});

/** Deep inherited singular planes refuse the entire native gesture atomically.
 * Two additional reflected, nonuniform ancestors retain independent support.
 * Capture loss closes ownership before later native release samples arrive.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['positive-zero','negative-zero','subnormal'])
test('Chromium mounted nested inverse capture retirement '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=true;
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+',mode='+JSON.stringify(mode)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),outerNode=state.addNode('rect',{x:0,y:0}),innerNode=state.addNode('rect',{x:0,y:0},outerNode),parent=state.addNode('rect',{x:400,y:300},innerNode),b=state.addNode('rect',{x:20,y:10},parent);
      outerNode.id='nested-outer';innerNode.id='nested-inner';
      outerNode.transform.scale={x:-2,y:3,z:.5};innerNode.transform.scale={x:.5,y:.25,z:-2};
      outerNode.transform.position.y=13;innerNode.transform.position.y=-0;
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:mode==='positive-zero'?0:mode==='negative-zero'?-0:Number.MIN_VALUE,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.evaluate('(()=>{const f=mountedPlane,c=f.frame.contentDocument.querySelector("#viewport"),p=f.events.find(e=>e.type==="pointerdown");c.dispatchEvent(new PointerEvent("lostpointercapture",{pointerId:p.id}));})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].children[0].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});




/** Real detached receiveWorld sessions own pause, layout and replacement input.
 * Dispatched DOM pointers exercise actual popup handlers, not physical hardware.
 * Each replacement is a fresh popup module realm with its own disposable world.
 */
for(const pitch of [0,.4,-.6])for(const layoutLost of [false,true])
test('detached multi-pointer pause and popup replacement '+JSON.stringify({pitch,layoutLost}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const result=await session.browser.evaluate('('+async function(pitch,layoutLost){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {serializeScene}=await import('/editor/js/project.js');const {stringifyProjectData}=await import('/src/project-json.js');
      const s=createEditorState();s.root.id='popup-touch-root';const n=s.addNode('rect');n.id='popup-touch-body';n.transform.position={x:480,y:-0,z:-300};
      s.setCameraConfig({enabled:true,followTarget:n.id,pitch,offsetY:-0,offsetZ:-0});
      const project=serializeScene(s.root,'Popup touch'),authored=stringifyProjectData(project),runs=[];
      for(let replacement=0;replacement<2;replacement++){
        let popup;const ready=new Promise(resolve=>{function receive(e){if(e.source===popup&&e.origin===location.origin&&e.data?.type==='gkiln-play-ready'){removeEventListener('message',receive);resolve();}}addEventListener('message',receive);});
        popup=window.open('/editor/play.html','touch-replacement-'+replacement);if(!popup)throw new Error('Popup unavailable');
        try{
          await ready;
          await popup.eval('('+async function(){
            const {Node}=await import('/src/node.js?b=2026-12-07');const input=await import('/src/input.js');
            const original=Node.prototype.addChild,request=requestAnimationFrame,cancel=cancelAnimationFrame;
            let world=null,serial=0;const queue=new Map();
            Node.prototype.addChild=function(child){const result=original.call(this,child);if(this.id==='popup-touch-root')world=this;return result;};
            requestAnimationFrame=callback=>{const id=++serial;queue.set(id,callback);return id;};cancelAnimationFrame=id=>queue.delete(id);
            globalThis.popupTouch={get world(){return world;},sample:()=>input.sampleInput(world),read:()=>input.readInput(world),frame(now){const callbacks=[...queue.values()];queue.clear();callbacks.forEach(f=>f(now));},restore(){Node.prototype.addChild=original;requestAnimationFrame=request;cancelAnimationFrame=cancel;}};
          }.toString()+')()');
          popup.postMessage({type:'gkiln-play-world',project},location.origin);
          for(let i=0;i<300&&(!popup.popupTouch.world||popup.document.querySelector('#viewport').hidden);i++)await new Promise(r=>setTimeout(r,10));
          if(!popup.popupTouch.world)throw new Error('No admitted popup world');
          const run=await popup.eval('('+async function(layoutLost){
            const p=popupTouch,c=document.querySelector('#viewport');p.frame(0);
            const fresh=p.sample(),style={touchAction:c.style.touchAction,userSelect:c.style.userSelect};
            const r=c.getBoundingClientRect(),point={clientX:r.left+r.width/2,clientY:r.top+r.height/2};
            const send=(type,id,at=point)=>c.dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:id,bubbles:true,cancelable:true,...at}));
            send('pointerdown',71);send('pointerdown',72);const begin=p.sample();
            const pause=[...document.querySelectorAll('button')].find(b=>b.textContent==='Pause');pause.click();
            if(layoutLost)c.style.width='0px';send('pointerup',71,{clientX:0,clientY:0});send('pointerdown',73);const paused=p.sample();
            c.style.width='';pause.click();p.frame(5000);send('pointerdown',73);const resumed=p.sample();
            document.querySelector('#stop').click();send('pointermove',72);send('pointerup',72);const retired=p.read();
            const {serializeScene}=await import('/editor/js/project.js');const {stringifyProjectData}=await import('/src/project-json.js');
            return {fresh,begin,paused,resumed,retired,style,afterStyle:{touchAction:c.style.touchAction,userSelect:c.style.userSelect},snapshot:stringifyProjectData(serializeScene(p.world,'Popup touch')),stopped:document.querySelector('#stop').disabled};
          }.toString()+')('+layoutLost+')');
          runs.push(run);
        }finally{popup.popupTouch?.restore();popup.close();}
      }
      return {runs,authored,unchanged:stringifyProjectData(project)===authored};
    }.toString()+')('+pitch+','+layoutLost+')');
    assert.equal(result.unchanged,true);
    for(const r of result.runs){
      assert.equal(r.fresh.activeCount,0);assert.deepEqual(r.fresh.events,[]);
      assert.equal(r.begin.activeCount,2);assert.equal(r.begin.events.length,2);for(const e of r.begin.events)assert.deepEqual(e.targets,['popup-touch-body']);
      assert.equal(r.paused.activeCount,1);assert.equal(r.paused.events.length,1);assert.equal(r.paused.events[0].cancelled,true);assert.deepEqual(r.paused.events[0].screen,r.begin.touches.find(t=>t.pointerId===71).screen);
      assert.equal(r.resumed.activeCount,2);assert.equal(r.retired.activeCount,0);assert.equal(r.retired.steps,0);assert.deepEqual(r.retired.events,[]);assert.equal(r.stopped,true);assert.equal(r.snapshot,result.authored);
      assert.deepEqual(r.afterStyle,{touchAction:'',userSelect:''});
    }
  });
});


/** Native gestures must not reuse a parent inverse after another authoring door
 * collapses or overflows that plane. All authored scalars remain finite.
 * The exact graph after the external edit is the independent refusal oracle.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['positive-zero','negative-zero','subnormal','overflow'])
test('Chromium mounted live parent inverse retirement '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=true;
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+',mode='+JSON.stringify(mode)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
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

/** Capture with the production exact serializer in the mounted page realm. */
const capture = String.raw`(async()=>{const {stringifyProjectData}=await import('/src/project-json.js');return stringifyProjectData(gkilnCreation.inspect().project);})()`;

/** Native signed support data must cross real storage, reload and process death. */
test('actual mounted editor restores exact native graphs after a browser process restart', { timeout: 120000 }, async () => {
  await withBrowser(async session => {
    const expected = await session.browser.evaluate(String.raw`(async()=>{
      const {Node}=await import('/src/node.js');
      const {saveWorkspace,serializeScene,WORKSPACE_KEY}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const root=new Node('Scene'), parent=new Node('Parent'), body=new Node('Body');
      root.id='restart-root';parent.id='restart-parent';body.id='restart-body';
      root.addChild(parent);parent.addChild(body);
      parent.transform.position={x:-0,y:13,z:-19};parent.transform.rotation.y=.4;
      parent.transform.scale={x:-2,y:0,z:.5};
      body.transform.position={x:-0,y:-0,z:-0};body.transform.scale={x:0,y:-0,z:-2};
      body.behaviors={physics:{kind:'physics',groundHeight:-0,groundAxis:'y'}};
      body.rules=[{id:'restart-state',when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:-0}}];
      saveWorkspace('Restart acceptance',root);
      return {text:stringifyProjectData(serializeScene(root,'Restart acceptance')),stored:localStorage.getItem(WORKSPACE_KEY)};
    })()`);
    // Navigation discards the entire page realm, then the editor reads storage.
    await session.browser.open(session.origin + '/editor/');
    assert.equal(await session.browser.evaluate(capture), expected.text);
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.canUndo'), false);
    await session.restart();
    assert.equal(await session.browser.evaluate(capture), expected.text);
    assert.equal(await session.browser.evaluate("localStorage.getItem('gkiln.workspace')"), expected.stored);
    assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'), {canUndo:false,canRedo:false,gesture:false});
    // A real mounted palette edit, Undo and Redo must still work after restart.
    await session.browser.evaluate("document.querySelector('[data-shape=rect]').click()");
    const changed = await session.browser.evaluate(capture);
    assert.notEqual(changed, expected.text);
    await session.browser.evaluate("document.querySelector('#workspace-undo').click()");
    assert.equal(await session.browser.evaluate(capture), expected.text);
    await session.browser.evaluate("document.querySelector('#workspace-redo').click()");
    assert.equal(await session.browser.evaluate(capture), changed);
    await session.restart();
    assert.equal(await session.browser.evaluate(capture), changed);
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.canUndo'), false);
  });
});

/** Real editor group inspector keeps independent support data through history. */
test('actual mounted group support edit retains collapsed signed graphs through history and restart', {timeout:120000}, async()=>{
  await withBrowser(async session=>{
    await session.browser.evaluate(String.raw`(async()=>{
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace}=await import('/editor/js/project.js');
      const state=createEditorState();state.root.id='group-root';
      for(let i=0;i<3;i++){
        const node=state.addNode('rect',{x:100+i*140,y:150+i*30});node.id='group-'+i;node.name='Grouped '+i;
        node.transform.position.y=i===1?0:-0;node.transform.scale[['x','y','z'][i]]=-0;
        state.attachBehavior(node,{kind:'physics',groundAxis:'y',groundHeight:i===1?0:-0});
        state.addRule(node,{id:'group-state-'+i,when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:i===1?0:-0}});
      }
      saveWorkspace('Mounted group support',state.root);
    })()`);
    await session.browser.open(session.origin+'/editor/');
    const before=await session.browser.evaluate(capture);
    await session.browser.evaluate(String.raw`(()=>{
      for(let i=0;i<3;i++){
        const button=document.querySelector('[data-node-id="group-'+i+'"] .tree-label');
        if(!button)throw new Error('Missing mounted tree selection '+i);
        button.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:i>0}));
      }
      const label=[...document.querySelectorAll('#inspector label')].find(n=>n.firstChild?.textContent.trim()==='Ground axis');
      const axis=label?.querySelector('select');if(!axis)throw new Error('Missing real grouped support selector');
      axis.value='x';axis.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    const after=await session.browser.evaluate(capture);
    assert.notEqual(after,before);
    // Check signs in the page realm, before CDP's own JSON can erase them.
    assert.equal(await session.browser.evaluate(String.raw`(()=>{
      const nodes=gkilnCreation.inspect().project.world.children;
      return nodes.length===3&&nodes.every((n,i)=>n.behaviors.find(b=>b.kind==='physics').groundAxis==='x'
        &&Object.is(n.behaviors.find(b=>b.kind==='physics').groundHeight,i===1?0:-0)
        &&Object.is(n.position.y,i===1?0:-0)&&Object.is(n.scale[['x','y','z'][i]],-0)
        &&n.rules[0].then.axis==='y'&&Object.is(n.rules[0].then.value,i===1?0:-0));
    })()`),true);
    await session.browser.evaluate("document.querySelector('#workspace-undo').click()");
    assert.equal(await session.browser.evaluate(capture),before);
    await session.browser.evaluate("document.querySelector('#workspace-redo').click()");
    assert.equal(await session.browser.evaluate(capture),after);
    await session.restart();
    assert.equal(await session.browser.evaluate(capture),after);
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.canUndo'),false);
  });
});

/** Native DOM and trusted pointer input cover tilted mixed-parent group doors.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true])
test('Chromium mounted mixed-parent Move '+JSON.stringify({pitch,collapsed}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.scale.x=collapsed?0:1;
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message)});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const poses=[row(a,rootWorld),row(b,parentWorld)],pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{dx:13,dy:7,placement:{suppressed:false,entries:[],excludedRoots:[copies.get(a.id),copies.get(b.id)]}});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool=move]').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(dx,dy){transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{dx,dy,placement:{suppressed:false,entries:[],excludedRoots:[copies.get(a.id),copies.get(b.id)]}});return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+poses[0].matrix.e+10,y:outer.top+box.top+poses[0].matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('mountedPlane.api.snapEvidence.active'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointerup');
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(up.point.x-down.point.x,up.point.y-down.point.y),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});

/** File and both link transports mount the actual standalone player unchanged. */
for(const door of ['file','raw','gzip']) test('Chromium signed tilted player admission through '+door,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('(async()=>{const door='+JSON.stringify(door)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {exportFile,validateProject}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {packProject}=await import('/editor/js/sharing.js');
      const state=createEditorState();state.root.id='player-native-root';
      const parent=state.addNode('rect',{x:100,y:100}),body=state.addNode('rect',{x:20,y:30},parent);
      parent.id='player-parent';body.id='player-body';parent.transform.rotation.y=.4;parent.transform.scale.x=-2;
      parent.transform.position.y=17;body.transform.position={x:-0,y:-0,z:-0};body.transform.scale.y=-0;
      state.attachBehavior(body,{kind:'physics',groundAxis:'y',groundHeight:-0});
      state.addRule(body,{id:'player-state',when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:-0}});
      state.setCameraConfig({enabled:true,pitch:door==='raw'?-.6:.4,offsetY:-0,offsetZ:-0});
      const text=exportFile('Tilted signed player',state.root),expected=stringifyProjectData(validateProject(JSON.parse(text)));
      return {text,expected,hash:await packProject(text,{Compression:door==='gzip'?CompressionStream:null})};
    })()`);
    // Hold only the platform frame queue so admission/start is observed at step 0.
    // The production loop, renderer, input and shared step modules are unchanged.
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];requestAnimationFrame=callback=>acceptanceFrames.push(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/player/'+(door==='file'?'':'#'+fixture.hash),'globalThis.gkilnPlayer');
    if(door==='file')await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(['+JSON.stringify(fixture.text)+'],"native.gkiln",{type:"application/json"}));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().name)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    const snapshot=String.raw`(async()=>{const {stringifyProjectData}=await import('/src/project-json.js');return stringifyProjectData(gkilnPlayer.inspect().project);})()`;
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    const start=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...start,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().steps'),0);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    await session.browser.evaluate('document.querySelector("#return-start").click()');
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    // A new invalid import must retire, not retain, the formerly valid game.
    await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(["{}"],"bad.gkiln"));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().project===null&&document.querySelector("#start").disabled)return true;await new Promise(r=>setTimeout(r,20));}return false;})()'),true);
  });
});

/** Real popup receiveWorld execution uses its own unmodified module graph.
 * Hold only the platform scheduler after ready, then drive genuine loop frames.
 * Every captured graph must equal shared-step parity, not merely admission.
 */
for (const pitch of [0,.4,-.6]) test('detached structured clone executes 120 exact tilted steps at '+pitch,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const result=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {stepPlay}=await import('/src/play-step.js');
      const {createKeyState}=await import('/src/key-state.js');
      const state=createEditorState();state.root.id='detached-root';
      const parent=state.addNode('rect',{x:100,y:100}),body=state.addNode('rect',{x:20,y:30},parent);
      parent.id='detached-parent';body.id='detached-body';
      parent.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale.x=-2;
      body.transform.position={x:-0,y:-0,z:-0};
      state.attachBehavior(body,{kind:'drift',vx:7,vy:3,vz:-11});
      state.setCameraConfig({enabled:true,pitch,offsetY:-0,offsetZ:-0});
      const project=serializeScene(state.root,'Detached execution'),authored=stringifyProjectData(project);
      const reference=deserializeScene(project,name=>new Node(name));let keys=createKeyState();
      let popup;
      const ready=new Promise(resolve=>{function receive(event){if(event.source===popup&&event.origin===location.origin&&event.data?.type==='gkiln-play-ready'){removeEventListener('message',receive);resolve();}}addEventListener('message',receive);});
      popup=window.open('/editor/play.html','detached-acceptance');
      if(!popup)throw new Error('Actual detached popup did not open');
      try{
        await ready;
        await popup.eval('('+async function(){
          const {Node}=await import('/src/node.js?b=2026-12-07');
          const original=Node.prototype.addChild,request=requestAnimationFrame,cancel=cancelAnimationFrame;
          let world=null,serial=0;const queue=new Map();
          Node.prototype.addChild=function(child){const result=original.call(this,child);if(this.id==='detached-root')world=this;return result;};
          globalThis.requestAnimationFrame=callback=>{const id=++serial;queue.set(id,callback);return id;};
          globalThis.cancelAnimationFrame=id=>queue.delete(id);
          globalThis.detachedProbe={get world(){return world;},frame(now){const batch=[...queue.values()];queue.clear();for(const callback of batch)callback(now);},restore(){Node.prototype.addChild=original;globalThis.requestAnimationFrame=request;globalThis.cancelAnimationFrame=cancel;}};
        }.toString()+')()');
        popup.postMessage({type:'gkiln-play-world',project},location.origin);
        for(let i=0;i<300&&!popup.detachedProbe.world;i++)await new Promise(r=>setTimeout(r,10));
        if(!popup.detachedProbe.world)throw new Error(popup.document.querySelector('#status').textContent);
        const snapshot=root=>stringifyProjectData(serializeScene(root,'Detached execution'));
        const admitted=snapshot(popup.detachedProbe.world)===authored;
        const trace=[],expected=[];
        for(let frame=0;frame<=120;frame++){
          popup.detachedProbe.frame(frame*1000/60);
          keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});
          trace.push(snapshot(popup.detachedProbe.world));expected.push(snapshot(reference));
        }
        const pause=[...popup.document.querySelectorAll('button')].find(button=>button.textContent==='Pause');
        pause.click();const beforePause=snapshot(popup.detachedProbe.world);popup.detachedProbe.frame(5000);
        const paused=snapshot(popup.detachedProbe.world)===beforePause&&popup.gkilnChoreography.inspect().paused;
        pause.click();popup.detachedProbe.frame(6000);
        const rebased=snapshot(popup.detachedProbe.world)===beforePause;
        popup.document.querySelector('#stop').click();popup.detachedProbe.frame(7000);
        return {admitted,trace,expected,paused,rebased,stopped:snapshot(popup.detachedProbe.world)===beforePause&&popup.document.querySelector('#stop').disabled,detached:stringifyProjectData(project)===authored};
      }finally{popup.detachedProbe?.restore();popup.close();}
    }.toString()+')('+pitch+')');
    assert.equal(result.admitted,true,'Structured clone retains exact signed graph');
    assert.equal(result.trace.length,121);assert.deepEqual(result.trace,result.expected);
    assert.notEqual(result.trace[120],result.trace[0],'The actual runtime advanced, not only its gate');
    assert.equal(result.paused,true);assert.equal(result.rebased,true);assert.equal(result.stopped,true);
    assert.equal(result.detached,true,'The opener authored graph remains untouched');
  });
});
/** Native DOM and trusted pointer input cover tilted mixed-parent group doors.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true])
test('Chromium mounted mixed-parent native '+JSON.stringify({tool,pitch,collapsed}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.scale.x=collapsed?0:1;
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});

/** Stepped file and link runtime parity retains real platform entry and shared passes. */
for(const door of ['file','raw','gzip']) test('Chromium signed tilted player executes 120 fixed steps through '+door,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('(async()=>{const door='+JSON.stringify(door)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {exportFile,validateProject}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {packProject}=await import('/editor/js/sharing.js');
      const state=createEditorState();state.root.id='player-native-root';
      const parent=state.addNode('rect',{x:100,y:100}),body=state.addNode('rect',{x:20,y:30},parent);
      parent.id='player-parent';body.id='player-body';parent.transform.rotation.y=.4;parent.transform.scale.x=-2;
      parent.transform.position.y=17;body.transform.position={x:-0,y:-0,z:-0};body.transform.scale.y=-0;
      state.attachBehavior(body,{kind:'physics',groundAxis:'y',groundHeight:-0});
      state.attachBehavior(body,{kind:'drift',vx:7,vy:3,vz:-11});
      state.addRule(body,{id:'player-state',when:{kind:'worldStart'},then:{kind:'setZPosition',axis:'y',value:-0}});
      state.setCameraConfig({enabled:true,pitch:door==='raw'?-.6:.4,offsetY:-0,offsetZ:-0});
      const text=exportFile('Tilted signed player',state.root),expected=stringifyProjectData(validateProject(JSON.parse(text)));
      return {text,expected,hash:await packProject(text,{Compression:door==='gzip'?CompressionStream:null})};
    })()`);
    // Hold only the platform frame queue so admission/start is observed at step 0.
    // The production loop, renderer, input and shared step modules are unchanged.
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];requestAnimationFrame=callback=>acceptanceFrames.push(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/player/'+(door==='file'?'':'#'+fixture.hash),'globalThis.gkilnPlayer');
    if(door==='file')await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(['+JSON.stringify(fixture.text)+'],"native.gkiln",{type:"application/json"}));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().name)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    const snapshot=String.raw`(async()=>{const {stringifyProjectData}=await import('/src/project-json.js');return stringifyProjectData(gkilnPlayer.inspect().project);})()`;
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    const start=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...start,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().steps'),0);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);

    const stepped=await session.browser.evaluate('('+async function(text){
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stepPlay}=await import('/src/play-step.js');
      const {createKeyState}=await import('/src/key-state.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const project=JSON.parse(text),reference=deserializeScene(project,name=>new Node(name));
      let keys=createKeyState();const actual=[],expected=[],steps=[];
      for(let frame=0;frame<=120;frame++){
        const callbacks=acceptanceFrames.splice(0);
        if(callbacks.length!==1)throw new Error('Expected one actual player loop callback, got '+callbacks.length);
        callbacks[0](frame*1000/60);
        keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:()=>{}});
        const state=gkilnPlayer.inspect();steps.push(state.steps);
        actual.push(stringifyProjectData(state.project));
        expected.push(stringifyProjectData(serializeScene(reference,project.name)));
      }
      return {actual,expected,steps};
    }.toString()+')('+JSON.stringify(fixture.text)+')');
    assert.deepEqual(stepped.actual,stepped.expected);
    assert.deepEqual(stepped.steps,Array.from({length:121},(_,i)=>i+1),'Initialization plus 120 genuine fixed updates');
    assert.notEqual(stepped.actual[120],stepped.actual[0]);
    await session.browser.evaluate('document.querySelector("#return-start").click()');
    assert.equal(await session.browser.evaluate('gkilnPlayer.inspect().playing'),false);
    assert.equal(await session.browser.evaluate(snapshot),fixture.expected);
    // A new invalid import must retire, not retain, the formerly valid game.
    await session.browser.evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(["{}"],"bad.gkiln"));const input=document.querySelector("#game-file");input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().project===null&&document.querySelector("#start").disabled)return true;await new Promise(r=>setTimeout(r,20));}return false;})()'),true);
  });
});

/** Native palette drag and keyboard creation use projected root inversion.
 * A collapsed root is an honest refusal, never a guessed local coordinate.
 */
for(const door of ['drag','keyboard']) for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true])
test('Chromium native palette '+JSON.stringify({door,pitch,collapsed}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,collapsed){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {parentDelta,screenToWorld}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette" style="position:fixed;left:180px;top:0"><button data-shape="rect">Rectangle</button></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      const state=createEditorState(),view={x:17,y:-13,zoom:1.25,pitch};state.root.id='creation-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      state.root.transform.position={x:23,y:19,z:-31};state.root.transform.rotation.y=.3;state.root.transform.scale={x:collapsed?0:-2,y:1,z:.5};
      const api=createEditorUI(doc,state,{view}),before=stringifyProjectData(serializeScene(state.root));
      const events=[];for(const type of ['pointerdown','pointerup','click','keydown','keyup'])doc.addEventListener(type,event=>{const box=doc.querySelector('#viewport').getBoundingClientRect();events.push({type,detail:event.detail,target:event.target.dataset?.shape??event.target.id,x:(event.clientX-box.left)*806/box.width,y:(event.clientY-box.top)*606/box.height});},true);
      const expected=point=>{const p=screenToWorld(view,point),world=composeWorldTransform([1,0,0,1,0,0],state.root.transform),[a,b,c,d,e,f]=projectWorldTransform(world,pitch),local=parentDelta({a,b,c,d},p.x-e,p.y-f);return local?{x:local.x,y:0,z:-local.y}:null;};
      globalThis.nativeCreation={state,api,events,before,expected,serializeScene,stringifyProjectData,frame};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      const outer=frame.getBoundingClientRect(),button=doc.querySelector('[data-shape=rect]').getBoundingClientRect(),box=doc.querySelector('#viewport').getBoundingClientRect();
      return {button:{x:outer.left+button.left+button.width/2,y:outer.top+button.top+button.height/2},drop:{x:outer.left+box.left+423,y:outer.top+box.top+323}};
    }.toString()+')('+pitch+','+collapsed+')');
    if(door==='keyboard'){
      await session.browser.evaluate("nativeCreation.frame.contentWindow.focus();nativeCreation.frame.contentDocument.querySelector('[data-shape=rect]').focus()");
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    }else{
      await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.button});
      await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.button,button:'left',buttons:1,clickCount:1});
      await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.drop,button:'left',buttons:1});
      await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.drop,button:'left',buttons:0,clickCount:1});
    }
    const result=await session.browser.evaluate('('+function(door){const f=nativeCreation,up=f.events.find(e=>e.type==='pointerup'),click=f.events.find(e=>e.type==='click');const point=door==='keyboard'?{x:403,y:303}:up;return {count:f.state.root.children.length,position:f.state.root.children[0]?.transform.position??null,expected:f.expected(point),before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),activated:door==='keyboard'?click?.detail===0:!!up,events:f.events};}.toString()+')('+JSON.stringify(door)+')');
    assert.equal(result.activated,true,JSON.stringify(result.events));
    assert.equal(result.count,collapsed?0:1,JSON.stringify(result.events));assert.deepEqual(result.position,result.expected);
    if(collapsed)assert.equal(result.after,result.before);
  });
});

/** Actual Alt-drag reparenting shares the complete native pose preparation.
 * A descendant drop rejects the whole edit, retaining the authored graph.
 */
for(const pitch of [0,.4,-.6]) for(const cycle of [false,true])
test('Chromium tilted native reparent '+JSON.stringify({pitch,cycle}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,cycle){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='reparent-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const body=state.addNode('rect',{x:120,y:100}),target=state.addNode('rect',{x:cycle?280:400,y:cycle?200:300},cycle?body:state.root);
      body.id='reparent-body';target.id='reparent-target';body.transform.position.y=-0;body.transform.rotation.y=.2;body.transform.scale.y=-0;
      target.transform.position.y=37;target.transform.rotation.y=.4;target.transform.scale={x:-2,y:1,z:2};
      state.selectNode(body);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message)});doc.querySelector('[data-tool=move]').click();
      const before=stringifyProjectData(serializeScene(state.root)),copy=deserializeScene(JSON.parse(before),name=>new Node(name));
      const probe=createEditorState();Object.assign(probe.root,copy);const cbody=copy.children[0],ctarget=cycle?cbody.children[0]:copy.children[1];probe.selectNode(cbody);
      const admission=probe.reparentSelection(cbody,ctarget),expected=stringifyProjectData(serializeScene(probe.root));
      const base=composeWorldTransform([1,0,0,1,0,0],state.root.transform),bw=composeWorldTransform(base,body.transform),tw=composeWorldTransform(cycle?bw:base,target.transform);
      const b=projectWorldTransform(bw,pitch),t=projectWorldTransform(tw,pitch),outer=frame.getBoundingClientRect(),box=doc.querySelector('#viewport').getBoundingClientRect();
      const events=[];doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY,alt:e.altKey}),true);
      globalThis.nativeReparent={state,api,errors,before,expected,admission,events,stringifyProjectData,serializeScene};
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {start:{x:outer.left+box.left+b[4],y:outer.top+box.top+b[5]},end:{x:outer.left+box.left+t[4],y:outer.top+box.top+t[5]},admission};
    }.toString()+')('+pitch+','+cycle+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start,modifiers:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,modifiers:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1,modifiers:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.end,button:'left',buttons:0,modifiers:1,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeReparent;return {before:f.before,expected:f.expected,actual:f.stringifyProjectData(f.serializeScene(f.state.root)),errors:f.errors,events:f.events};})()');
    assert.equal(result.events.length,1);assert.equal(result.events[0].alt,true);
    assert.equal(prepared.admission.changed,!cycle);assert.equal(result.actual,result.expected);
    if(cycle){assert.equal(result.actual,result.before);assert.deepEqual(result.errors,[prepared.admission.reason]);}
    else {assert.notEqual(result.actual,result.before);assert.deepEqual(result.errors,[]);}
  });
});

/** Native tile strokes keep their owning inherited plane across selection edits.
 * Trusted pointer delivery covers pitched shear/reflection and collapsed refusal.
 * Exact whole-map expectations use authored integer cells, not a second inverse.
 */
for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true]) for(const tool of ['brush','rectangle'])
test('Chromium native tile ownership '+JSON.stringify({pitch,collapsed,tool}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,collapsed,tool){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountTiles}=await import('/editor/js/tiles-panel.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><body style="margin:0"><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><button id="tab-tiles">Tiles</button><div id="dock-tiles"></div>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch};
      state.root.transform.position={x:400,y:19,z:-110};state.root.transform.rotation.y=.2;state.root.transform.scale={x:1.3,y:1,z:.8};
      const node=state.addNode('tilemap'),other=state.addNode('tilemap',{x:90,y:50});
      node.transform.position.y=-0;node.transform.rotation.y=-.4;node.transform.scale={x:collapsed?0:-.8,y:1,z:1.1};
      for(const n of [node,other])state.setTilemap(n,{...n.tilemap,columns:6,rows:4,layers:[{name:'Ground',solid:false,solidTiles:[],cells:Array(24).fill(-1)}]});
      state.selectNode(node);const hooks={begin:0,end:0},errors=[],events=[],controller=new AbortController();
      doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY}),true);
      const api=mountTiles(doc,state,{active:()=>true,refresh:()=>{},report:message=>errors.push(message),signal:controller.signal,view,beginGesture:()=>hooks.begin++,endGesture:()=>hooks.end++});
      [...doc.querySelectorAll('button')].find(b=>b.textContent===tool).click();
      const parent=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(parent,node.transform),pitch);
      const outer=frame.getBoundingClientRect(),box=doc.querySelector('canvas').getBoundingClientRect();
      const screen=(x,y)=>({x:outer.left+box.left+m[0]*x+m[2]*y+m[4],y:outer.top+box.top+m[1]*x+m[3]*y+m[5]});
      const before=stringifyProjectData(serializeScene(state.root));
      globalThis.nativeTiles={state,node,other,api,controller,hooks,errors,events,before,stringifyProjectData,serializeScene};
      return {start:screen(16,16),end:screen(144,80)};
    }.toString()+')('+pitch+','+collapsed+','+JSON.stringify(tool)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,clickCount:1});
    await session.browser.evaluate('nativeTiles.state.selectNode(nativeTiles.other)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.end,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeTiles;return {cells:f.node.tilemap.layers[0].cells,other:f.other.tilemap.layers[0].cells,hooks:f.hooks,errors:f.errors,events:f.events,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root))};})()');
    assert.equal(result.events.length,1);assert.deepEqual(result.other,Array(24).fill(-1));
    const expected=Array(24).fill(-1);
    if(!collapsed){if(tool==='rectangle'){for(let y=0;y<=2;y++)for(let x=0;x<=4;x++)expected[y*6+x]=0;}else for(const [x,y] of [[0,0],[1,1],[2,1],[3,2],[4,2]])expected[y*6+x]=0;}
    assert.deepEqual(result.cells,expected);assert.deepEqual(result.hooks,collapsed?{begin:0,end:0}:{begin:1,end:1});
    if(collapsed){assert.equal(result.after,result.before);assert.equal(result.errors.length,1);}else assert.deepEqual(result.errors,[]);
    await session.browser.evaluate('nativeTiles.controller.abort()');
  });
});

/** Native touch delivery uses the real camera inverse and captured target set.
 * CSS/backing-store scaling, inherited shear and layout-loss retirement share
 * the production reducer. No phone hardware or canvas-pixel proof is implied.
 */
for(const pitch of [0,.4,-.6]) for(const layoutLost of [false,true])
test('Chromium native touch camera and retirement '+JSON.stringify({pitch,layoutLost}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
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
      const before=stringifyProjectData(serializeScene(state.root)),stop=input.startInput(state.root),unbind=input.bindTouchInput(canvas,state.root,()=>true);
      const view=camera.runtimeCameraView(state.root,806,606),base=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(base,node.transform),pitch);
      const screen={x:m[4]*view.zoom+view.x,y:m[5]*view.zoom+view.y},box=canvas.getBoundingClientRect();
      globalThis.nativeTouch={state,node,canvas,input,camera,stop,unbind,before,stringifyProjectData,serializeScene};
      return {x:box.left+screen.x/2,y:box.top+screen.y/2,id:node.id};
    }.toString()+')('+pitch+')');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:prepared.x,y:prepared.y,id:7}]});
    const begin=await session.browser.evaluate('(()=>{const f=nativeTouch,s=f.input.sampleInput(f.state.root),e=s.events[0],v=f.camera.runtimeCameraView(f.state.root,806,606);return {s,expected:f.input.touchWorldPosition(f.state.root,e.screen,806,606,v)};})()');
    assert.equal(begin.s.activeCount,1);assert.equal(begin.s.events.length,1);assert.deepEqual(begin.s.events[0].targets,[prepared.id]);
    assert.deepEqual(begin.s.events[0].world,begin.expected);assert.equal(begin.s.events[0].world.y,0);
    if(layoutLost)await session.browser.evaluate("nativeTouch.canvas.style.width='0px';nativeTouch.canvas.style.height='0px'");
    else await session.browser.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:prepared.x+120,y:prepared.y+60,id:7}]});
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(()=>{const f=nativeTouch,s=f.input.sampleInput(f.state.root);f.unbind();const style={touchAction:f.canvas.style.touchAction,userSelect:f.canvas.style.userSelect};f.stop();return {s,style,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),stopped:f.input.readInput(f.state.root)};})()');
    assert.equal(end.s.activeCount,0);const event=end.s.events.at(-1);assert.equal(event.type,'end');assert.deepEqual(event.targets,[prepared.id]);
    assert.equal(event.cancelled,layoutLost);if(layoutLost)assert.deepEqual(event.screen,begin.s.events[0].screen);
    assert.deepEqual(end.style,{touchAction:'pan-x',userSelect:'text'});assert.equal(end.after,end.before);assert.equal(end.stopped.steps,0);
  });
});

/** Native keyboard and wheel controls share the disposable XYZ camera session.
 * Mounted authored fields use the same validated state methods as code. Stop
 * removes zoom listeners without changing the authored project or pitch.
 */
for(const pitch of [0,.4,-.6])
test('Chromium camera controls XYZ shortcut and zoom '+pitch,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountPlaySettings,bindPlayZoom}=await import('/editor/js/play-camera-controls.js');
      const camera=await import('/src/play-camera.js');const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.setCameraConfig({enabled:true,pitch,smoothingX:.2,smoothingY:.2,smoothingZ:.2});
      const host=document.createElement('div');host.style.cssText='position:fixed;inset:0;overflow:auto;background:white;z-index:99999';document.body.append(host);
      mountPlaySettings(host,state);host.querySelector('details').open=true;
      const canvas=document.createElement('canvas');canvas.width=806;canvas.height=606;canvas.tabIndex=0;canvas.style.cssText='position:fixed;right:0;top:0;width:100px;height:100px;z-index:100000';document.body.append(canvas);
      camera.runtimeCamera(state.root,806,606);
      const f={state,host,canvas,camera,serializeScene,stringifyProjectData,paused:false};
      f.unbind=bindPlayZoom(canvas,state.root,()=>f.paused);globalThis.nativeCamera=f;
    }.toString()+')('+pitch+')');
    async function edit(selector,text){
      await session.browser.evaluate('(()=>{const e=nativeCamera.host.querySelector('+JSON.stringify(selector)+');e.scrollIntoView();e.focus();})()');
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',modifiers:2,windowsVirtualKeyCode:65});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',modifiers:2,windowsVirtualKeyCode:65});
      await session.browser.send('Input.insertText',{text});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
      await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
    }
    await edit('#camera-smoothingZ','0.5');
    const split=await session.browser.evaluate("({config:nativeCamera.camera.readCameraConfig(nativeCamera.state.root),quick:nativeCamera.host.querySelector('#play-cameraSmoothing').value})");
    assert.equal(split.config.smoothingZ,.5);assert.equal(split.config.smoothingX,.2);assert.equal(split.config.smoothingY,.2);assert.equal(split.quick,'');
    await edit('#play-cameraSmoothing','0.7');
    const equal=await session.browser.evaluate("nativeCamera.camera.readCameraConfig(nativeCamera.state.root)");
    for(const key of ['smoothingX','smoothingY','smoothingZ'])assert.equal(equal[key],.7);
    const before=await session.browser.evaluate('nativeCamera.stringifyProjectData(nativeCamera.serializeScene(nativeCamera.state.root))');
    await session.browser.evaluate('nativeCamera.canvas.focus()');
    // CDP uses bit 8 for Shift. Bit 1 is Alt, which production correctly ignores.
    async function plus(){await session.browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'+',code:'Equal',modifiers:8});await session.browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'+',code:'Equal',modifiers:8});}
    await plus();assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1.25);
    const point=await session.browser.evaluate('(()=>{const b=nativeCamera.canvas.getBoundingClientRect();return {x:b.left+20,y:b.top+20};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:100});
    await session.browser.evaluate('(async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);})()');
    assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1);
    await session.browser.evaluate('nativeCamera.paused=true');await plus();
    assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1);
    await session.browser.evaluate("nativeCamera.paused=false;nativeCamera.host.querySelector('#play-cameraSmoothing').focus()");await plus();
    assert.equal(await session.browser.evaluate('nativeCamera.camera.playCameraSession(nativeCamera.state.root).zoom'),1);
    await session.browser.evaluate('nativeCamera.unbind();nativeCamera.canvas.focus()');await plus();
    const after=await session.browser.evaluate('(()=>{const f=nativeCamera;return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),zoom:f.camera.playCameraSession(f.state.root).zoom,pitch:f.camera.playCameraSession(f.state.root).pitch};})()');
    assert.equal(after.zoom,1);assert.equal(after.pitch,pitch);assert.equal(after.text,before);
  });
});

/** Native inherited shear and finite-authored overflow exercise group admission.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['shear','overflow'])
test('Chromium mounted inherited shear or overflow '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=mode==='overflow';
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:collapsed?1e308:1.7,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:collapsed?1e308:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});


/** Native tile strokes keep their owning inherited plane across selection edits.
 * Trusted pointer delivery covers pitched shear/reflection and collapsed refusal.
 * Exact whole-map expectations use authored integer cells, not a second inverse.
 */
for(const pitch of [0,.4,-.6]) for(const collapsed of [false,true]) for(const tool of ['erase','flood','eyedropper'])
test('Chromium native tile effect tools '+JSON.stringify({pitch,collapsed,tool}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch,collapsed,tool){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountTiles}=await import('/editor/js/tiles-panel.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><body style="margin:0"><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><button id="tab-tiles">Tiles</button><div id="dock-tiles"></div>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch};
      state.root.transform.position={x:400,y:19,z:-110};state.root.transform.rotation.y=.2;state.root.transform.scale={x:1.3,y:1,z:.8};
      const node=state.addNode('tilemap'),other=state.addNode('tilemap',{x:90,y:50});
      node.transform.position.y=-0;node.transform.rotation.y=-.4;node.transform.scale={x:collapsed?0:-.8,y:1,z:1.1};
      for(const n of [node,other])state.setTilemap(n,{...n.tilemap,grid:{columns:2,rows:1},columns:6,rows:4,layers:[{name:'Ground',solid:false,solidTiles:[],cells:Array(24).fill(tool==='erase'?0:tool==='eyedropper'?1:-1)}]});
      state.selectNode(node);const hooks={begin:0,end:0},errors=[],events=[],controller=new AbortController();
      doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY}),true);
      const api=mountTiles(doc,state,{active:()=>true,refresh:()=>{},report:message=>errors.push(message),signal:controller.signal,view,beginGesture:()=>hooks.begin++,endGesture:()=>hooks.end++});
      [...doc.querySelectorAll('button')].find(b=>b.textContent===tool).click();
      const parent=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(parent,node.transform),pitch);
      const outer=frame.getBoundingClientRect(),box=doc.querySelector('canvas').getBoundingClientRect();
      const screen=(x,y)=>({x:outer.left+box.left+m[0]*x+m[2]*y+m[4],y:outer.top+box.top+m[1]*x+m[3]*y+m[5]});
      const before=stringifyProjectData(serializeScene(state.root));
      globalThis.nativeTiles={state,node,other,api,controller,hooks,errors,events,before,stringifyProjectData,serializeScene,chosen:()=>Number(doc.querySelector('[aria-label="Chosen tile index"]').value)};
      return {start:screen(16,16),end:screen(144,80)};
    }.toString()+')('+pitch+','+collapsed+','+JSON.stringify(tool)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,clickCount:1});
    await session.browser.evaluate('nativeTiles.state.selectNode(nativeTiles.other)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.end,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeTiles;return {cells:f.node.tilemap.layers[0].cells,other:f.other.tilemap.layers[0].cells,hooks:f.hooks,errors:f.errors,events:f.events,chosen:f.chosen(),before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root))};})()');
    assert.equal(result.events.length,1);assert.deepEqual(result.other,Array(24).fill(tool==='erase'?0:tool==='eyedropper'?1:-1));
    const expected=Array(24).fill(tool==='erase'?0:tool==='eyedropper'?1:-1);
    if(!collapsed){if(tool==='flood')expected.fill(0);if(tool==='erase')for(const [x,y] of [[0,0],[1,1],[2,1],[3,2],[4,2]])expected[y*6+x]=-1;}
    assert.equal(result.chosen,!collapsed&&tool==='eyedropper'?1:0);
    assert.deepEqual(result.cells,expected);assert.deepEqual(result.hooks,collapsed||tool==='eyedropper'?{begin:0,end:0}:{begin:1,end:1});
    if(collapsed||tool==='eyedropper')assert.equal(result.after,result.before);
    if(collapsed)assert.equal(result.errors.length,1);else assert.deepEqual(result.errors,[]);
    await session.browser.evaluate('nativeTiles.controller.abort()');
  });
});


/** Tile metadata and capture retirement use the real mounted panel handlers.
 * The last admitted rectangle is committed before changing a layer or grid.
 * Cancellation has no new inverse and may not invent a cell from event zeroes.
 */
for(const pitch of [0,.4,-.6]) for(const mode of ['resize','rename','remove','lost','invalid','cancel','abort'])
test('Chromium native tile metadata retirement '+JSON.stringify({pitch,mode}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {mountTiles}=await import('/editor/js/tiles-panel.js');
      const {composeWorldTransform,projectWorldTransform}=await import('/src/transform.js');
      const {serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><body style="margin:0"><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><button id="tab-tiles">Tiles</button><div id="dock-tiles"></div>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument,state=createEditorState(),view={x:0,y:0,zoom:1,pitch};
      state.root.transform.position={x:400,y:19,z:-110};state.root.transform.rotation.y=.2;state.root.transform.scale={x:1.3,y:1,z:.8};
      const collapsed=false,tool='rectangle';
      const node=state.addNode('tilemap'),other=state.addNode('tilemap',{x:90,y:50});
      node.transform.position.y=-0;node.transform.rotation.y=-.4;node.transform.scale={x:collapsed?0:-.8,y:1,z:1.1};
      for(const n of [node,other])state.setTilemap(n,{...n.tilemap,columns:6,rows:4,layers:[{name:'Ground',solid:false,solidTiles:[],cells:Array(24).fill(-1)},{name:'Other',solid:false,solidTiles:[],cells:Array(24).fill(-1)}]});
      state.selectNode(node);const hooks={begin:0,end:0},errors=[],events=[],controller=new AbortController();
      doc.addEventListener('pointerup',e=>events.push({x:e.clientX,y:e.clientY}),true);
      const api=mountTiles(doc,state,{active:()=>true,refresh:()=>{},report:message=>errors.push(message),signal:controller.signal,view,beginGesture:()=>hooks.begin++,endGesture:()=>hooks.end++});
      [...doc.querySelectorAll('button')].find(b=>b.textContent===tool).click();
      const parent=composeWorldTransform([1,0,0,1,0,0],state.root.transform),m=projectWorldTransform(composeWorldTransform(parent,node.transform),pitch);
      const outer=frame.getBoundingClientRect(),box=doc.querySelector('canvas').getBoundingClientRect();
      const screen=(x,y)=>({x:outer.left+box.left+m[0]*x+m[2]*y+m[4],y:outer.top+box.top+m[1]*x+m[3]*y+m[5]});
      const before=stringifyProjectData(serializeScene(state.root));
      globalThis.nativeTiles={doc,view,canvas:doc.querySelector('canvas'),state,node,other,api,controller,hooks,errors,events,before,stringifyProjectData,serializeScene};
      return {start:screen(16,16),end:screen(144,80)};
    }.toString()+')('+pitch+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.start});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...prepared.start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...prepared.end,button:'left',buttons:1});
    await session.browser.evaluate('('+function(mode){
      const f=nativeTiles;
      const field=(label,value)=>{const e=f.doc.querySelector('[aria-label="'+label+'"]');e.value=value;e.dispatchEvent(new Event('change'));};
      if(mode==='resize')field('Map columns','8');
      if(mode==='rename')field('Layer name','Renamed');
      if(mode==='remove')[...f.doc.querySelectorAll('button')].find(b=>b.textContent==='Remove tile layer').click();
      if(mode==='invalid')f.view.zoom=0;
      if(mode==='abort')f.controller.abort();
      if(['lost','cancel','invalid'].includes(mode))f.canvas.dispatchEvent(new PointerEvent(mode==='lost'?'lostpointercapture':'pointercancel',{pointerId:1,clientX:0,clientY:0,bubbles:true}));
    }.toString()+')('+JSON.stringify(mode)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...prepared.start,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate('(()=>{const f=nativeTiles;return {map:f.node.tilemap,hooks:f.hooks,errors:f.errors};})()');
    assert.deepEqual(result.hooks,{begin:1,end:1});assert.deepEqual(result.errors,[]);
    const columns=mode==='resize'?8:6,expected=Array(columns*4).fill(-1);
    if(mode!=='remove')for(let y=0;y<=2;y++)for(let x=0;x<=4;x++)expected[y*columns+x]=0;
    assert.equal(result.map.columns,columns);
    assert.equal(result.map.layers[0].name,mode==='rename'?'Renamed':mode==='remove'?'Other':'Ground');
    assert.deepEqual(result.map.layers[0].cells,expected);
    await session.browser.evaluate('nativeTiles.controller.abort()');
  });
});

/** Paused mounted touch bindings reject new samples but retire owned pointers.
 * Multiple retained target sets survive layout loss, end and capture loss.
 * These are Chromium surface events, not physical-device certification.
 */
for(const pitch of [0,.4,-.6]) for(const layoutLost of [false,true]) for(const ending of ['end','cancel','lost'])
test('Chromium paused multi-touch retirement '+JSON.stringify({pitch,layoutLost,ending}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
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
    await session.browser.send('Input.dispatchTouchEvent',{type:ending==='cancel'?'touchCancel':'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(()=>{const f=nativeTouch;f.setActive(true);const s=f.input.sampleInput(f.state.root);f.unbind();const style={touchAction:f.canvas.style.touchAction,userSelect:f.canvas.style.userSelect};f.stop();return {s,style,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),stopped:f.input.readInput(f.state.root)};})()');
    assert.equal(end.s.activeCount,0);assert.equal(end.s.events.length,2);
    for(const event of end.s.events){const old=begin.touches.find(e=>e.pointerId===event.pointerId);assert.equal(event.type,'end');assert.equal(event.cancelled,true);assert.deepEqual(event.screen,old.screen);assert.deepEqual(event.targets,old.targets);}
    assert.deepEqual(end.style,{touchAction:'pan-x',userSelect:'text'});assert.equal(end.after,end.before);assert.equal(end.stopped.steps,0);
  });
});

/** Actual main-editor Play keeps native camera state disposable through history.
 * A held platform frame queue drives the real loop, renderer and shared passes.
 * Follow, bounds and seeded shake are compared on independent complete graphs.
 */
for(const pitch of [0,.4,-.6])
test('Chromium main editor native camera Play history '+pitch,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.id='camera-editor-root';
      const target=state.addNode('rect');target.id='camera-follow-body';target.transform.position={x:100,y:40,z:-100};
      state.attachBehavior(target,{kind:'drift',vx:7,vy:3,vz:-11});
      state.setCameraConfig({enabled:true,followTarget:target.id,pitch,smoothingX:.2,smoothingY:.3,smoothingZ:.4,offsetX:5,offsetY:5,offsetZ:-2,
        bounds:{minX:120,maxX:160,minY:30,maxY:35,minZ:-140,maxZ:-110},shake:{strength:8,duration:.3,seed:17}});
      state.addRule(target,{id:'camera-start-shake',when:{kind:'worldStart'},then:{kind:'cameraShake'}});
      saveWorkspace('Native camera editor',state.root);
      return stringifyProjectData(serializeScene(state.root,'Native camera editor'));
    }.toString()+')('+pitch+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];const platformFrame=requestAnimationFrame.bind(window);requestAnimationFrame=callback=>callback.name==="frame"?acceptanceFrames.push(callback):platformFrame(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/editor/');
    assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#camera-offsetY").value="-0";document.querySelector("#camera-offsetY").dispatchEvent(new Event("change"))');
    const authored=await session.browser.evaluate(capture),history=await session.browser.evaluate('gkilnCreation.inspect().workspace');
    assert.notEqual(authored,fixture);assert.equal(history.canUndo,true);
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");globalThis.cameraAddChild=Node.prototype.addChild;Node.prototype.addChild=function(child){const result=cameraAddChild.call(this,child);if(this.id==="camera-editor-root")globalThis.nativeCameraRoot=this;return result;};})()');
    const play=await session.browser.evaluate('(()=>{const r=document.querySelector("#play-toggle").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...play,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...play,button:'left',buttons:0,clickCount:1});
    await session.browser.evaluate('new Promise(resolve=>setTimeout(resolve,100))');
    assert.equal(await session.browser.evaluate('gkilnRest.inspect().playing'),true);
    const trace=await session.browser.evaluate('('+async function(authored){
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');const {Node}=await import('/src/node.js');
      const {stepPlay}=await import('/src/play-step.js');const {createKeyState}=await import('/src/key-state.js');
      const camera=await import('/src/play-camera.js');const {stringifyProjectData}=await import('/src/project-json.js');
      const actualRoot=globalThis.nativeCameraRoot;
      const project=JSON.parse(authored),reference=deserializeScene(project,name=>new Node(name));
      // Reference deserialization also uses addChild. Restore the real captured
      // preview after construction, then retire the temporary interception.
      Node.prototype.addChild=cameraAddChild;
      const actual=[],expected=[],centers=[];let keys=createKeyState();
      const canvas=document.querySelector('#viewport'),width=canvas.width,height=canvas.height;
      for(let frame=0;frame<=120;frame++){
        const callbacks=acceptanceFrames.splice(0);if(callbacks.length!==1)throw new Error('Expected one main editor callback, got '+callbacks.length+' '+callbacks.map(callback=>callback.name).join(','));callbacks[0](frame*1000/60);
        keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:(root,dt)=>camera.updateCamera(root,dt,width,height)});
        actual.push(stringifyProjectData({project:serializeScene(actualRoot,project.name),camera:camera.runtimeCamera(actualRoot,width,height),view:camera.runtimeCameraView(actualRoot,width,height)}));
        expected.push(stringifyProjectData({project:serializeScene(reference,project.name),camera:camera.runtimeCamera(reference,width,height),view:camera.runtimeCameraView(reference,width,height)}));
        centers.push({...camera.runtimeCamera(actualRoot,width,height).position});
      }
      return {actual,expected,centers};
    }.toString()+')('+JSON.stringify(authored)+')');
    assert.deepEqual(trace.actual,trace.expected);
    for(const p of trace.centers){assert.ok(p.x>=120&&p.x<=160);assert.ok(p.y>=30&&p.y<=35);assert.ok(p.z>=-140&&p.z<=-110);}
    await session.browser.evaluate('document.querySelector("#play-pause").click()');
    const paused=await session.browser.evaluate('gkilnRest.inspect()');
    await session.browser.evaluate('acceptanceFrames.splice(0).forEach(callback=>callback(99999))');
    assert.deepEqual(await session.browser.evaluate('gkilnRest.inspect()'),paused);
    await session.browser.evaluate('document.querySelector("#play-toggle").click()');
    assert.equal(await session.browser.evaluate(capture),authored);assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'),history);
    await session.browser.evaluate('document.querySelector("#workspace-undo").click()');assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#workspace-redo").click()');assert.equal(await session.browser.evaluate(capture),authored);
  });
});

/** Actual standalone Start and Return/import retire every held input session.
 * Native multi-touch uses the player's real surface and unchanged input module.
 * A second Start owns a fresh world; old release events cannot leak into it.
 */
for(const pitch of [0,.4,-.6]) for(const retirement of ['return','invalid'])
test('Chromium standalone native touch lifecycle '+JSON.stringify({pitch,retirement}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const text=await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');const {exportFile}=await import('/editor/js/project.js');
      const state=createEditorState();state.root.id='player-touch-root';const node=state.addNode('rect');node.id='player-touch-body';node.transform.position={x:480,y:20,z:-300};
      state.setCameraConfig({enabled:true,pitch,offsetY:-0,offsetZ:-0});return exportFile('Native player touch',state.root);
    }.toString()+')('+pitch+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];requestAnimationFrame=callback=>acceptanceFrames.push(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/player/','globalThis.gkilnPlayer');
    await session.browser.evaluate('('+async function(text){
      const {Node}=await import('/src/node.js');globalThis.playerAddChild=Node.prototype.addChild;
      Node.prototype.addChild=function(child){const result=playerAddChild.call(this,child);if(this.id==='player-touch-root')globalThis.playerTouchRoot=this;return result;};
      const transfer=new DataTransfer();transfer.items.add(new File([text],'touch.gkiln'));const field=document.querySelector('#game-file');field.files=transfer.files;field.dispatchEvent(new Event('change',{bubbles:true}));
      for(let i=0;i<300&&!gkilnPlayer.inspect().name;i++)await new Promise(resolve=>setTimeout(resolve,20));
      globalThis.playerTouchStyle={touchAction:document.querySelector('canvas').style.touchAction,userSelect:document.querySelector('canvas').style.userSelect};
    }.toString()+')('+JSON.stringify(text)+')');
    const start=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...start,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);

    const point=await session.browser.evaluate('(async()=>{const camera=await import("/src/play-camera.js");const c=document.querySelector("canvas"),v=camera.runtimeCameraView(playerTouchRoot,c.width,c.height),box=c.getBoundingClientRect();const y=Math.sin('+pitch+')*20-Math.cos('+pitch+')*(-300);return {x:box.left+(480*v.zoom+v.x)*box.width/c.width,y:box.top+(y*v.zoom+v.y)*box.height/c.height};})()');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:7},{x:point.x+1,y:point.y+1,id:8}]});
    const begin=await session.browser.evaluate('(async()=>{const input=await import("/src/input.js");globalThis.retiredPlayerRoot=playerTouchRoot;return input.sampleInput(playerTouchRoot);})()');
    assert.equal(begin.activeCount,2);for(const event of begin.events)assert.deepEqual(event.targets,['player-touch-body']);
    await session.browser.evaluate('('+function(retirement){if(retirement==='return')document.querySelector('#return-start').click();else{const transfer=new DataTransfer();transfer.items.add(new File(['{}'],'bad.gkiln'));const field=document.querySelector('#game-file');field.files=transfer.files;field.dispatchEvent(new Event('change',{bubbles:true}));}}.toString()+')('+JSON.stringify(retirement)+')');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(async()=>{const input=await import("/src/input.js"),c=document.querySelector("canvas");return {input:input.readInput(retiredPlayerRoot),playing:gkilnPlayer.inspect().playing,style:{touchAction:c.style.touchAction,userSelect:c.style.userSelect},before:playerTouchStyle};})()');
    assert.equal(end.playing,false);assert.equal(end.input.activeCount,0);assert.equal(end.input.steps,0);assert.deepEqual(end.input.events,[]);assert.deepEqual(end.style,end.before);
    if(retirement==='return'){
    const restart=await session.browser.evaluate('(()=>{const r=document.querySelector("#start").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...restart,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...restart,button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('(async()=>{for(let i=0;i<300;i++){if(gkilnPlayer.inspect().playing)return true;await new Promise(r=>setTimeout(r,20));}return document.querySelector("#status").textContent;})()'),true);

      const restarted=await session.browser.evaluate('(async()=>{const input=await import("/src/input.js");return {fresh:playerTouchRoot!==retiredPlayerRoot,input:input.sampleInput(playerTouchRoot)};})()');
      assert.equal(restarted.fresh,true);assert.equal(restarted.input.activeCount,0);assert.deepEqual(restarted.input.events,[]);
      await session.browser.evaluate('document.querySelector("#return-start").click()');
    }else assert.equal(await session.browser.evaluate('document.querySelector("#start").disabled'),true);
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");Node.prototype.addChild=playerAddChild;})()');
  });
});
/** Native singular and unrepresentable parent inverses exercise atomic admission.
 * This fixture mounts the production UI with an explicit view, not a second
 * editor entry point or an alternate transform implementation.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['positive-zero','negative-zero','subnormal'])
test('Chromium mounted degenerate parent inverse '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=true;
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+',mode='+JSON.stringify(mode)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),parent=state.addNode('rect',{x:400,y:300}),b=state.addNode('rect',{x:20,y:10},parent);
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:mode==='positive-zero'?0:mode==='negative-zero'?-0:Number.MIN_VALUE,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});



/** Actual workspace tile transactions survive metadata, owner and layout changes.
 * Trusted mouse samples open the production stroke. DOM commands exercise the
 * mounted dock while capture is held; every undo edge compares the whole graph.
 * This is zero-pitch workspace acceptance, not a tilted-view certification.
 */
for(const mode of ['reorder','resize','mixed'])
test('Chromium main workspace tile history '+mode,{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('('+async function(){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.id='tile-history-root';
      const node=state.addNode('tilemap');node.id='tile-history-map';node.transform.position={x:40,y:-0,z:-40};
      state.setTilemap(node,{...node.tilemap,tileWidth:16,tileHeight:16,columns:6,rows:4,layers:['Ground','Other'].map(name=>({name,solid:false,solidTiles:[],cells:Array(24).fill(-1)}))});
      const other=state.addNode('tilemap');other.id='tile-history-other';other.transform.position={x:220,y:17,z:-80};
      saveWorkspace('Tile history',state.root);return stringifyProjectData(serializeScene(state.root,'Tile history'));
    }.toString()+')()');
    await session.browser.open(session.origin+'/editor/');
    assert.equal(await session.browser.evaluate(capture),fixture);
    const points=await session.browser.evaluate(String.raw`(()=>{
      document.querySelector('[data-node-id="tile-history-map"] .tree-label').click();document.querySelector('#tab-tiles').click();
      [...document.querySelectorAll('#dock-tiles button')].find(b=>b.textContent==='rectangle').click();
      const canvas=document.querySelector('#viewport');window.addEventListener('pointerdown',e=>globalThis.tilePointer=e.pointerId,{capture:true});
      const r=canvas.getBoundingClientRect(),v=gkilnCreation.inspect().view;
      return [48,80].map((x,i)=>({x:r.left+(x*v.zoom+v.x)*r.width/canvas.width,y:r.top+((i?64:48)*v.zoom+v.y)*r.height/canvas.height}));
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...points[0],button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',...points[1],button:'left',buttons:1});
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.gesture'),true);
    const expected=await session.browser.evaluate('('+async function(fixture,mode){
      const {stringifyProjectData}=await import('/src/project-json.js');
      const project=JSON.parse(fixture),map=project.world.children.find(n=>n.id==='tile-history-map').tilemap;
      for(let y=0;y<=1;y++)for(let x=0;x<=2;x++)map.layers[0].cells[y*6+x]=0;
      const stroke=stringifyProjectData(project);
      if(mode==='reorder')[map.layers[0],map.layers[1]]=[map.layers[1],map.layers[0]];
      else {for(const layer of map.layers)layer.cells=Array.from({length:16},(_,i)=>layer.cells[Math.floor(i/4)*6+i%4]);map.columns=4;}
      return {stroke,final:stringifyProjectData(project)};
    }.toString()+')('+JSON.stringify(fixture)+','+JSON.stringify(mode)+')');
    await session.browser.evaluate('('+function(mode){
      const field=(label,value)=>{const e=document.querySelector('[aria-label="'+label+'"]');e.value=value;e.dispatchEvent(new Event('change'));};
      if(mode==='mixed'){
        document.querySelector('[data-node-id="tile-history-other"] .tree-label').click();
        [...document.querySelectorAll('#dock-tiles button')].find(b=>b.textContent==='erase').click();
        const canvas=document.querySelector('#viewport');canvas.style.width='0px';canvas.style.height='0px';
        canvas.dispatchEvent(new PointerEvent('lostpointercapture',{pointerId:tilePointer}));
        canvas.style.width='';canvas.style.height='';
        document.querySelector('[data-node-id="tile-history-map"] .tree-label').click();document.querySelector('#tab-tiles').click();
      }
      if(mode==='reorder')[...document.querySelectorAll('#dock-tiles button')].find(b=>b.textContent==='Layer up').click();
      else field('Map columns','4');
    }.toString()+')('+JSON.stringify(mode)+')');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...points[1],button:'left',buttons:0,clickCount:1});
    assert.equal(await session.browser.evaluate('gkilnCreation.inspect().workspace.gesture'),false);
    assert.equal(await session.browser.evaluate(capture),expected.final);
    for(const text of [expected.stroke,fixture]){await session.browser.evaluate('document.querySelector("#workspace-undo").click()');assert.equal(await session.browser.evaluate(capture),text);}
    for(const text of [expected.stroke,expected.final]){await session.browser.evaluate('document.querySelector("#workspace-redo").click()');assert.equal(await session.browser.evaluate(capture),text);}
    await session.restart();assert.equal(await session.browser.evaluate(capture),expected.final);
  });
});

/** Actual editor Pause/Resume and Stop retire native owned multi-pointer input.
 * The authored graph and history never become an input session. Replacement
 * Play must acquire a fresh root, including after a release during layout loss.
 */
for(const pitch of [0,.4,-.6])for(const layoutLost of [false,true])
test('Chromium main editor native multi-pointer pause replacement '+JSON.stringify({pitch,layoutLost}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    await session.browser.evaluate('('+async function(pitch){
      const {createEditorState}=await import('/editor/js/editor-state.js');const {saveWorkspace}=await import('/editor/js/project.js');
      const s=createEditorState();s.root.id='main-touch-root';const n=s.addNode('rect');n.id='main-touch-body';n.transform.position={x:80,y:-0,z:-80};
      s.setCameraConfig({enabled:true,followTarget:n.id,pitch,offsetY:-0,offsetZ:-0});saveWorkspace('Main touch',s.root);
    }.toString()+')('+pitch+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];const pf=requestAnimationFrame.bind(window);requestAnimationFrame=callback=>callback.name==="frame"?acceptanceFrames.push(callback):pf(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/editor/');
    const authored=await session.browser.evaluate(capture),history=await session.browser.evaluate('gkilnCreation.inspect().workspace');
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");globalThis.touchAdd=Node.prototype.addChild;Node.prototype.addChild=function(child){const r=touchAdd.call(this,child);if(this.id==="main-touch-root")globalThis.mainTouchRoot=this;return r;};})()');
    const clickPlay=async()=>{
      const p=await session.browser.evaluate('(()=>{const r=document.querySelector("#play-toggle").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
      await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',buttons:0,clickCount:1});
      await session.browser.evaluate('new Promise(r=>setTimeout(r,100))');
    };
    await clickPlay();assert.equal(await session.browser.evaluate('gkilnRest.inspect().playing'),true);
    const point=await session.browser.evaluate('(async()=>{acceptanceFrames.splice(0).forEach(f=>f(0));const camera=await import("/src/play-camera.js");const c=document.querySelector("#viewport"),r=c.getBoundingClientRect(),v=camera.runtimeCameraView(mainTouchRoot,c.width,c.height);globalThis.touchStyle={touchAction:c.style.touchAction,userSelect:c.style.userSelect};return {x:r.left+(80*v.zoom+v.x)*r.width/c.width,y:r.top+('+Math.cos(pitch)*80+'*v.zoom+v.y)*r.height/c.height};})()');
    await session.browser.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});
    const points=[{...point,id:7},{x:point.x+1,y:point.y+1,id:8}];
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
    const begin=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.sampleInput(mainTouchRoot);})()');
    assert.equal(begin.activeCount,2);for(const e of begin.events)assert.deepEqual(e.targets,['main-touch-body']);
    await session.browser.evaluate('document.querySelector("#play-pause").click()');
    if(layoutLost)await session.browser.evaluate('document.querySelector("#viewport").style.width="0px"');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[points[0]]});
    const paused=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.sampleInput(mainTouchRoot);})()');
    assert.equal(paused.activeCount,1);assert.equal(paused.events.length,1);assert.equal(paused.events[0].cancelled,true);assert.deepEqual(paused.events[0].screen,begin.touches.find(t=>t.pointerId===paused.events[0].pointerId).screen);
    await session.browser.evaluate('document.querySelector("#viewport").style.width="";document.querySelector("#play-pause").click();acceptanceFrames.splice(0).forEach(f=>f(5000));');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x+2,y:point.y+2,id:9}]});
    const resumed=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.sampleInput(mainTouchRoot);})()');assert.equal(resumed.activeCount,2);
    await session.browser.evaluate('globalThis.retiredMainTouch=mainTouchRoot;document.querySelector("#play-toggle").click()');
    await session.browser.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const retired=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return i.readInput(retiredMainTouch);})()');assert.equal(retired.activeCount,0);assert.equal(retired.steps,0);assert.deepEqual(retired.events,[]);
    assert.equal(await session.browser.evaluate(capture),authored);assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'),history);
    await clickPlay();
    const fresh=await session.browser.evaluate('(async()=>{const i=await import("/src/input.js");return {fresh:mainTouchRoot!==retiredMainTouch,input:i.sampleInput(mainTouchRoot)};})()');assert.equal(fresh.fresh,true);assert.equal(fresh.input.activeCount,0);assert.deepEqual(fresh.input.events,[]);
    await session.browser.evaluate('document.querySelector("#play-toggle").click();(async()=>{const {Node}=await import("/src/node.js");Node.prototype.addChild=touchAdd;})()');assert.equal(await session.browser.evaluate(capture),authored);
  });
});
/** Actual camera fallback and resize share the mounted Play and history door.
 * Missing and destroyed targets coexist with shake, zoom and authored offsets.
 * Resizing changes the view center, never the disposable world center by itself.
 */
for(const pitch of [0,.4,-.6])for(const mode of ['missing','destroyed'])
test('Chromium main editor camera fallback resize '+JSON.stringify({pitch,mode}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const fixture=await session.browser.evaluate('('+async function(pitch,mode){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {saveWorkspace,serializeScene}=await import('/editor/js/project.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const state=createEditorState();state.root.id='camera-editor-root';
      const target=state.addNode('rect');target.id='camera-follow-body';target.transform.position={x:100,y:40,z:-100};
      state.attachBehavior(target,{kind:'drift',vx:7,vy:3,vz:-11});
      state.setCameraConfig({enabled:true,followTarget:mode==='missing'?'missing-camera-target':target.id,pitch,smoothingX:.2,smoothingY:.3,smoothingZ:.4,offsetX:5,offsetY:5,offsetZ:-2,
        bounds:{minX:120,maxX:160,minY:30,maxY:35,minZ:-140,maxZ:-110},shake:{strength:8,duration:.3,seed:17}});
      state.addRule(state.root,{id:'camera-start-shake',when:{kind:'worldStart'},then:{kind:'cameraShake'}});
      state.addRule(state.root,{id:'camera-start-zoom',when:{kind:'worldStart'},then:{kind:'cameraZoomTo',zoom:1.5,duration:.8,easing:'easeInOut'}});
      if(mode==='destroyed')state.addRule(target,{id:'remove-camera-target',when:{kind:'worldStart'},then:{kind:'destroy'}});
      saveWorkspace('Native camera editor',state.root);
      return stringifyProjectData(serializeScene(state.root,'Native camera editor'));
    }.toString()+')('+pitch+','+JSON.stringify(mode)+')');
    await session.browser.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.acceptanceFrames=[];const platformFrame=requestAnimationFrame.bind(window);requestAnimationFrame=callback=>callback.name==="frame"?acceptanceFrames.push(callback):platformFrame(callback);cancelAnimationFrame=()=>{};'});
    await session.browser.open(session.origin+'/editor/');
    assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#camera-offsetY").value="-0";document.querySelector("#camera-offsetY").dispatchEvent(new Event("change"))');
    const authored=await session.browser.evaluate(capture),history=await session.browser.evaluate('gkilnCreation.inspect().workspace');
    assert.notEqual(authored,fixture);assert.equal(history.canUndo,true);
    await session.browser.evaluate('(async()=>{const {Node}=await import("/src/node.js");globalThis.cameraAddChild=Node.prototype.addChild;Node.prototype.addChild=function(child){const result=cameraAddChild.call(this,child);if(this.id==="camera-editor-root")globalThis.nativeCameraRoot=this;return result;};})()');
    const play=await session.browser.evaluate('(()=>{const r=document.querySelector("#play-toggle").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',...play,button:'left',buttons:1,clickCount:1});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',...play,button:'left',buttons:0,clickCount:1});
    await session.browser.evaluate('new Promise(resolve=>setTimeout(resolve,100))');
    assert.equal(await session.browser.evaluate('gkilnRest.inspect().playing'),true);
    const trace=await session.browser.evaluate('('+async function(authored){
      const {deserializeScene,serializeScene}=await import('/editor/js/project.js');const {Node}=await import('/src/node.js');
      const {stepPlay}=await import('/src/play-step.js');const {createKeyState}=await import('/src/key-state.js');
      const camera=await import('/src/play-camera.js');const {stringifyProjectData}=await import('/src/project-json.js');
      const actualRoot=globalThis.nativeCameraRoot;
      const project=JSON.parse(authored),reference=deserializeScene(project,name=>new Node(name));
      // Reference deserialization also uses addChild. Restore the real captured
      // preview after construction, then retire the temporary interception.
      Node.prototype.addChild=cameraAddChild;
      const actual=[],expected=[],centers=[];let keys=createKeyState();
      const canvas=document.querySelector('#viewport');let width=canvas.width,height=canvas.height;
      for(let frame=0;frame<=120;frame++){
        if(frame===10||frame===45){canvas.width+=64;canvas.height+=32;}
        width=canvas.width;height=canvas.height;
        const callbacks=acceptanceFrames.splice(0);if(callbacks.length!==1)throw new Error('Expected one main editor callback, got '+callbacks.length+' '+callbacks.map(callback=>callback.name).join(','));callbacks[0](frame*1000/60);
        keys=stepPlay(reference,frame?1/60:0,{first:frame===0,keys,schedule:()=>{},camera:(root,dt)=>camera.updateCamera(root,dt,width,height)});
        actual.push(stringifyProjectData({project:serializeScene(actualRoot,project.name),camera:camera.runtimeCamera(actualRoot,width,height),view:camera.runtimeCameraView(actualRoot,width,height)}));
        expected.push(stringifyProjectData({project:serializeScene(reference,project.name),camera:camera.runtimeCamera(reference,width,height),view:camera.runtimeCameraView(reference,width,height)}));
        centers.push({...camera.runtimeCamera(actualRoot,width,height).position});
      }
      return {actual,expected,centers};
    }.toString()+')('+JSON.stringify(authored)+')');
    assert.deepEqual(trace.actual,trace.expected);
    for(const text of trace.actual)assert.equal(JSON.parse(text).project.world.children.some(n=>n.id==='camera-follow-body'),mode!=='destroyed');
    for(const p of trace.centers){assert.ok(p.x>=120&&p.x<=160);assert.ok(p.y>=30&&p.y<=35);assert.ok(p.z>=-140&&p.z<=-110);}
    await session.browser.evaluate('document.querySelector("#play-pause").click()');
    const paused=await session.browser.evaluate('gkilnRest.inspect()');
    await session.browser.evaluate('acceptanceFrames.splice(0).forEach(callback=>callback(99999))');
    assert.deepEqual(await session.browser.evaluate('gkilnRest.inspect()'),paused);
    await session.browser.evaluate('document.querySelector("#play-toggle").click()');
    assert.equal(await session.browser.evaluate(capture),authored);assert.deepEqual(await session.browser.evaluate('gkilnCreation.inspect().workspace'),history);
    await session.browser.evaluate('document.querySelector("#workspace-undo").click()');assert.equal(await session.browser.evaluate(capture),fixture);
    await session.browser.evaluate('document.querySelector("#workspace-redo").click()');assert.equal(await session.browser.evaluate(capture),authored);
  });
});

/** Deep inherited singular planes refuse the entire native gesture atomically.
 * Two additional reflected, nonuniform ancestors retain independent support.
 * Capture loss closes ownership before later native release samples arrive.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['positive-zero','negative-zero','subnormal'])
test('Chromium mounted nested inverse capture retirement '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=true;
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+',mode='+JSON.stringify(mode)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),outerNode=state.addNode('rect',{x:0,y:0}),innerNode=state.addNode('rect',{x:0,y:0},outerNode),parent=state.addNode('rect',{x:400,y:300},innerNode),b=state.addNode('rect',{x:20,y:10},parent);
      outerNode.id='nested-outer';innerNode.id='nested-inner';
      outerNode.transform.scale={x:-2,y:3,z:.5};innerNode.transform.scale={x:.5,y:.25,z:-2};
      outerNode.transform.position.y=13;innerNode.transform.position.y=-0;
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:mode==='positive-zero'?0:mode==='negative-zero'?-0:Number.MIN_VALUE,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelector('#viewport').getBoundingClientRect().width,y:(event.clientY-doc.querySelector('#viewport').getBoundingClientRect().top)*606/doc.querySelector('#viewport').getBoundingClientRect().height}}),true);
      state.selectNodes([a,b]);const api=createEditorUI(doc,state,{view,error:message=>errors.push(message),beginGesture:()=>globalThis.gestureBegins++});
      const rootWorld=composeWorldTransform([1,0,0,1,0,0],state.root.transform);
      const parentWorld=composeWorldTransform(rootWorld,parent.transform);
      const row=(node,pw)=>{
        const world=composeWorldTransform(pw,node.transform),depth=worldTransformAffine(world)[7];
        const matrix=values=>Object.fromEntries(['a','b','c','d','e','f'].map((k,i)=>[k,values[i]]));
        const p=matrix(projectWorldTransform(pw,pitch));
        if(pitch!==0)p.f=Math.sin(pitch)*depth-Math.cos(pitch)*worldTransformAffine(pw)[11];
        return {node,matrix:matrix(projectWorldTransform(world,pitch)),parent:p,rotation:node.transform.rotation.y,scale:{...node.transform.scale}};
      };
      const projected=row(a,rootWorld);const poses=worldEntries(state.root).filter(entry=>entry.node===a||entry.node===b).map(entry=>({...entry,rotation:entry.node.transform.rotation.y,scale:{...entry.node.transform.scale}})),pivot=groupCenter(poses);
      const before=stringifyProjectData(serializeScene(state.root));
      const clone=deserializeScene(JSON.parse(before),name=>new Node(name));
      const copies=new Map();function visit(n){copies.set(n.id,n);n.children.forEach(visit);}visit(clone);
      const probe=createEditorState();Object.assign(probe.root,clone);
      const accepted=transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,{angle:tool==='rotate'?.2:0,factor:tool==='scale'?1.1:1,rotationGesture:tool==='rotate'});
      const expected=stringifyProjectData(serializeScene(probe.root));
      doc.querySelector('[data-tool='+tool+']').click();
      const box=doc.querySelector('#viewport').getBoundingClientRect(),outer=frame.getBoundingClientRect();
      globalThis.mountedPlane={state,errors,events,trace,frame,api,before,expected,accepted,stringifyProjectData,serializeScene,expectedFor(down,up){const canonical=p=>({x:p.x,y:pitch===0?p.y:(p.y-Math.sin(pitch)*worldTransformAffine(composeWorldTransform(rootWorld,a.transform))[7])/Math.cos(pitch)}),start=canonical(down),end=canonical(up);const change=tool==='rotate'?{angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),rotationGesture:true}:{factor:Math.max(.01,Math.hypot(end.x-pivot.x,end.y-pivot.y)/Math.hypot(start.x-pivot.x,start.y-pivot.y))};transformGroup(probe,poses.map(p=>({...p,node:copies.get(p.node.id)})),pivot,change);return stringifyProjectData(serializeScene(probe.root));}};
      // Let Chromium publish the new iframe's compositor hit-test surface.
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return {x:outer.left+box.left+projected.matrix.e+10,y:outer.top+box.top+projected.matrix.f+10,before,expected,accepted};
    })()`);
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x,y:prepared.y});
    await session.browser.send('Input.dispatchMouseEvent',{type:'mousePressed',x:prepared.x,y:prepared.y,button:'left',buttons:1,clickCount:1});
    assert.equal(await session.browser.evaluate('globalThis.gestureBegins===1'),true,'Trusted pointerdown reached the new mounted canvas');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:1});
    await session.browser.evaluate('new Promise(requestAnimationFrame)');
    await session.browser.evaluate('(()=>{const f=mountedPlane,c=f.frame.contentDocument.querySelector("#viewport"),p=f.events.find(e=>e.type==="pointerdown");c.dispatchEvent(new PointerEvent("lostpointercapture",{pointerId:p.id}));})()');
    await session.browser.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:prepared.x+13,y:prepared.y+7,button:'left',buttons:0,clickCount:1});
    const result=await session.browser.evaluate(String.raw`(()=>{
      const f=mountedPlane,nodes=f.state.root.children;
      const down=f.events.find(e=>e.type==='pointerdown'),up=f.events.findLast(e=>e.type==='pointermove'&&e.buttons===1);
      if(!down||!up)throw new Error('Missing native delivered samples');
      return {text:f.stringifyProjectData(f.serializeScene(f.state.root)),expected:f.expectedFor(down.point,up.point),errors:f.errors,events:f.events,trace:f.trace,
        signedDepth:Object.is(nodes[0].transform.position.y,-0)&&nodes[1].children[0].children[0].children[0].transform.position.y===17};
    })()`);
    assert.equal(prepared.accepted,!collapsed);
    assert.equal(result.text,result.expected,'Native gesture evidence '+JSON.stringify({events:result.events,trace:result.trace,errors:result.errors}));
    assert.equal(result.signedDepth,true);
    if(collapsed){assert.equal(result.text,prepared.before);assert.deepEqual(result.errors,['Cannot transform a selection through a collapsed or nonfinite plane.']);}
    else {assert.notEqual(result.text,prepared.before);assert.deepEqual(result.errors,[]);}
  });
});




/** Real detached receiveWorld sessions own pause, layout and replacement input.
 * Dispatched DOM pointers exercise actual popup handlers, not physical hardware.
 * Each replacement is a fresh popup module realm with its own disposable world.
 */
for(const pitch of [0,.4,-.6])for(const layoutLost of [false,true])
test('detached multi-pointer pause and popup replacement '+JSON.stringify({pitch,layoutLost}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
    const result=await session.browser.evaluate('('+async function(pitch,layoutLost){
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {serializeScene}=await import('/editor/js/project.js');const {stringifyProjectData}=await import('/src/project-json.js');
      const s=createEditorState();s.root.id='popup-touch-root';const n=s.addNode('rect');n.id='popup-touch-body';n.transform.position={x:480,y:-0,z:-300};
      s.setCameraConfig({enabled:true,followTarget:n.id,pitch,offsetY:-0,offsetZ:-0});
      const project=serializeScene(s.root,'Popup touch'),authored=stringifyProjectData(project),runs=[];
      for(let replacement=0;replacement<2;replacement++){
        let popup;const ready=new Promise(resolve=>{function receive(e){if(e.source===popup&&e.origin===location.origin&&e.data?.type==='gkiln-play-ready'){removeEventListener('message',receive);resolve();}}addEventListener('message',receive);});
        popup=window.open('/editor/play.html','touch-replacement-'+replacement);if(!popup)throw new Error('Popup unavailable');
        try{
          await ready;
          await popup.eval('('+async function(){
            const {Node}=await import('/src/node.js?b=2026-12-07');const input=await import('/src/input.js');
            const original=Node.prototype.addChild,request=requestAnimationFrame,cancel=cancelAnimationFrame;
            let world=null,serial=0;const queue=new Map();
            Node.prototype.addChild=function(child){const result=original.call(this,child);if(this.id==='popup-touch-root')world=this;return result;};
            requestAnimationFrame=callback=>{const id=++serial;queue.set(id,callback);return id;};cancelAnimationFrame=id=>queue.delete(id);
            globalThis.popupTouch={get world(){return world;},sample:()=>input.sampleInput(world),read:()=>input.readInput(world),frame(now){const callbacks=[...queue.values()];queue.clear();callbacks.forEach(f=>f(now));},restore(){Node.prototype.addChild=original;requestAnimationFrame=request;cancelAnimationFrame=cancel;}};
          }.toString()+')()');
          popup.postMessage({type:'gkiln-play-world',project},location.origin);
          for(let i=0;i<300&&(!popup.popupTouch.world||popup.document.querySelector('#viewport').hidden);i++)await new Promise(r=>setTimeout(r,10));
          if(!popup.popupTouch.world)throw new Error('No admitted popup world');
          const run=await popup.eval('('+async function(layoutLost){
            const p=popupTouch,c=document.querySelector('#viewport');p.frame(0);
            const fresh=p.sample(),style={touchAction:c.style.touchAction,userSelect:c.style.userSelect};
            const r=c.getBoundingClientRect(),point={clientX:r.left+r.width/2,clientY:r.top+r.height/2};
            const send=(type,id,at=point)=>c.dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:id,bubbles:true,cancelable:true,...at}));
            send('pointerdown',71);send('pointerdown',72);const begin=p.sample();
            const pause=[...document.querySelectorAll('button')].find(b=>b.textContent==='Pause');pause.click();
            if(layoutLost)c.style.width='0px';send('pointerup',71,{clientX:0,clientY:0});send('pointerdown',73);const paused=p.sample();
            c.style.width='';pause.click();p.frame(5000);send('pointerdown',73);const resumed=p.sample();
            document.querySelector('#stop').click();send('pointermove',72);send('pointerup',72);const retired=p.read();
            const {serializeScene}=await import('/editor/js/project.js');const {stringifyProjectData}=await import('/src/project-json.js');
            return {fresh,begin,paused,resumed,retired,style,afterStyle:{touchAction:c.style.touchAction,userSelect:c.style.userSelect},snapshot:stringifyProjectData(serializeScene(p.world,'Popup touch')),stopped:document.querySelector('#stop').disabled};
          }.toString()+')('+layoutLost+')');
          runs.push(run);
        }finally{popup.popupTouch?.restore();popup.close();}
      }
      return {runs,authored,unchanged:stringifyProjectData(project)===authored};
    }.toString()+')('+pitch+','+layoutLost+')');
    assert.equal(result.unchanged,true);
    for(const r of result.runs){
      assert.equal(r.fresh.activeCount,0);assert.deepEqual(r.fresh.events,[]);
      assert.equal(r.begin.activeCount,2);assert.equal(r.begin.events.length,2);for(const e of r.begin.events)assert.deepEqual(e.targets,['popup-touch-body']);
      assert.equal(r.paused.activeCount,1);assert.equal(r.paused.events.length,1);assert.equal(r.paused.events[0].cancelled,true);assert.deepEqual(r.paused.events[0].screen,r.begin.touches.find(t=>t.pointerId===71).screen);
      assert.equal(r.resumed.activeCount,2);assert.equal(r.retired.activeCount,0);assert.equal(r.retired.steps,0);assert.deepEqual(r.retired.events,[]);assert.equal(r.stopped,true);assert.equal(r.snapshot,result.authored);
      assert.deepEqual(r.afterStyle,{touchAction:'',userSelect:''});
    }
  });
});


/** Native gestures must not reuse a parent inverse after another authoring door
 * collapses or overflows that plane. All authored scalars remain finite.
 * The exact graph after the external edit is the independent refusal oracle.
 */
for(const tool of ['rotate','scale']) for(const pitch of [0,.4,-.6]) for(const mode of ['positive-zero','negative-zero','subnormal','overflow'])
test('Chromium mounted live parent inverse retirement '+JSON.stringify({tool,pitch,mode}),{timeout:120000},async()=>{
  const collapsed=true;
  await withBrowser(async session=>{
    const prepared=await session.browser.evaluate('(async()=>{const pitch='+pitch+',collapsed='+collapsed+',tool='+JSON.stringify(tool)+',mode='+JSON.stringify(mode)+';'+String.raw`
      const {createEditorState}=await import('/editor/js/editor-state.js');
      const {createEditorUI}=await import('/editor/js/editor-ui.js');
      const {serializeScene,deserializeScene}=await import('/editor/js/project.js');
      const {Node}=await import('/src/node.js');
      const {stringifyProjectData}=await import('/src/project-json.js');
      const {composeWorldTransform,projectWorldTransform,worldTransformAffine}=await import('/src/transform.js');
      const {groupCenter,transformGroup,worldEntries}=await import('/editor/js/workspace-tools.js');
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:0;top:0;width:1000px;height:780px;border:0;z-index:99999';
      const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc='<!doctype html><html><body style="margin:0"><div class="toolbar"><button data-tool="select">Select</button><button data-tool="move">Move</button><button data-tool="rotate">Rotate</button><button data-tool="scale">Scale</button></div><canvas id="viewport" width="806" height="606" style="display:block;width:806px;height:606px"></canvas><ul id="tree"></ul><div id="inspector"></div><div id="palette"></div><div id="tool-status"></div><div id="help"></div><div id="asset-list"></div></body></html>';
      document.body.append(frame);await loaded;const doc=frame.contentDocument;
      globalThis.gestureBegins=0;const state=createEditorState(),view={x:0,y:0,zoom:1,pitch},errors=[];
      state.root.id='tilted-root';state.setEditorSettings({snapEnabled:false,nodeSnapThreshold:0});
      const a=state.addNode('rect',{x:120,y:100}),outerNode=state.addNode('rect',{x:0,y:0}),innerNode=state.addNode('rect',{x:0,y:0},outerNode),parent=state.addNode('rect',{x:400,y:300},innerNode),b=state.addNode('rect',{x:20,y:10},parent);
      outerNode.id='nested-outer';innerNode.id='nested-inner';
      outerNode.transform.scale={x:-2,y:3,z:.5};innerNode.transform.scale={x:.5,y:.25,z:-2};
      outerNode.transform.position.y=13;innerNode.transform.position.y=-0;
      a.id='tilted-a';parent.id='tilted-parent';b.id='tilted-b';
      a.transform.position.y=-0;b.transform.position.y=17;parent.transform.rotation.y=.4;parent.transform.scale={x:1,y:1,z:.6};b.transform.rotation.y=-.3;b.transform.scale={x:-.8,y:1,z:1.2};
      const trace=[];const move=state.moveNode.bind(state);
      state.moveNode=(node,point,placement)=>{const result=move(node,point,placement);trace.push({id:node.id,point:{...point},result,position:{...node.transform.position}});return result;};
      const events=[];for(const type of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])doc.addEventListener(type,event=>events.push({type,x:event.clientX,y:event.clientY,id:event.pointerId,buttons:event.buttons,target:event.target.id,point:{x:(event.clientX-doc.querySelector('#viewport').getBoundingClientRect().left)*806/doc.querySelect
/** Repeat the previously observed native cancellation boundary without retries.
 * Multiple retained target sets survive layout loss, end and capture loss.
 * These are Chromium surface events, not physical-device certification.
 */
for(let repetition=0;repetition<24;repetition++)
for(const pitch of [-.6]) for(const layoutLost of [false]) for(const ending of ['cancel'])
test('Chromium repeated paused cancellation '+JSON.stringify({repetition,pitch,layoutLost,ending}),{timeout:120000},async()=>{
  await withBrowser(async session=>{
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
    await session.browser.send('Input.dispatchTouchEvent',{type:ending==='cancel'?'touchCancel':'touchEnd',touchPoints:[]});
    const end=await session.browser.evaluate('(()=>{const f=nativeTouch;f.setActive(true);const s=f.input.sampleInput(f.state.root);f.unbind();const style={touchAction:f.canvas.style.touchAction,userSelect:f.canvas.style.userSelect};f.stop();return {s,style,before:f.before,after:f.stringifyProjectData(f.serializeScene(f.state.root)),stopped:f.input.readInput(f.state.root)};})()');
    assert.equal(end.s.activeCount,0);assert.equal(end.s.events.length,2);
    for(const event of end.s.events){const old=begin.touches.find(e=>e.pointerId===event.pointerId);assert.equal(event.type,'end');assert.equal(event.cancelled,true);assert.deepEqual(event.screen,old.screen);assert.deepEqual(event.targets,old.targets);}
    assert.deepEqual(end.style,{touchAction:'pan-x',userSelect:'text'});assert.equal(end.after,end.before);assert.equal(end.stopped.steps,0);
  });
});

