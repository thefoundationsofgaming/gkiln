/**
 * Two pointer doors into one retained drawing and one brush session.
 * Panel drafts enter workspace history only on save. Scene sessions publish
 * live records but hold the existing workspace gesture open until save or exit.
 * No DOM operation owns painting semantics: controls call the exported core API.
 */
import { readDrawing, createBrushSession, renderDrawing, publishDrawing,
  drawingWorldMatrix, sceneDrawingPoint } from '../../src/drawing.js';
import { importDrawing, replaceDrawing } from '../../src/assets.js';

/** One idempotent workspace boundary around any number of brush operations. */
export function paintTransaction(hooks) {
  let open = false;
  return {
    begin() { if (!open) { open = true; hooks.beginGesture?.(); } },
    end() { if (open) { open = false; hooks.endGesture?.(); return true; } return false; },
    get active() { return open; },
  };
}

/**
 * Mount session controls and scene pointer interception.
 * @param {Document} doc Scoped editor document.
 * @param {object} state Shared editor model.
 * @param {object} hooks Workspace history, camera and refresh boundaries.
 * @returns {object} Code API for opening, closing and inspecting either door.
 */
export function mountCreationPainter(doc, state, hooks = {}) {
  const viewport = doc.querySelector('#viewport'), toolbar = doc.querySelector('.toolbar');
  const assetImport = doc.querySelector('#asset-import');
  const host = assetImport?.parentElement;
  if (!host) return { stop() {}, get active() { return false; } };
  doc.querySelector('#asset-drawing')?.remove();
  doc.querySelector('#asset-drawing-open')?.remove();
  doc.querySelector('#scene-paint')?.remove();
  const add = (parent, tag, text) => { const el = doc.createElement(tag); if (text) el.textContent=text; parent.append(el); return el; };
  const button = (parent, text, action) => { const el=add(parent,'button',text); el.type='button'; el.onclick=() => run(action); return el; };
  const field = (text, tag, type) => { const el=add(add(dialog,'label',text+' '),tag); if(type)el.type=type; el.setAttribute('aria-label',text); return el; };
  const dialog = add(viewport.ownerDocument.body,'dialog'); dialog.id='asset-drawing';
  dialog.setAttribute('aria-label','Draw image');
  dialog.style.cssText='background:#282018;color:#fff4e4;max-width:92vw;max-height:90vh;overflow:auto;box-sizing:border-box;padding:12px';
  add(dialog,'h2','Drawing layers');
  const name=field('Asset name','input','text'), size=field('Canvas size','select');
  for(const n of [64,128,256,512]) { const o=add(size,'option',String(n)); o.value=String(n); } size.value='128';
  const tool=field('Drawing tool','select');
  for(const value of ['Brush','Eraser','Rectangle','Ellipse','Line'])add(tool,'option',value);
  tool.value='Brush';
  const color=field('Color','input','color'); color.value='#ffd080';
  const width=field('Brush size','input','range'); width.min='1';width.max='64';width.value='8';
  const layers=add(dialog,'div'); layers.setAttribute('aria-label','Drawing layers');
  const canvas=add(dialog,'canvas'); canvas.setAttribute('aria-label','Image drawing canvas'); canvas.tabIndex=0;
  canvas.style.cssText='width:256px;height:256px;touch-action:none;background:repeating-conic-gradient(#555 0 25%,#333 0 50%) 0 / 16px 16px';
  const ctx=canvas.getContext('2d'), bitmaps=new Map();
  const status=add(dialog,'p'); status.setAttribute('role','status');
  let session=null, sourceId=null, node=null, stroke=null, request=0, disabled=false, dragged=null, records=[];
  const transaction=paintTransaction(hooks);
  const currentAsset=()=>state.root.assets?.find(a=>a.id===sourceId);
  const makeCanvas=(w,h)=>{ const c=doc.createElement('canvas'); c.width=w;c.height=h;return c; };
  async function run(action) { try { await action(); } catch(error) { status.textContent=error.message; hooks.error?.(error.message); } }
  /** Render records, and in scene mode publish on the original shared asset. */
  function paint(drawing=session?.drawing) {
    if(!drawing)return;
    canvas.width=drawing.width;canvas.height=drawing.height;
    records=renderDrawing(ctx,drawing,makeCanvas,bitmaps);
    if(node && currentAsset()) publishDrawing(currentAsset(),drawing,canvas,{preview:!!stroke});
    undo.disabled=!session?.canUndo;redo.disabled=!session?.canRedo;
  }
  function layerControls() {
    layers.replaceChildren(); if(!session)return;
    session.drawing.layers.forEach((layer,index)=>{
      const row=add(layers,'div'); row.draggable=true;
      row.setAttribute('aria-label','Layer '+(index+1));
      row.ondragstart=e=>{dragged=index;e.dataTransfer.setData('text/plain',String(index));};
      row.ondragover=e=>e.preventDefault();
      row.ondrop=e=>{e.preventDefault();run(()=>{if(dragged!==null)session.moveLayer(dragged,index);dragged=null;layerControls();});};
      button(row,(session.activeLayer===index?'Selected: ':'Select: ')+layer.name,()=>{session.selectLayer(index);layerControls();});
      const rename=add(row,'input');rename.value=layer.name;rename.setAttribute('aria-label','Layer '+(index+1)+' name');
      rename.onchange=()=>run(()=>{session.renameLayer(index,rename.value);layerControls();});
      button(row,layer.visible?'Hide layer '+(index+1):'Show layer '+(index+1),()=>{session.setLayerVisible(index,!layer.visible);layerControls();});
      const remove=button(row,'Remove layer '+(index+1),()=>{session.removeLayer(index);layerControls();});remove.disabled=session.drawing.layers.length===1;
      // Keyboard alternatives call the identical positional API as drag/drop.
      button(row,'Layer '+(index+1)+' down',()=>{session.moveLayer(index,Math.max(0,index-1));layerControls();});
      button(row,'Layer '+(index+1)+' up',()=>{session.moveLayer(index,Math.min(session.drawing.layers.length,index+2));layerControls();});
    });
    const end=add(layers,'button','Drop layer at top');end.type='button';
    end.ondragover=e=>e.preventDefault();end.ondrop=e=>{e.preventDefault();run(()=>{if(dragged!==null)session.moveLayer(dragged,session.drawing.layers.length);dragged=null;layerControls();});};
  }
  function fresh(drawing) {
    session?.end();
    session=createBrushSession(drawing,()=>{paint();layerControls();});
    stroke=null;paint();layerControls();
  }
  const undo=button(dialog,'Undo drawing',()=>{if(!stroke){session?.undo();layerControls();}});
  const redo=button(dialog,'Redo drawing',()=>{if(!stroke){session?.redo();layerControls();}});
  button(dialog,'Add layer',()=>{session?.addLayer();layerControls();});
  function record(toolName) { return { tool:toolName, color:color.value, width:Number(width.value), points:[{x:0,y:0}] }; }
  button(dialog,'Fill background',()=>{if(!stroke)session?.stroke(record('Fill'));});
  button(dialog,'Clear layer',()=>{if(!stroke)session?.stroke(record('Clear'));});
  /** Decode all bitmap-backed legacy layers before exposing an editable session. */
  async function load(asset,sceneNode=null) {
    if(disabled||hooks.active?.()===false)return;
    stop(); const token=++request;
    let drawing;
    if(asset?.drawing) drawing=readDrawing(asset);
    else if(asset) {
      if(!asset.dataURL.startsWith('data:image/png;base64,'))throw new Error('Choose a PNG drawing.');
      const image=doc.createElement('img');image.src=asset.dataURL;await image.decode();
      if(image.naturalWidth!==image.naturalHeight||![64,128,256,512].includes(image.naturalWidth))throw new Error('Choose a square PNG at a supported canvas size.');
      bitmaps.set(asset.dataURL,image);drawing=readDrawing(asset,image.naturalWidth,image.naturalHeight);
    } else drawing=readDrawing(null,Number(size.value));
    for(const layer of drawing.layers)if(layer.bitmap&&!bitmaps.has(layer.bitmap)){
      const image=doc.createElement('img');image.src=layer.bitmap;await image.decode();bitmaps.set(layer.bitmap,image);
    }
    if(token!==request||disabled||hooks.active?.()===false)return;
    sourceId=asset?.id??null;name.value=asset?.name??'';size.value=String(drawing.width);size.disabled=!!asset;
    node=sceneNode;
    if(node) {
      transaction.begin();
      // Keep unrelated node edits out of this painting transaction.
      for(const selector of ['#tree','#inspector','#palette','#asset-browser','#logic-content','#logic-project']) { const panel=doc.querySelector(selector); if(panel)panel.inert=true; }
    }
    fresh(drawing);status.textContent=node?'Paint on the selected scene drawing. Brush sizes use asset pixels.':'Edits remain a draft until saved.';
    mode.setAttribute('aria-pressed',String(!!node));mode.textContent=node?'End Paint':'Paint';
    if(node) {dialog.style.width='320px';dialog.style.maxHeight='70vh';dialog.show();dialog.style.position='fixed';dialog.style.inset='150px 10px auto auto';}
    else {dialog.style.width='';dialog.style.maxHeight='90vh';dialog.style.position='';dialog.style.inset='';dialog.showModal();}
  }
  /** Save ends this brush history. Subsequent editing begins a new session. */
  function save(copy=false) {
    if(!session||stroke)return;
    if(!name.value.trim())throw new Error('Expected an asset name.');
    paint(); const data=session.drawing;
    if(sourceId&&!copy)replaceDrawing(state.root,sourceId,data,canvas.toDataURL('image/png'),name.value);
    else {
      let label=name.value.trim();if(copy){const base=label+' edit';label=base;let n=2;while(state.root.assets?.some(a=>a.name===label))label=base+' '+n++;}
      sourceId=importDrawing(state.root,label,data,canvas.toDataURL('image/png')).id;
    }
    if(node) { stop();hooks.refresh?.();return; }
    hooks.changed?.();hooks.refresh?.();name.value=currentAsset().name;size.disabled=true;
    fresh(data);status.textContent='Saved drawing. A new brush session has begun.';
  }
  button(dialog,'Save drawing',()=>save());button(dialog,'Save as copy',()=>save(true));
  button(dialog,'Close drawing',()=>stop());
  const open=button(host,'Draw image',()=>load(null));open.id='asset-drawing-open';
  const mode=button(toolbar,'Paint',async()=>{
    if(node){stop();return;}
    const selected=state.selection,asset=state.root.assets?.find(a=>a.id===selected?.assetId);
    if(!selected||!(asset?.drawing||asset?.dataURL?.startsWith('data:image/png;base64,')))throw new Error('Select a node with a saved drawing appearance.');
    await load(asset,selected);
  });mode.id='scene-paint';mode.setAttribute('aria-pressed','false');
  size.onchange=()=>{if(!node&&!sourceId)fresh(readDrawing(null,Number(size.value)));};
  /** Cancel an incomplete stroke. Completed scene edits flush once on exit. */
  function stop() {
    ++request;stroke=null;
    if(session){paint(session.drawing);session.end();session=null;}
    const wasScene=!!node;node=null;transaction.end();
    if(wasScene)for(const selector of ['#tree','#inspector','#palette','#asset-browser','#logic-content','#logic-project']) { const panel=doc.querySelector(selector); if(panel)panel.inert=false; }
    mode?.setAttribute('aria-pressed','false');if(mode)mode.textContent='Paint';
    if(dialog.open)dialog.close();if(wasScene)hooks.refresh?.();
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();stop();});
  dialog.addEventListener('close',()=>{if(!dialog.open&&session)stop();});
  function panelPoint(e) {const b=canvas.getBoundingClientRect();return {x:(e.clientX-b.left)*canvas.width/b.width,y:(e.clientY-b.top)*canvas.height/b.height};}
  function scenePoint(e) {
    const b=viewport.getBoundingClientRect(),screen={x:(e.clientX-b.left)*viewport.width/b.width,y:(e.clientY-b.top)*viewport.height/b.height};
    return sceneDrawingPoint(hooks.view??{x:0,y:0,zoom:1},drawingWorldMatrix(state.root,node),node.shape,session.drawing,screen);
  }
  function preview() {const d=session.drawing;d.layers[session.activeLayer].strokes.push(stroke.record);paint(d);}
  function sample(e,scene) {const p=scene?scenePoint(e):panelPoint(e);if(!p)return;stroke.record.points.push(p);preview();}
  /** Pointer samples are retained once per completed stroke, not per motion. */
  function bind(surface,scene) {
    surface.addEventListener('pointerdown',e=>{
      if(scene&&!node)return;
      if(scene){e.preventDefault();e.stopImmediatePropagation();}
      if(!session||disabled||stroke||e.button!==0)return;
      const p=scene?scenePoint(e):panelPoint(e);if(!p)return;
      surface.focus?.();surface.setPointerCapture(e.pointerId);
      stroke={id:e.pointerId,record:{...record(tool.value),points:[p]}};preview();
    },true);
    surface.addEventListener('pointermove',e=>{if(scene&&!node)return;if(scene)e.stopImmediatePropagation();if(stroke?.id===e.pointerId)sample(e,scene);},true);
    surface.addEventListener('pointerup',e=>{
      if(scene&&!node)return;if(scene)e.stopImmediatePropagation();if(stroke?.id!==e.pointerId)return;
      sample(e,scene);const done=stroke.record;stroke=null;session.stroke(done);paint();
    },true);
    for(const type of ['pointercancel','lostpointercapture'])surface.addEventListener(type,()=>{if(stroke){stroke=null;paint();}});
  }
  bind(canvas,false);bind(viewport,true);viewport.tabIndex=0;
  dialog.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())&&!e.target.matches('input,select')){e.preventDefault();e.stopPropagation();if(!stroke){(e.key.toLowerCase()==='y'||e.shiftKey?session?.redo:session?.undo)?.();layerControls();}}});
  toolbar.addEventListener('click',e=>{if(node&&e.target.closest('[data-tool]'))stop();},true);
  doc.addEventListener('keydown',e=>{if(!node||e.target.closest?.('input,textarea,select'))return;e.preventDefault();if(!stroke&&(e.ctrlKey||e.metaKey)){if(e.key.toLowerCase()==='z')e.shiftKey?session.redo():session.undo();if(e.key.toLowerCase()==='y')session.redo();}if(e.key==='Escape')stop();});
  return {
    openAsset:asset=>run(()=>load(asset)),
    beginScene:target=>run(()=>load(state.root.assets?.find(a=>a.id===target.assetId),target)),
    stop, save,
    get active(){return !!node;},
    get session(){return session;},
    get evidence(){return {assetId:sourceId,scene:!!node,drawing:session?.drawing,records:records.slice()};},
    setPlaying(value){if(value)stop();disabled=value;mode.disabled=open.disabled=value;},
  };
}
