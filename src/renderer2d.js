/**
 * gKILN walking skeleton, pre-canon. The founding scene model ruling
 * may reshape or replace this module. Nothing here is canon.
 * Build a camera-less Canvas 2D renderer using canvas pixels as coordinates.
 * Shapes are centered: {kind:'rect', w, h, color} or {kind:'circle', r, color}.
 * @param {HTMLCanvasElement} canvas Drawing surface.
 * @returns {{draw:Function}} Draws a node and its children in insertion order.
 */
export function createRenderer2D(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable');

  function drawNode(node) {
    const { position, rotation, scale } = node.transform;
    const shape = node.shape;
    // Save and restore so a node's local canvas state cannot leak to siblings.
    ctx.save();
    // Canvas postmultiplies these calls: vertices scale about local zero,
    // rotate around that same pivot, then translate into parent space.
    // Children inherit the composed transform; siblings start from the parent.
    ctx.translate(position.x, position.y);
    ctx.rotate(rotation.z);
    ctx.scale(scale.x, scale.y);
    if (shape) {
      ctx.fillStyle = shape.color;
      if (shape.kind === 'rect') {
        ctx.fillRect(-shape.w / 2, -shape.h / 2, shape.w, shape.h);
      } else if (shape.kind === 'circle') {
        // Paths aren't saved with canvas state; start a fresh one each time.
        ctx.beginPath();
        ctx.arc(0, 0, shape.r, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    for (const child of node.children) drawNode(child);
    ctx.restore();
  }

  return {
    draw(root) {
      // Clear in canvas coordinates before applying any node transforms.
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawNode(root);
    },
  };
}
