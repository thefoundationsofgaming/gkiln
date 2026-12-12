import { Node } from './node.js';
import { copySprite, frameRect } from './animation.js';

/**
 * Tilemap primitives. One image, one uniform frame grid, ordered named layers.
 * Local origin is the upper left grid corner. Empty is -1, never a missing slot.
 * Runtime colliders live in a WeakMap, outside the authored tree and codec.
 * Limits bound allocation, not a promise about physics throughput: at most
 * 256 by 256 cells and 16 layers. Each solid cell is one unmerged static box.
 * No chunks, tile events, genre semantics or automatic neighbor rules exist.
 */
export const EMPTY_TILE = -1;
export const TILE_ACTIONS = Object.freeze(['setTile','fillTiles','readTile']);
const caches = new WeakMap();
const integer = (v,min=0) => Number.isSafeInteger(v) && v >= min;
const positive = v => Number.isFinite(v) && v > 0;

/** Validate and detach all authorable data before replacing it atomically.
 * Frame columns/rows reuse the sprite grid contract. Out-of-grid nonnegative
 * indices are retained losslessly but draw nothing and never become solid.
 * @param {object} data Complete map, not a patch. @returns {object} Detached map.
 */
export function copyTilemap(data) {
  if (!data || typeof data.assetId !== 'string' || !integer(data.columns,1) || data.columns > 256
      || !integer(data.rows,1) || data.rows > 256 || !positive(data.tileWidth) || !positive(data.tileHeight)
      || !Array.isArray(data.layers) || !data.layers.length || data.layers.length > 16) throw new TypeError('Invalid tilemap dimensions or layers.');
  const grid = copySprite({columns:data.grid?.columns,rows:data.grid?.rows,frame:0,fps:0,loop:false,playing:false});
  const names = new Set();
  const layers = data.layers.map(layer => {
    if (!layer || typeof layer.name !== 'string' || !layer.name.trim() || names.has(layer.name)
        || typeof layer.solid !== 'boolean' || !Array.isArray(layer.solidTiles) || !layer.solidTiles.every(v=>integer(v))
        || !Array.isArray(layer.cells) || layer.cells.length !== data.columns*data.rows
        || !layer.cells.every(v=>integer(v,-1))) throw new TypeError('Invalid tilemap layer.');
    names.add(layer.name);
    return {name:layer.name,solid:layer.solid,solidTiles:[...new Set(layer.solidTiles)],cells:[...layer.cells]};
  });
  return {assetId:data.assetId,grid:{columns:grid.columns,rows:grid.rows},tileWidth:data.tileWidth,tileHeight:data.tileHeight,columns:data.columns,rows:data.rows,layers};
}
/** Create an empty map through the same API used by scene Add. */
export function createTilemap(name='Tilemap', config={}) {
  const node=new Node(name);
  setTilemap(node,{assetId:'',grid:{columns:1,rows:1},tileWidth:32,tileHeight:32,columns:16,rows:12,
    layers:[{name:'Ground',solid:false,solidTiles:[],cells:Array(192).fill(-1)}],...config});
  return node;
}
/** Replace map config including tileset, grid, dimensions, layer names/order,
 * solidity, solid indices and every cell. Invalid data leaves the old map alone.
 */
export function setTilemap(node,data) {
  const map=copyTilemap(data);
  node.kind='tilemap'; node.tilemap=map; caches.delete(node);
  tilemapColliders(node);
  return true;
}
function cell(node,name,x,y) {
  const m=node?.tilemap;
  if (node?.kind !== 'tilemap' || !m || !integer(x) || !integer(y) || x >= m.columns || y >= m.rows) return null;
  const layer=m.layers.find(l=>l.name===name);
  return layer ? {m,layer,index:y*m.columns+x} : null;
}
/** Read index or -1; undefined means missing map/layer or out of bounds. */
export function getTile(node,layer,x,y) { return cell(node,layer,x,y)?.layer.cells[y*node.tilemap.columns+x]; }
/** Write one cell. Invalid coordinates or negative indices other than empty fail.
 * Rebuild deterministically at the accepted mutation boundary, never in render.
 */
