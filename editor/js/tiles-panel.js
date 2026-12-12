import { copyTilemap, tileCellAt, paintTiles } from '../../src/tilemap.js';
import { composeWorldTransform, projectWorldTransform } from '../../src/transform.js';

/**
 * Tiles authoring uses the existing dock, scene Add palette and workspace
 * transaction hooks. No second undo stack, simulation pass or canvas exists.
 * All data edits go through the editor API shared with scripts. A stroke owns
 * a fixed node/layer/tool until pointerup, including when the pointer leaves.
 * Panel state, chosen tile, hover and grid overlay are never serialized.
 */

/** One pointer gesture is one existing workspace transaction. Interpolate
 * brush samples on the integer grid so fast drags do not leave skipped cells.
 * Rectangle commits on release; flood is bounded and commits once on press.
 * Cancellation keeps completed cells as one undoable edit, never half a record.
 * @param {object} state Editor facade. @param {object} node Attached tilemap.
 * @param {string} layer Literal layer name. @param {string} tool Paint effect.
 * @param {number} index Tile index. @param {object} hooks beginGesture/endGesture.
 */
export function createTileStroke(state,node,layer,tool,index,hooks={}) {
  let start=null,last=null,open=false;
  const write=(p,q=p)=>state.paintTiles(node,layer,tool,p.x,p.y,index,q.x,q.y);
  return {
    begin(p) {if(open || !p) return false;start=last=p;open=true;hooks.beginGesture?.();if(tool!=='rectangle') write(p);return true;},
    move(p) {
      if(!open || !p) return;
      if(tool==='brush' || tool==='erase') {
        const dx=p.x-last.x,dy=p.y-last.y,n=Math.max(Math.abs(dx),Math.abs(dy));
        for(let i=1;i<=n;i++) write({x:last.x+Math.round(dx*i/n),y:last.y+Math.round(dy*i/n)});
      }
      last=p;
    },
    end(p=last) {if(!open) return;this.move(p);if(tool==='rectangle') write(start,p??last);open=false;hooks.endGesture?.();},
  };
}

/** Mount authoring controls. Selected map changes are observed during the edit
 * draw, without altering data. Painting is armed only while Tiles is visible.
 * Full composed inverse picking includes parents, reflection, rotation, scale
 * and shear. A collapsed transform has no unique cell: no painting is allowed.
 * @param {Document} doc Real editor DOM. @param {object} state Shared facade.
 * @param {object} options Lifecycle, camera view, refresh and history hooks.
 * @returns {{draw:Function}} Read-only overlay and selection synchronization.
 */
