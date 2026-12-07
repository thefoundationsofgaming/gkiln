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
