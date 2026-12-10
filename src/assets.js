import { validateDrawing } from './drawing.js';

/**
 * Manage embedded image records on a scene root. Records are plain data and
 * nodes refer to stable IDs so renaming never changes an appearance.
 */
export function isImageDataURL(value) {
  return typeof value === 'string' && /^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/i.test(value)
    && !value.endsWith(',');
}

/** Return detached copies in project order. */
export function listAssets(root) {
  return (root.assets ?? []).map(({ id, name, dataURL, drawing }) => ({ id, name, dataURL,
    ...(drawing !== undefined && { drawing: JSON.parse(JSON.stringify(drawing)) }) }));
}

/** Import a base64 image data URL; no external URL is retained. */
export function importAsset(root, name, dataURL) {
  if (typeof name !== 'string' || !name.trim() || !isImageDataURL(dataURL)) {
    throw new Error('Expected a name and an embedded web image.');
  }
  const assets = root.assets ??= [];
  let index = assets.length + 1;
  while (assets.some(asset => asset.id === 'image-' + index)) index++;
  const asset = { id: 'image-' + index, name: name.trim(), dataURL };
  assets.push(asset);
  return { ...asset };
}

/** Rename the record without changing its identity. */
export function renameAsset(root, id, name) {
  const asset = root.assets?.find(item => item.id === id);
  if (!asset || typeof name !== 'string' || !name.trim()) return false;
  asset.name = name.trim();
  return true;
}

/** Change a node appearance; null clears it without touching the shape. */
export function assignAsset(root, node, id) {
  if (id != null && !root.assets?.some(asset => asset.id === id)) return false;
  // Reject detached targets so all project edits survive export together.
  const contains = current => current === node || current.children.some(contains);
  if (!contains(root)) return false;
  if (id == null) delete node.assetId;
  else node.assetId = id;
  return true;
}

/** Remove the record and clear all matching appearances in the same edit. */
export function removeAsset(root, id) {
  const index = root.assets?.findIndex(asset => asset.id === id) ?? -1;
  if (index < 0) return false;
  root.assets.splice(index, 1);
  function clear(node) {
    if (node.assetId === id) delete node.assetId;
    // Templates share the workspace catalog, so clear their references too.
    for (const { then } of node.rules ?? []) if (then.kind === 'spawn') clear(then.template);
    node.children.forEach(clear);
  }
  clear(root);
  return true;
}

/**
 * Replace embedded pixels and optionally rename one existing image atomically.
 * Stable identity keeps every node and template reference pointed at this asset.
 * Validation happens before either field changes; a missing id never imports.
 * @param {object} root Project scene owning the asset catalog.
 * @param {string} id Existing catalog identity.
 * @param {string} dataURL Complete embedded image, not a mutable canvas.
 * @param {string} [name] Replacement name; omitted preserves the current name.
 * @returns {object} Detached updated record.
 * @throws {Error} If the identity, image or name is invalid.
 */
export function replaceAsset(root, id, dataURL, name) {
  const asset = root.assets?.find(item => item.id === id);
  if (!asset) throw new Error('Choose an existing image asset.');
  const nextName = name === undefined ? asset.name : name;
  if (typeof nextName !== 'string' || !nextName.trim() || !isImageDataURL(dataURL)) {
    throw new Error('Expected a name and an embedded web image.');
  }
  // Commit only detached strings, leaving unsaved painter work outside the world.
  asset.name = nextName.trim();
  asset.dataURL = dataURL;
  return { ...asset };
}

/**
 * Replace a retained drawing on its stable asset identity, including its PNG
 * fallback. Validation precedes every mutation. References are never visited
 * or rewritten, and detached return values cannot alter saved layer records.
 * @param {object} root Workspace root. @param {string} id Existing identity.
 * @param {object} drawing Retained dimensions and ordered layers.
 * @param {string} dataURL Encoded composite. @param {string} [name] New name.
 */
export function replaceDrawing(root, id, drawing, dataURL, name) {
  validateDrawing(drawing);
  const detached = JSON.parse(JSON.stringify(drawing));
  replaceAsset(root, id, dataURL, name);
  root.assets.find(asset => asset.id === id).drawing = detached;
  return listAssets(root).find(asset => asset.id === id);
}
