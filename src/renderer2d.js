import { drawTilemap } from './tilemap.js';
import { frameRect } from './animation.js';
import { drawText, drawUI } from './text-ui.js';
import { drawingSurface } from './drawing.js';
import { interpolateText } from './variables.js';
import { advanceCamera, cameraView, playCameraSession, readPlaySettings, updateCamera, runtimeCameraView } from './play-camera.js';
import { playCameraView, composeWorldTransform } from './transform.js';

/**
 * gKILN walking skeleton, pre-canon. The founding scene model ruling
 * may reshape or replace this module. Nothing here is canon.
 * Build a Canvas 2D renderer using canvas pixels as coordinates.
 * Text uses a centered single-line template resolved fresh on each draw.
 * Shapes are centered: {kind:'rect', w, h, color} or {kind:'circle', r, color}.
 * @param {HTMLCanvasElement} canvas Drawing surface.
 * @returns {{draw:Function}} Draws a node and its children in insertion order.
import { frameRect } from './animation.js';
import { drawText, drawUI } from './text-ui.js';
import { drawingSurface } from './drawing.js';
import { interpolateText } from './variables.js';
import { advanceCamera, cameraView, playCameraSession, readPlaySettings, updateCamera, runtimeCameraView } from './play-camera.js';
import { playCameraView, composeWorldTransform, projectWorldTransform, worldTransformAffine } from './transform.js';

/**
 * gKILN walking skeleton, pre-canon. The founding scene model ruling
 * may reshape or replace this module. Nothing here is canon.
 * Build a Canvas 2D renderer using canvas pixels as coordinates.
 * Text uses a centered single-line template resolved fresh on each draw.
 * Shapes are centered: {kind:'rect', w, h, color} or {kind:'circle', r, color}.
 * @param {HTMLCanvasElement} canvas Drawing surface.
 * @returns {{draw:Function}} Draws a node and its children in insertion order.
 */