export function setTile(node,layer,x,y,index) {
  const c=cell(node,layer,x,y);
  if (!c || !integer(index,-1)) return false;
  c.layer.cells[c.index]=index; caches.delete(node); tilemapColliders(node); return true;
}
/** Inclusive rectangle. Both corners must be in bounds, no partial writes. */
export function fillTiles(node,layer,x,y,x2,y2,index) {
  if (!cell(node,layer,x,y) || !cell(node,layer,x2,y2) || !integer(index,-1)) return false;
  const m=node.tilemap,l=m.layers.find(l=>l.name===layer);
  for(let yy=Math.min(y,y2);yy<=Math.max(y,y2);yy++) for(let xx=Math.min(x,x2);xx<=Math.max(x,x2);xx++) l.cells[yy*m.columns+xx]=index;
  caches.delete(node);tilemapColliders(node);return true;
}
/** Bounded four-neighbor flood, iterative so large maps cannot exhaust stack. */
export function floodTiles(node,layer,x,y,index) {
  const c=cell(node,layer,x,y);
  if(!c || !integer(index,-1)) return false;
  const old=c.layer.cells[c.index]; if(old===index) return true;
  const stack=[c.index],{columns,rows}=c.m,a=c.layer.cells;
  a[c.index]=index;
  while(stack.length) {
    const i=stack.pop(),xx=i%columns,yy=Math.floor(i/columns);
    for(const j of [xx>0?i-1:-1,xx+1<columns?i+1:-1,yy>0?i-columns:-1,yy+1<rows?i+columns:-1]) {
      if(j>=0 && a[j]===old) {a[j]=index;stack.push(j);}
    }
  }
  caches.delete(node);tilemapColliders(node);return true;
}
/** Shared tool effects for scripts and the viewport. Eyedropper is read only. */
export function paintTiles(node,layer,tool,x,y,index,x2=x,y2=y) {
  if(tool==='eyedropper') return getTile(node,layer,x,y);
  if(tool==='rectangle') return fillTiles(node,layer,x,y,x2,y2,index);
  if(tool==='flood') return floodTiles(node,layer,x,y,index);
  return tool==='brush' || tool==='erase' ? setTile(node,layer,x,y,tool==='erase'?-1:index) : false;
}
/** Stable row-major, layer-major static bodies. No physics behavior means
 * infinite inverse-mass weight, exactly like an existing static rectangle.
 * Node/ancestor translation, rotation and scale are composed by collision.
 * Call setTilemap after direct data edits; all public mutation APIs do this.
 */
export function tilemapColliders(node) {
  if(node?.kind!=='tilemap' || !node.tilemap) return [];
  if(caches.has(node)) return caches.get(node);
  const m=node.tilemap,result=[],count=m.grid.columns*m.grid.rows;
  for(const layer of m.layers) if(layer.solid) {
    const solid=new Set(layer.solidTiles);
    layer.cells.forEach((tile,i)=>{
      if(tile<0 || tile>=count || !solid.has(tile)) return;
      const body=new Node(node.name+' / '+layer.name+' / '+i);
      body.shape={kind:'rect',w:m.tileWidth,h:m.tileHeight,color:'#ffffff'};
      body.transform.position.x=(i%m.columns+0.5)*m.tileWidth;
      // Cell rows are raster-down. Only their authored collider placement is XZ.
      body.transform.position.z=-(Math.floor(i/m.columns)+0.5)*m.tileHeight;
      result.push(body);
    });
  }
  caches.set(node,result);return result;
}
/** Invert the FULL projected affine matrix into asset-local raster cell XY. Collapsed/nonfinite matrices cannot
 * pick a unique cell; return null and let the editor explain no painting.
 */
export function tileCellAt(node,matrix,x,y) {
  const [a,b,c,d,tx,ty]=matrix,det=a*d-b*c;
  if(!Number.isFinite(det) || Math.abs(det)<1e-12) return null;
  const xx=(d*(x-tx)-c*(y-ty))/det,yy=(a*(y-ty)-b*(x-tx))/det;
  const cx=Math.floor(xx/node.tilemap.tileWidth),cy=Math.floor(yy/node.tilemap.tileHeight);
  return cell(node,node.tilemap.layers[0].name,cx,cy) ? {x:cx,y:cy} : null;
}
/** Conservative local range from inverse camera corners, then exact quad/box
 * separating axes per candidate. Rotation, reflections and shear stay honest.
 * Simulation never calls this function. Out-of-grid indices draw nothing.
 */
