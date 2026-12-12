import { stringifyProjectData } from './project-json.js';
import { rememberAssetSnapshot } from './asset-history.js';
/**
 * Retained drawing records and session-local authoring transactions.
 * Legacy PNGs are read as one bitmap-backed layer without editing the asset.
 * Every mutation is atomic, detached from the workspace until published, and
 * shares the same history whether samples came from a panel or a scene node.
 */
import { composeWorldTransform } from './transform.js';
const clone = value => JSON.parse(stringifyProjectData(value));
export const BRUSH_HISTORY_LIMIT = 100;
const surfaces = new WeakMap();

/** Return detached editable data; absent drawing data never rewrites old files. */
export function readDrawing(asset, width = 128, height = width) {
  return asset?.drawing ? clone(asset.drawing) : { width, height,
    layers: [{ name: 'Layer 1', visible: true, strokes: [],
      ...(asset?.dataURL ? { bitmap: asset.dataURL } : {}) }] };
}

/** Reject malformed retained data before a project or edit can accept it. */
export function validateDrawing(d) {
  const point = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  if (!d || ![d.width, d.height].every(n => Number.isInteger(n) && n > 0 && n <= 512)
      || !Array.isArray(d.layers) || !d.layers.length) throw new Error('Invalid drawing dimensions or layers.');
  for (const l of d.layers) {
    if (!l || typeof l.name !== 'string' || !l.name.trim() || typeof l.visible !== 'boolean'
        || !Array.isArray(l.strokes) || (l.bitmap !== undefined &&
          !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(l.bitmap))) throw new Error('Invalid drawing layer.');
    for (const s of l.strokes) {
      if (!s || !['Brush', 'Eraser', 'Rectangle', 'Ellipse', 'Line', 'Fill', 'Clear'].includes(s.tool)
          || typeof s.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(s.color)
          || !Number.isFinite(s.width) || s.width <= 0 || s.width > 64
          || !Array.isArray(s.points) || !s.points.length || !s.points.every(point)) throw new Error('Invalid drawing stroke.');
    }
  }
  return true;
}

/**
 * Start a fresh brush session. Mutations snapshot records, not bitmap buffers.
 * Positional moves use a destination gap in the original ordered list, so a
 * forward move subtracts one after removal, matching rule drag authoring.
 * @param {object} drawing Editable data from readDrawing.
 * @param {Function} changed Receives a detached drawing after each edit or undo.
 */
export function createBrushSession(drawing, changed = () => {}) {
  validateDrawing(drawing);
  let data = clone(drawing), past = [], future = [], active = 0, closed = false;
  const notify = () => changed(clone(data));
  const edit = fn => {
    if (closed) throw new Error('Painting session ended.');
    const before = stringifyProjectData(data), next = clone(data);
    fn(next); validateDrawing(next);
    if (before === stringifyProjectData(next)) return false;
    past.push(before); if (past.length > BRUSH_HISTORY_LIMIT) past.shift();
    future = []; data = next; active = Math.min(active, data.layers.length - 1); notify(); return true;
  };
  const layer = (d, i) => {
    if (!Number.isInteger(i) || !d.layers[i]) throw new Error('Choose a layer.');
    return d.layers[i];
  };
  const api = {
    get drawing() { return clone(data); },
    get activeLayer() { return active; },
    get canUndo() { return past.length > 0 && !closed; },
    get canRedo() { return future.length > 0 && !closed; },
    get length() { return past.length; },
    selectLayer(i) { layer(data, i); active = i; },
    addLayer(name = 'Layer ' + (data.layers.length + 1)) {
      const result = edit(d => d.layers.push({ name, visible: true, strokes: [] }));
      active = data.layers.length - 1; return result;
    },
    removeLayer(i = active) {
      layer(data, i); if (data.layers.length === 1) return false;
      return edit(d => d.layers.splice(i, 1));
    },
    renameLayer(i, name) { return edit(d => { layer(d, i).name = name; }); },
    setLayerVisible(i, visible) { return edit(d => { layer(d, i).visible = visible; }); },
    moveLayer(from, gap) {
      layer(data, from);
      if (!Number.isInteger(gap) || gap < 0 || gap > data.layers.length) throw new Error('Invalid layer position.');
      const to = gap > from ? gap - 1 : gap;
      const result = edit(d => { const [l] = d.layers.splice(from, 1); d.layers.splice(to, 0, l); });
      if (result) active = to; return result;
    },
    stroke(record, i = active) { return edit(d => { layer(d, i).strokes.push(clone(record)); }); },
    undo() {
      if (!api.canUndo) return false;
      future.push(stringifyProjectData(data)); data = JSON.parse(past.pop());
      active = Math.min(active, data.layers.length - 1); notify(); return true;
    },
    redo() {
      if (!api.canRedo) return false;
      past.push(stringifyProjectData(data)); data = JSON.parse(future.pop());
      active = Math.min(active, data.layers.length - 1); notify(); return true;
    },
    end() { closed = true; past = []; future = []; return clone(data); },
  };
  return api;
}