export function createRenderer2D(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable');

  // Decoded browser objects are a render cache, never project data.
  const images = new Map();
  function drawNode(node, assets, root, parent = [1, 0, 0, 1, 0, 0], zoom = 1, view, single = false) {
    const shape = node.shape;
    // Save and restore so a node's local canvas state cannot leak to siblings.
    ctx.save();
    // Canvas postmultiplies these calls: vertices scale about local zero,
    // rotate around that same pivot, then translate into parent space.
    // Children inherit the composed transform; siblings start from the parent.
    const pitched = (view?.pitch ?? 0) !== 0;
    const canonical = composeWorldTransform(parent, node.transform, pitched ? undefined : ctx);
    const world = projectWorldTransform(canonical, view?.pitch ?? 0);
    if (pitched) {
      // Set the complete projected world matrix once. Projection does not
      // commute with hierarchy composition, so never project each ancestor.
      const z = view.zoom ?? 1;
      ctx.setTransform(world[0]*z,world[1]*z,world[2]*z,world[3]*z,
        world[4]*z+(view.x ?? 0),world[5]*z+(view.y ?? 0));
    }
    const asset = assets.get(node.kind === 'tilemap' ? node.tilemap.assetId : node.assetId);
    const source = asset?.dataURL;
    const live = asset && drawingSurface(asset);
    let image = images.get(source);
    if (source && !image && !live) {
      image = canvas.ownerDocument.createElement('img');
      image.src = source;
      images.set(source, image);
    }
    if (node.kind === 'tilemap') {
      if (live || (image?.complete && image.naturalWidth && image.naturalHeight)) drawTilemap(ctx,node,live ?? image,live?.width ?? image.naturalWidth,live?.height ?? image.naturalHeight,world,view,canvas.width,canvas.height);
    } else if (live || (image?.complete && image.naturalWidth && image.naturalHeight)) {
      const iw = live?.width ?? image.naturalWidth, ih = live?.height ?? image.naturalHeight;
      // Contain within the shape bounds without changing collision geometry.
      const w = shape?.kind === 'rect' ? shape.w : shape?.r * 2 || iw;
      const h = shape?.kind === 'rect' ? shape.h : shape?.r * 2 || ih;
      // Both clip and simple player drive the same row-major source cell.
      const cell = node.sprite ? frameRect(node.sprite,iw,ih) : {x:0,y:0,w:iw,h:ih};
      const fit = Math.min(w/cell.w,h/cell.h), width=cell.w*fit, height=cell.h*fit;
      if (node.sprite) ctx.drawImage(live ?? image,cell.x,cell.y,cell.w,cell.h,-width/2,-height/2,width,height);
      else ctx.drawImage(live ?? image,-width/2,-height/2,width,height);
    } else if (shape) {
      ctx.fillStyle = shape.color;
      if (shape.kind === 'text') {
        drawText(ctx, shape, root, zoom);
      } else if (shape.kind === 'rect') {
        ctx.fillRect(-shape.w / 2, -shape.h / 2, shape.w, shape.h);
      } else if (shape.kind === 'circle') {
        // Paths aren't saved with canvas state; start a fresh one each time.
        ctx.beginPath();
        ctx.arc(0, 0, shape.r, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    if (!single) for (const child of node.children) drawNode(child, assets, root, canonical, zoom, view);
    ctx.restore();
  }

  /** Resolve nested target transforms through the existing hard-lock path. */
  function targetPoint(root) {
    const view = playCameraView(root, canvas.width, canvas.height);
    return view ? { x: canvas.width / 2 - view.x, y: canvas.height / 2 - view.y } : null;
  }

  return {
    /** Draw play using the current canvas dimensions, including fullscreen. */
    /** Advance only from the unpaused play update, never from drawing.
     * @param {object} root Disposable world. @param {number} seconds Play step.
     */
    updatePlay(root, seconds) {
      if (root.camera) { updateCamera(root, seconds, canvas.width, canvas.height); return; }
      const camera = playCameraSession(root);
      camera.position = advanceCamera(camera.position, targetPoint(root), seconds,
        readPlaySettings(root).cameraSmoothing);
    },
    /** Draw without advancing time, including while paused. */
    drawPlay(root, beforeUI) {
      if (root.camera) { this.draw(root, runtimeCameraView(root, canvas.width, canvas.height), beforeUI); return; }
      const camera = playCameraSession(root), target = targetPoint(root);
      // Hard lock stays exact even before the first update or after target removal.
      const position = !target || readPlaySettings(root).cameraSmoothing === 0
        ? advanceCamera(camera.position, target, 0, 0) : camera.position;
      this.draw(root, cameraView(position, target, canvas.width, canvas.height, camera.zoom), beforeUI);
    },
    draw(root, view, beforeUI) {
      // Clear in canvas coordinates before applying any node transforms.
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const assets = new Map((root.assets ?? []).map(asset => [asset.id, asset]));
      const sources = new Set([...assets.values()].map(asset => asset.dataURL));
      for (const source of images.keys()) if (!sources.has(source)) images.delete(source);
      // The editor may supply a view; play and other callers use identity.
      ctx.save();
      if (view) ctx.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y);
      try {
        if ((view?.pitch ?? 0) === 0) {
          // Preserve the frozen zero-pitch traversal and Canvas arithmetic.
          drawNode(root, assets, root, [1,0,0,1,0,0], view?.zoom ?? 1, view);
        } else {
          const entries = [], s = Math.sin(view.pitch), c = Math.cos(view.pitch);
          if (!Number.isFinite(view.pitch)) throw new TypeError('View pitch must be finite.');
          const visit = (node,parent) => {
            const world = composeWorldTransform(parent,node.transform), m = worldTransformAffine(world);
            entries.push({node,parent,depth:c*m[7]+s*m[11],order:entries.length});
            for (const child of node.children) visit(child,world);
          };
          visit(root,[1,0,0,1,0,0]);
          // Painter order is world view-depth, then stable authored traversal.
          // UI still draws in the final screen-space pass after every world node.
          entries.sort((a,b)=>a.depth-b.depth || a.order-b.order);
          for (const {node,parent} of entries) drawNode(node,assets,root,parent,view.zoom ?? 1,view,true);
        }
      } finally { ctx.restore(); }
      // Optional diagnostics run below UI, never above a creator button or label.
      beforeUI?.(ctx);
      // UI is the last pass, with canvas coordinates restored.
      drawUI(ctx, root, canvas.width, canvas.height);
    },
  };
}
