/**
 * Optional compound collision data shared by code, inspector and project codec.
 * Optional layer replaces body membership for this part; omission inherits.
 * Unknown names remain portable data and fail closed during admission.
 * Parts replace the visible primitive only for collision. Offsets and dimensions
 * are node-local and inherit the complete composed affine transform. Optional positive finite mass weights contact correction sharing only.
 * Omission inherits body mass. Bounce and friction remain node settings.
 * This does not create a center of mass, torque or angular dynamics. Optional boolean sensor marks only this
 * part as detection-only. Optional boolean oneWay enables only its local top; a body sensor overrides every part. No runtime state enters this record.
 */

/**
 * Validate and detach rectangular parts without coercing malformed imports.
 * Missing and empty lists preserve legacy geometry. List order breaks ties.
 * @param {Array<{x:number,y:number,w:number,h:number}>|undefined} parts Local boxes.
 * @returns {Array|undefined} Detached boxes, or undefined for the legacy default.
 * @throws {TypeError} If any offset is not finite or any dimension is not positive.
 */
export function copyCollisionParts(parts) {
  if (parts === undefined) return undefined;
  if (!Array.isArray(parts) || parts.some(p => !p ||
      ![p.x,p.y,p.w,p.h].every(Number.isFinite) || p.w <= 0 || p.h <= 0 ||
      (p.mass !== undefined && (!Number.isFinite(p.mass) || p.mass <= 0)) ||
      (p.sensor !== undefined && typeof p.sensor !== 'boolean') ||
      (p.oneWay !== undefined && typeof p.oneWay !== 'boolean') ||
      (p.layer !== undefined && (typeof p.layer !== 'string' || !p.layer.length || p.layer.trim() !== p.layer)))) {
    throw new TypeError('Collision parts require finite X and Y and positive width, height and optional mass.');
  }
  return parts.map(({x,y,w,h,sensor,oneWay,layer,mass}) => ({x,y,w,h,
    ...(mass !== undefined && {mass}),
    ...(sensor !== undefined && {sensor}),
    ...(oneWay !== undefined && {oneWay}),
    ...(layer !== undefined && {layer})}));
}

/**
 * Atomically replace collision parts through the same API as the inspector.
 * Clearing removes the optional field so old single-shape data stays unchanged.
 * @param {object} node Scene node. @param {Array|undefined} parts Local boxes.
 * @returns {boolean} True after a valid edit. Invalid edits leave the node intact.
 */
export function setCollisionParts(node, parts) {
  if (!node) return false;
  try {
    const copy = copyCollisionParts(parts);
    if (copy?.length) node.collisionParts = copy;
    else delete node.collisionParts;
    return true;
  } catch { return false; }
}
