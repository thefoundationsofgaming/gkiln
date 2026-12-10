/**
 * Collision membership and mutual permission for every collider, including walls.
 * Optional plain data keeps legacy snapshots unchanged. Unknown names survive
 * editing and export but fail closed at pair admission. Parts inherit the body.
 * All mutators validate before writing so inspector and code share one contract.
 */
export const DEFAULT_LAYER = 'Default';
const nameOK = value => typeof value === 'string' && value.trim() === value && value.length > 0;

/** Return a detached ordered layer list. Default is permanent and always first. */
export function copyCollisionLayers(value) {
  if (value === undefined) return [DEFAULT_LAYER];
  if (!Array.isArray(value) || value.some(name => !nameOK(name)) || new Set(value).size !== value.length) {
    throw new TypeError('Collision layers require unique nonempty names.');
  }
  return [DEFAULT_LAYER, ...value.filter(name => name !== DEFAULT_LAYER)];
}

/** Copy only authored body fields. Unknown names are valid portable data. */
export function copyCollisionFilter(body) {
  const { collisionLayer, collidesWithLayers } = body;
  if (collisionLayer !== undefined && !nameOK(collisionLayer)) throw new TypeError('Invalid collision layer.');
  if (collidesWithLayers !== undefined && (!Array.isArray(collidesWithLayers)
      || collidesWithLayers.some(name => !nameOK(name)) || new Set(collidesWithLayers).size !== collidesWithLayers.length)) {
    throw new TypeError('Collision permissions require unique layer names.');
  }
  return { ...(collisionLayer !== undefined && {collisionLayer}),
    ...(collidesWithLayers !== undefined && {collidesWithLayers:[...collidesWithLayers]}) };
}

/** Compile once per pass, before any pair geometry. Unknown lists fail closed. */
export function collisionAdmission(world) {
  const known = new Set(copyCollisionLayers(world.collisionLayers));
  const cache = new Map();
  const read = node => {
    if (!cache.has(node)) {
      const layer = node.collisionLayer ?? DEFAULT_LAYER, list = node.collidesWithLayers ?? [];
      cache.set(node,{layer,list,valid:known.has(layer) && list.every(name => known.has(name))});
    }
    return cache.get(node);
  };
  return (a,b) => {
    const x = read(a), y = read(b);
    return x.valid && y.valid && (!x.list.length || x.list.includes(y.layer))
      && (!y.list.length || y.list.includes(x.layer));
  };
}

/** Include captured spawn templates when repairing project references. */
function walk(root, visit) {
  const seen = new Set();
  const scan = value => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value.children)) visit(value);
    for (const child of Object.values(value)) scan(child);
  };
  scan(root);
}

/** List warnings without discarding unknown names on import or export. */
export function collisionLayerWarnings(world) {
  const known = new Set(copyCollisionLayers(world.collisionLayers)), warnings = [];
  walk(world,node => {
    const names = [node.collisionLayer ?? DEFAULT_LAYER,...(node.collidesWithLayers ?? [])];
    for (const name of names) if (!known.has(name)) warnings.push((node.name || 'Body')+': unknown collision layer '+name);
  });
  return warnings;
}

/** Add one project layer atomically. @returns {boolean} Accepted mutation. */
export function addCollisionLayer(world, name) {
  const layers = copyCollisionLayers(world.collisionLayers);
  if (!nameOK(name) || layers.includes(name)) return false;
  world.collisionLayers = [...layers,name]; return true;
}

/** Rename and rewrite all member and permission references, including templates. */
export function renameCollisionLayer(world, from, to) {
  const layers = copyCollisionLayers(world.collisionLayers);
  if (from === DEFAULT_LAYER || !layers.includes(from) || !nameOK(to) || layers.includes(to)) return false;
  walk(world,node => {
    if (node.collisionLayer === from) node.collisionLayer = to;
    if (node.collidesWithLayers) node.collidesWithLayers = node.collidesWithLayers.map(name => name === from ? to : name);
  });
  world.collisionLayers = layers.map(name => name === from ? to : name); return true;
}

/** Remove a layer, reassign members to Default, and retarget permissions to Default. */
export function removeCollisionLayer(world, name) {
  const layers = copyCollisionLayers(world.collisionLayers);
  if (name === DEFAULT_LAYER || !layers.includes(name)) return false;
  walk(world,node => {
    if (node.collisionLayer === name) node.collisionLayer = DEFAULT_LAYER;
    if (node.collidesWithLayers) node.collidesWithLayers = [...new Set(node.collidesWithLayers.map(n => n === name ? DEFAULT_LAYER : n))];
  });
  world.collisionLayers = layers.filter(n => n !== name); return true;
}

/** Replace optional membership and permissions together without retaining aliases. */
export function setCollisionFilter(node, filter = {}) {
  let copy;
  try { copy = copyCollisionFilter(filter); } catch { return false; }
  delete node.collisionLayer; delete node.collidesWithLayers;
  Object.assign(node,copy); return true;
}
