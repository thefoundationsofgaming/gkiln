/**
 * Apply attached when and then rules to a disposable play tree only.
 * Nodes and their rules run in tree and array order against the same touch snapshot.
 * @param {object} world Root of the play copy.
 * @param {Array<[object, object]>} pairs Touch pairs collected this frame.
 * @param {boolean} firstFrame True only on the first frame of play.
 * @param {{held: Set<string>, taps: string[]}} [keys] Shared keyboard snapshot for this frame.
 */
export function runRules(world, pairs, firstFrame, keys) {
  const touches = new Map();
  for (const [a, b] of pairs) {
    if (!touches.has(a)) touches.set(a, []);
    if (!touches.has(b)) touches.set(b, []);
    touches.get(a).push(b);
    touches.get(b).push(a);
  }
  // Keep distinct presses queued between frames, even for the same key.
  const taps = new Map();
  for (const code of keys?.taps ?? []) taps.set(code, (taps.get(code) ?? 0) + 1);
  const destroyed = new Set();
  function visit(node) {
    for (const { when, then } of node.rules ?? []) {
      const matches = when.kind === 'worldStart' ? firstFrame : when.kind === 'touch'
        && touches.get(node)?.some(other => when.target === 'anything' || other.id === when.target);
      // Read the snapshot without consuming it so matching sibling rules also fire.
      const count = when.kind === 'key' && when.code ? (when.mode === 'held'
        ? Number(keys?.held.has(when.code) ?? false) : taps.get(when.code) ?? 0) : Number(Boolean(matches));
      for (let i = 0; i < count; i++) {
        if (then.kind === 'destroy') {
          // Mark now and sweep after traversal so no sibling is skipped.
          if (node !== world) destroyed.add(node);
        } else if (then.kind === 'changeColor') {
          if (node.shape) node.shape.color = then.color;
        } else {
          const movers = Object.values(node.behaviors ?? {}).filter(b => b.kind === 'drift' || b.kind === 'bounce');
          if (then.kind === 'push') {
            // Apply one impulse, not one per behavior, because movement sums them.
            node.behaviors ??= {};
            const mover = movers[0] ?? (node.behaviors.drift = { kind: 'drift', vx: 0, vy: 0 });
            mover.vx += then.vx;
            mover.vy += then.vy;
          } else for (const mover of movers) {
            if (then.kind === 'stop') mover.vx = mover.vy = 0;
            if (then.kind === 'reverse') { mover.vx = -mover.vx; mover.vy = -mover.vy; }
          }
        }
      }
    }
    for (const child of node.children) visit(child);
  }
  function sweep(parent) {
    for (let i = parent.children.length - 1; i >= 0; i--) {
      const child = parent.children[i];
      if (destroyed.has(child)) parent.children.splice(i, 1);
      else sweep(child);
    }
  }
  visit(world);
  if (destroyed.size) sweep(world);
}
