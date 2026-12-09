import { Transform } from './transform.js';

/**
 * gKILN walking skeleton, pre-canon. The founding scene model ruling
 * may reshape or replace this module. Nothing here is canon.
 * Minimal named node with an ordered list of children.
 */
export class Node {
  /** @param {string} [name] Human-readable label. */
  constructor(name = '') {
    this.name = name;
    this.transform = new Transform();
    this.children = [];
  }

  /** @param {Node} child Node to append; callers keep the tree acyclic. */
  addChild(child) {
    // Store only the downward relationship: reparenting semantics are open.
    this.children.push(child);
  }

  /** @param {number} dt Elapsed time in seconds. */
  update(dt) {
    // Insertion order gives each child a predictable turn.
    for (const child of this.children) child.update(dt);
  }
}

/**
 * Move an attached node to a new parent without changing its world origin.
 * @param {Node} root Scene container; its transform participates in rendering.
 * @param {string} nodeId ID of the node to move.
 * @param {string|null} parentId Destination ID, or null for the scene root.
 * @returns {{changed:boolean, reason:string}} Result; rejection leaves the tree untouched.
 */
export function reparentNode(root, nodeId, parentId) {
  const rows = new Map();
  const byId = new Map();
  function visit(node, parent, [a, b, c, d, x, y]) {
    const { position: p, rotation, scale } = node.transform;
    const u = Math.cos(rotation.z), v = Math.sin(rotation.z);
    // Compose scale, rotation and translation in the renderer's order.
    const world = [(a*u+c*v)*scale.x, (b*u+d*v)*scale.x,
      (c*u-a*v)*scale.y, (d*u-b*v)*scale.y, a*p.x+c*p.y+x, b*p.x+d*p.y+y];
    rows.set(node, { parent, world });
    if (parent && typeof node.id === 'string') byId.set(node.id, node);
    for (const child of node.children) visit(child, node, world);
  }
  visit(root, null, [1, 0, 0, 1, 0, 0]);
  const node = byId.get(nodeId);
  const destination = parentId === null ? root : byId.get(parentId);
  const unchanged = reason => ({ changed: false, reason });
  if (!node || !destination) return unchanged('Node or parent not found.');
  for (let ancestor = destination; ancestor; ancestor = rows.get(ancestor).parent) {
    if (ancestor === node) return unchanged('Cannot parent a node to itself or a descendant.');
  }
  const { parent, world } = rows.get(node);
  if (parent === destination) return unchanged('Node already has that parent.');
  const [a, b, c, d, x, y] = rows.get(destination).world;
  const det = a*d-b*c;
  if (!det) return unchanged('Cannot parent to a collapsed transform.');
  const dx = world[4]-x, dy = world[5]-y;
  const lx = (d*dx-c*dy)/det, ly = (a*dy-b*dx)/det;
  if (![lx, ly].every(Number.isFinite)) return unchanged('Destination position is not finite.');
  // Only mutate after all validation and coordinate conversion have succeeded.
  parent.children.splice(parent.children.indexOf(node), 1);
  destination.addChild(node);
  Object.assign(node.transform.position, { x: lx, y: ly });
  return { changed: true, reason: '' };
}
