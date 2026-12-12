import { stringifyProjectData } from './project-json.js';
import { validateDrawing, clearDrawingSurface } from './drawing.js';
import { rememberAssetSnapshot } from './asset-history.js';
import { actionEntries } from './rule-authoring.js';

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
  return (root.assets ?? []).map(({ id, name, dataURL, drawing, versions }) => ({ id, name, dataURL,
    ...(versions !== undefined && { versions: structuredClone(versions) }),
    ...(drawing !== undefined && { drawing: JSON.parse(stringifyProjectData(drawing)) }) }));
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
    // Inline sequences and captured births share the same catalog identity.
    // Visit authored actions, never runtime queue copies or detached list reads.
    for (const { then } of node.rules ?? []) for (const action of actionEntries(then)) {
      if (action?.kind === 'spawn' && action.template) clear(action.template);
    }
    node.children.forEach(clear);
  }
  clear(root);
  // Preset births remain authored even before a rule first invokes the preset.
  for (const preset of root.sequencePresets ?? []) for (const action of preset.actions) {
    if (action.kind === 'spawn' && action.template) clear(action.template);
  }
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
  rememberAssetSnapshot(asset);
  clearDrawingSurface(asset);
  asset.name = nextName.trim();
  asset.dataURL = dataURL;
  delete asset.drawing;
  return structuredClone(asset);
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
  const detached = JSON.parse(stringifyProjectData(drawing));
  replaceAsset(root, id, dataURL, name);
  root.assets.find(asset => asset.id === id).drawing = detached;
  return listAssets(root).find(asset => asset.id === id);
}

/**
 * Read detached historical content in oldest-to-newest order. An absent list
 * means no overwrites yet; reading an old project never invents old content.
 * @param {object} root Workspace root. @param {string} id Stable asset identity.
 * @returns {object[]} Full detached snapshots, without recursive histories.
 */
export function listAssetVersions(root, id) {
  return structuredClone(root.assets?.find(asset => asset.id === id)?.versions ?? []);
}

/**
 * Restore one historical snapshot without consuming it or changing identity.
 * Capture the chosen entry before appending, since the cap may drop that entry.
 * The caller wraps this ordinary catalog edit in its workspace transaction.
 * @param {object} root Workspace root. @param {string} id Stable identity.
 * @param {number} index Oldest-to-newest history index.
 * @returns {boolean} False for a missing asset or stale history selection.
 */
export function restoreAssetVersion(root, id, index) {
  const asset = root.assets?.find(asset => asset.id === id);
  if (!asset || !Number.isInteger(index) || !asset.versions?.[index]) return false;
  const snapshot = structuredClone(asset.versions[index]);
  rememberAssetSnapshot(asset);
  delete asset.drawing;
  Object.assign(asset, snapshot);
  clearDrawingSurface(asset);
  return true;
}

/**
 * Create a retained drawing as one initial catalog state, not an overwrite of
 * a temporary PNG-only record. New drawings start with no invented history.
 * @param {object} root Workspace. @param {string} name Asset name.
 * @param {object} drawing Retained layers. @param {string} dataURL Composite PNG.
 * @returns {object} Detached newly created record with stable identity.
 */
export function importDrawing(root, name, drawing, dataURL) {
  validateDrawing(drawing);
  const detached = structuredClone(drawing);
  const asset = importAsset(root, name, dataURL);
  const record = root.assets.find(entry => entry.id === asset.id);
  record.drawing = detached;
  return structuredClone(record);
}