/** Draw one retained stroke. Erasing is isolated to its layer by renderDrawing. */
export function renderStroke(ctx, s) {
  const a = s.points[0], b = s.points.at(-1);
  ctx.save(); ctx.globalCompositeOperation = s.tool === 'Eraser' ? 'destination-out' : 'source-over';
  ctx.fillStyle = ctx.strokeStyle = s.color; ctx.lineWidth = s.width;
  ctx.lineCap = ctx.lineJoin = 'round';
  if (s.tool === 'Clear') ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  else if (s.tool === 'Fill') {
    ctx.globalCompositeOperation = 'destination-over'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  } else if (s.tool === 'Rectangle') ctx.fillRect(Math.min(a.x,b.x), Math.min(a.y,b.y), Math.abs(b.x-a.x), Math.abs(b.y-a.y));
  else if (s.tool === 'Ellipse') {
    ctx.beginPath(); ctx.ellipse((a.x+b.x)/2, (a.y+b.y)/2, Math.abs(b.x-a.x)/2, Math.abs(b.y-a.y)/2, 0, 0, Math.PI*2); ctx.fill();
  } else {
    ctx.beginPath(); ctx.moveTo(a.x,a.y);
    for (const p of (s.tool === 'Line' ? [b] : s.points.slice(1))) ctx.lineTo(p.x,p.y);
    ctx.stroke();
    if (s.points.length === 1) { ctx.beginPath(); ctx.arc(a.x,a.y,s.width/2,0,Math.PI*2); ctx.fill(); }
  }
  ctx.restore();
}

/**
 * Composite bottom to top using an isolated surface per layer, so erasing one
 * layer never punches through another. The returned records are deterministic
 * render-order evidence. Bitmap decoding is supplied by the browser caller.
 */
export function renderDrawing(ctx, drawing, makeCanvas, bitmaps = new Map()) {
  ctx.clearRect(0, 0, drawing.width, drawing.height);
  const records = [];
  drawing.layers.forEach((l, index) => {
    if (!l.visible) return;
    const surface = makeCanvas(drawing.width, drawing.height), ink = surface.getContext('2d');
    if (l.bitmap && bitmaps.has(l.bitmap)) ink.drawImage(bitmaps.get(l.bitmap), 0, 0, drawing.width, drawing.height);
    l.strokes.forEach((s, stroke) => { renderStroke(ink,s); records.push({ layer: index, stroke, tool: s.tool }); });
    ctx.drawImage(surface, 0, 0);
  });
  return records;
}

/** Keep live browser surfaces outside portable project data. */
export function drawingSurface(asset) { return surfaces.get(asset); }

/** Invalidate browser-only pixels after a catalog replacement or restore.
 * @param {object} asset Stable catalog record. Portable content is untouched.
 */
export function clearDrawingSurface(asset) { surfaces.delete(asset); }

/**
 * Publish completed retained content through the bounded snapshot seam.
 * Preview samples update only the browser surface, never portable content or
 * historical snapshots. Repainting identical committed content adds no entry.
 * @param {object} asset Stable catalog record. @param {object} drawing Layers.
 * @param {object} canvas Encoded composite. @param {object} options Preview flag.
 * @returns {object} Detached current catalog record.
 */
export function publishDrawing(asset, drawing, canvas, { preview = false } = {}) {
  validateDrawing(drawing);
  const dataURL = canvas.toDataURL('image/png');
  if (!preview && (asset.dataURL !== dataURL || stringifyProjectData(asset.drawing) !== stringifyProjectData(drawing))) {
    rememberAssetSnapshot(asset);
    asset.drawing = clone(drawing); asset.dataURL = dataURL;
  }
  // A later panel draft must not mutate the saved scene surface by aliasing it.
  let surface = canvas;
  if (canvas.ownerDocument) {
    surface = canvas.ownerDocument.createElement('canvas');
    surface.width = canvas.width; surface.height = canvas.height;
    surface.getContext('2d').drawImage(canvas,0,0);
  }
  surfaces.set(asset,surface);
  return clone(asset);
}

/** Compose all ancestors, including root, through the renderer's own seam. */
export function drawingWorldMatrix(root, target) {
  function visit(node, parent) {
    const matrix = composeWorldTransform(parent, node.transform);
    if (node === target) return matrix;
    for (const child of node.children) { const found = visit(child,matrix); if (found) return found; }
    return null;
  }
  return visit(root,[1,0,0,1,0,0]);
}

/**
 * Map backing screen pixels through camera, inverse composed node transform,
 * then the renderer's centered contain fit into original drawing pixels.
 * Singular transforms cannot be painted. Points outside the asset return null.
 */
export function sceneDrawingPoint(view, matrix, shape, drawing, screen) {
  if (!matrix || !Number.isFinite(view.zoom) || view.zoom <= 0) return null;
  const [a,b,c,d,e,f] = matrix, det = a*d-b*c;
  if (Math.abs(det) < 1e-12) return null;
  const wx = (screen.x-view.x)/view.zoom-e, wy = (screen.y-view.y)/view.zoom-f;
  const x = (d*wx-c*wy)/det, y = (a*wy-b*wx)/det;
  const w = shape?.kind === 'rect' ? shape.w : shape?.r*2 || drawing.width;
  const h = shape?.kind === 'rect' ? shape.h : shape?.r*2 || drawing.height;
  const fit = Math.min(w/drawing.width,h/drawing.height);
  if (!(fit > 0)) return null;
  const point = { x: x/fit+drawing.width/2, y: y/fit+drawing.height/2 };
  return point.x >= 0 && point.y >= 0 && point.x <= drawing.width && point.y <= drawing.height ? point : null;
}