export function mountTiles(doc,state,{active,refresh,report,signal,view,beginGesture,endGesture}) {
  const host=doc.querySelector('#dock-tiles'),canvas=doc.querySelector('#viewport');
  let selected=null,layerName='',tool='brush',chosen=0,page=0,stroke=null,strokeNode=null,pointer=null,hover=null;
  const el=(tag,text,parent=host)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=text;parent.append(e);return e;};
  const attempt=fn=>{if(!active())return;try{fn();}catch(error){report(error.message);render();}};
  const button=(text,fn,parent=host)=>{const b=el('button',text,parent);b.type='button';b.onclick=()=>attempt(fn);return b;};
  const field=(label,value,change,type='text',parent=host)=>{
    const row=el('label',label+' ',parent),input=el('input',undefined,row);input.type=type;input.setAttribute('aria-label',label);
    if(type==='checkbox')input.checked=value;else input.value=value;
    input.onchange=()=>attempt(()=>change(type==='checkbox'?input.checked:type==='number'?Number(input.value):input.value));return input;
  };
  const select=(label,items,value,change,parent=host)=>{
    const row=el('label',label+' ',parent),input=el('select',undefined,row);input.setAttribute('aria-label',label);
    items.forEach(item=>{const o=el('option',item.name??item, input);o.value=item.id??item;});input.value=value;
    input.onchange=()=>attempt(()=>change(input.value));return input;
  };
  const map=()=>state.selection?.kind==='tilemap'?state.selection:null;
  const armed=()=>active() && !host.hidden && !!map() && tool!=='select';
  function matrix(node) {
    let found;
    const walk=(n,p)=>{const m=composeWorldTransform(p,n.transform);if(n===node)found=m;for(const child of n.children)walk(child,m);};
    walk(state.root,[1,0,0,1,0,0]);
    // Raster cells live on the node plane. Project once after full inheritance,
    // then use that identical matrix for picking, grid and hover rendering.
    return found && projectWorldTransform(found,view.pitch ?? 0);
  }
  function point(event,node=strokeNode??map()) {
    const m=node && matrix(node);if(!m)return null;
    const r=canvas.getBoundingClientRect();
    // An absent viewport inverse cannot supply a guessed tile coordinate.
    if(![r.width,r.height,view.zoom].every(v=>Number.isFinite(v)&&v>0)
      || ![view.x,view.y,event.clientX,event.clientY].every(Number.isFinite))return null;
    const x=((event.clientX-r.left)*canvas.width/r.width-view.x)/view.zoom,y=((event.clientY-r.top)*canvas.height/r.height-view.y)/view.zoom;
    return tileCellAt(node,m,x,y);
  }
  /** Metadata edits close the old grid transaction before cloning its cells.
   * A rectangle belongs to its original layer and dimensions, never the next.
   */
  function retireStroke() {
    if(!stroke)return;
    stroke.end();stroke=null;strokeNode=null;pointer=null;
  }
  function change(fn) {
    retireStroke();
    const node=map();if(!node)return;const m=copyTilemap(node.tilemap);fn(m);
    state.setTilemap(node,m);render();refresh();
  }
  function resize(m,columns,rows) {
    if(!Number.isInteger(columns)||!Number.isInteger(rows)||columns<1||rows<1||columns>256||rows>256)throw new Error('Map dimensions must be from 1 to 256.');
    for(const l of m.layers)l.cells=Array.from({length:columns*rows},(_,i)=>{const x=i%columns,y=Math.floor(i/columns);return x<m.columns&&y<m.rows?l.cells[y*m.columns+x]:-1;});
    m.columns=columns;m.rows=rows;
  }
  function render() {
    host.replaceChildren();selected=map();el('h3','Tiles');
    el('p','One image tileset per map. Grid origin is its upper left. Select a tilemap, choose a layer and paint in the viewport.');
    if(!selected){el('p','Add a Tilemap from Assets, then select it in the scene tree.');return;}
    const m=selected.tilemap;
    if(!m.layers.some(l=>l.name===layerName))layerName=m.layers[0].name;
    select('Tileset image',[{id:'',name:'Choose an image'},...(state.root.assets??[])],m.assetId,v=>change(m=>{m.assetId=v;}));
    for(const key of ['columns','rows'])field('Tileset grid '+key,m.grid[key],v=>change(m=>{m.grid[key]=v;page=0;}),'number');
    for(const key of ['tileWidth','tileHeight'])field(key==='tileWidth'?'Tile width':'Tile height',m[key],v=>change(m=>{m[key]=v;}),'number');
    field('Map columns',m.columns,v=>change(m=>resize(m,v,m.rows)),'number');
    field('Map rows',m.rows,v=>change(m=>resize(m,m.columns,v)),'number');
    el('p','Source frames divide the image equally. Tile width and height set the uniform destination cell size. Nonnegative indices outside the frame grid draw nothing and are not solid.');
    select('Tile layer',m.layers.map(l=>l.name),layerName,v=>{layerName=v;render();});
    const index=m.layers.findIndex(l=>l.name===layerName),layer=m.layers[index];
    field('Layer name',layer.name,v=>change(m=>{m.layers[index].name=v;layerName=v;}));
    field('Solid layer',layer.solid,v=>change(m=>{m.layers[index].solid=v;}),'checkbox');
    field('Solid tile indices',layer.solidTiles.join(','),v=>change(m=>{m.layers[index].solidTiles=v.trim()?v.split(',').map(s=>Number(s.trim())):[];}));
    el('p','One static rectangle per solid cell. No merging or chunks. Large solid maps create many bodies; sleeping reduces response at rest, not the body count or all pair checks.');
    button('Add tile layer',()=>change(m=>{let n=1;while(m.layers.some(l=>l.name==='Layer '+n))n++;layerName='Layer '+n;m.layers.push({name:layerName,solid:false,solidTiles:[],cells:Array(m.columns*m.rows).fill(-1)});}));
    button('Layer down',()=>{if(index>0)change(m=>{[m.layers[index-1],m.layers[index]]=[m.layers[index],m.layers[index-1]];});});
    button('Layer up',()=>{if(index<m.layers.length-1)change(m=>{[m.layers[index+1],m.layers[index]]=[m.layers[index],m.layers[index+1]];});});
    button('Remove tile layer',()=>{if(m.layers.length>1)change(m=>{m.layers.splice(index,1);});});
    el('h4','Tile palette');const count=m.grid.columns*m.grid.rows,asset=(state.root.assets??[]).find(a=>a.id===m.assetId);
    page=Math.min(page,Math.max(0,Math.ceil(count/64)-1));
    const palette=el('div');palette.setAttribute('aria-label','Tile palette');palette.style.display='flex';palette.style.flexWrap='wrap';
    for(let i=page*64;i<Math.min(count,page*64+64);i++){
      const b=button(String(i),()=>{chosen=i;render();},palette);b.setAttribute('aria-label','Choose tile '+i);b.setAttribute('aria-pressed',String(chosen===i));
      b.style.width='48px';b.style.height='48px';b.style.textShadow='0 1px 3px black';
      if(asset){b.style.backgroundImage='url('+JSON.stringify(asset.dataURL)+')';b.style.backgroundSize=(m.grid.columns*48)+'px '+(m.grid.rows*48)+'px';b.style.backgroundPosition=(-i%m.grid.columns*48)+'px '+(-Math.floor(i/m.grid.columns)*48)+'px';}
    }
    button('Previous tile page',()=>{page=Math.max(0,page-1);render();});button('Next tile page',()=>{page=Math.min(Math.ceil(count/64)-1,page+1);render();});
    field('Chosen tile index',chosen,v=>{if(Number.isSafeInteger(v)&&v>=0){chosen=v;render();}},'number');
    const tools=el('div');for(const t of ['select','brush','erase','rectangle','flood','eyedropper']){const b=button(t,()=>{tool=t;render();},tools);b.setAttribute('aria-pressed',String(tool===t));}
    el('p','A drag is one undo step. Rectangle and flood are one step. Inverse-transform picking follows rotated and scaled maps. A collapsed transform cannot be painted. Flood stops at map edges.');
    el('h4','Tile rule for selected map');let action='setTile',event='worldStart',code='KeyT',x=0,y=0,x2=0,y2=0,value=chosen,variable='';
    select('Tile rule action',['setTile','fillTiles','readTile'],action,v=>{action=v;});select('Tile rule event',['worldStart','key'],event,v=>{event=v;});
    field('Tile rule key',code,v=>{code=v;});field('Tile rule x',x,v=>{x=v;},'number');field('Tile rule y',y,v=>{y=v;},'number');
    field('Tile rule end x',x2,v=>{x2=v;},'number');field('Tile rule end y',y2,v=>{y2=v;},'number');
    field('Tile rule index',value,v=>{value=v;},'number');field('Tile read variable',variable,v=>{variable=v;});
    button('Add tile rule',()=>{
      const then={kind:action,map:selected.id,layer:layerName,x,y,...(action==='readTile'?{variable}:{index:value}),...(action==='fillTiles'?{x2,y2}:{})};
      const when=event==='key'?{kind:'key',code,label:code,mode:'tapped'}:{kind:'worldStart'};
      if(!state.addRule(selected,{when,then}))throw new Error('Tile rule rejected. Check fields and numeric read variable.');refresh();report('Tile rule added.');
    });
  }
  const on=(target,type,fn,options={})=>target.addEventListener(type,fn,{...options,signal});
  on(doc.querySelector('#tab-tiles'),'click',render);
  on(canvas,'pointerdown',event=>{
    if(stroke||!armed()||event.button!==0)return;event.preventDefault();event.stopImmediatePropagation();
    const p=point(event);if(!p){report('No paint: pointer is outside the map or its transform is collapsed.');return;}
    if(tool==='eyedropper'){const value=paintTiles(map(),layerName,tool,p.x,p.y,chosen);if(value>=0)chosen=value;render();return;}
    pointer=event.pointerId;canvas.setPointerCapture(pointer);
    // Keep the inverse on the same node as the stroke, even if selection changes.
    strokeNode=map();stroke=createTileStroke(state,strokeNode,layerName,tool,chosen,{beginGesture,endGesture});stroke.begin(p);
  },{capture:true});
  on(doc,'pointermove',event=>{if(!armed()&&!stroke)return;hover=point(event);if(stroke&&event.pointerId===pointer){event.preventDefault();event.stopImmediatePropagation();stroke.move(hover);}},{capture:true});
  const finish=event=>{if(!stroke||event.pointerId!==pointer)return;event.preventDefault();event.stopImmediatePropagation();// Cancellation carries no trustworthy new cell, only the last admitted one.
    if(event.type==='pointerup')stroke.end(point(event)??undefined);
    retireStroke();refresh();};
  on(doc,'pointerup',finish,{capture:true});on(doc,'pointercancel',finish,{capture:true});
  on(canvas,'lostpointercapture',finish);
  on(globalThis,'blur',retireStroke);
  signal?.addEventListener('abort',retireStroke,{once:true});
  render();
  return {draw(ctx){
    if(selected!==map()&&!stroke)render();if(!armed())return;
    const node=map(),m=node.tilemap,w=matrix(node);if(!w)return;
    ctx.save();ctx.setTransform(view.zoom,0,0,view.zoom,view.x,view.y);ctx.transform(...w);ctx.strokeStyle='#83f6ef';ctx.lineWidth=1/(view.zoom*Math.max(Math.hypot(w[0],w[1]),Math.hypot(w[2],w[3]),1e-6));
    ctx.beginPath();for(let x=0;x<=m.columns;x++){ctx.moveTo(x*m.tileWidth,0);ctx.lineTo(x*m.tileWidth,m.rows*m.tileHeight);}for(let y=0;y<=m.rows;y++){ctx.moveTo(0,y*m.tileHeight);ctx.lineTo(m.columns*m.tileWidth,y*m.tileHeight);}ctx.stroke();
    if(hover){ctx.fillStyle='#83f6ef33';ctx.fillRect(hover.x*m.tileWidth,hover.y*m.tileHeight,m.tileWidth,m.tileHeight);}ctx.restore();
  }};
}