export function visibleTiles(node,matrix,view,width,height) {
  const m=node.tilemap;if(!m) return [];
  const [a,b,c,d,tx,ty]=matrix,det=a*d-b*c,z=view?.zoom??1,vx=view?.x??0,vy=view?.y??0;
  if(!det || !Number.isFinite(det) || !(z>0)) return [];
  const points=[[0,0],[width,0],[width,height],[0,height]].map(([x,y])=>{
    const dx=(x-vx)/z-tx,dy=(y-vy)/z-ty;
    return [(d*dx-c*dy)/det,(a*dy-b*dx)/det];
  });
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const x0=Math.max(0,Math.floor(Math.min(...xs)/m.tileWidth)),x1=Math.min(m.columns-1,Math.ceil(Math.max(...xs)/m.tileWidth)-1);
  const y0=Math.max(0,Math.floor(Math.min(...ys)/m.tileHeight)),y1=Math.min(m.rows-1,Math.ceil(Math.max(...ys)/m.tileHeight)-1);
  const axes=[[1,0],[0,1],...points.map((p,i)=>{const q=points[(i+1)%4];return [p[1]-q[1],q[0]-p[0]];})];
  const result=[];
  for(const layer of m.layers) for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) {
    const index=layer.cells[y*m.columns+x];if(index<0 || index>=m.grid.columns*m.grid.rows) continue;
    const left=x*m.tileWidth,top=y*m.tileHeight,box=[[left,top],[left+m.tileWidth,top],[left+m.tileWidth,top+m.tileHeight],[left,top+m.tileHeight]];
    if(axes.some(([u,v])=>{const p=points.map(([x,y])=>u*x+v*y),q=box.map(([x,y])=>u*x+v*y);return Math.max(...p)<=Math.min(...q) || Math.max(...q)<=Math.min(...p);})) continue;
    result.push({layer:layer.name,index,x,y});
  }
  return result;
}
/** Render asset-local raster rows through the canonical projected node matrix.
 * Cell indices, camera pixels and source atlas rectangles are not world vectors. */
export function drawTilemap(ctx,node,image,iw,ih,matrix,view,width,height) {
  const m=node.tilemap;
  for(const tile of visibleTiles(node,matrix,view,width,height)) {
    const r=frameRect({...m.grid,frame:tile.index,fps:0,loop:false,playing:false},iw,ih);
    ctx.drawImage(image,r.x,r.y,r.w,r.h,tile.x*m.tileWidth,tile.y*m.tileHeight,m.tileWidth,m.tileHeight);
  }
}
/** Rule envelope uses explicit map identity and literal named layer. Read stores
 * a number variable. Bad targets/layers/cells fail once without retry or events.
 */
export function copyTileAction(a) {
  if(!TILE_ACTIONS.includes(a?.kind) || typeof a.map!=='string' || typeof a.layer!=='string' || !integer(a.x) || !integer(a.y)
      || (a.kind==='readTile' ? typeof a.variable!=='string' : !integer(a.index,-1))
      || (a.kind==='fillTiles' && (!integer(a.x2) || !integer(a.y2)))) throw new TypeError('Invalid tile action.');
  return {kind:a.kind,map:a.map,layer:a.layer,x:a.x,y:a.y,...(a.kind==='readTile'?{variable:a.variable}:{index:a.index}),...(a.kind==='fillTiles'?{x2:a.x2,y2:a.y2}:{})};
}
/** Execute against a live tree without adding state to authored configuration. */
export function executeTileAction(root,action,writeVariable) {
  try {
    const a=copyTileAction(action);let node;
    const visit=n=>{if(n.id===a.map) node=n;for(const c of n.children) visit(c);};visit(root);
    if(a.kind==='readTile') {const value=getTile(node,a.layer,a.x,a.y);return value!==undefined && !!writeVariable?.(a.variable,value);}
    return a.kind==='setTile'?setTile(node,a.layer,a.x,a.y,a.index):fillTiles(node,a.layer,a.x,a.y,a.x2,a.y2,a.index);
  } catch {return false;}
}
