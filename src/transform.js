/**
 * The local position, rotation, and scale of a scene object.
 *
 * Every axis is stored even before a renderer uses it. The 2D renderer can
 * ignore position.z and scale.z and use rotation.z for rotation in the XY plane.
 * That keeps the same data shape available to a future 3D renderer.
 *
 * Rotation uses Euler angles in radians. A future 3D workflow may need a
 * richer representation; this module does not define a rotation order yet.
 * Parenting and world transforms will arrive with the scene graph.
 */
export class Transform {
  /**
   * Create a local transform. All supplied vectors are copied so that the
/**
 * The local position, rotation, and scale of a scene object.
 *
 * Every axis is stored even before a renderer uses it. The 2D renderer can
 * ignore position.z and scale.z and use rotation.z for rotation in the XY plane.
 * That keeps the same data shape available to a future 3D renderer.
 *
 * Rotation uses Euler angles in radians. A future 3D workflow may need a
 * richer representation; this module does not define a rotation order yet.
 * Parenting and world transforms will arrive with the scene graph.
 */
export class Transform {
  /**
   * Create a local transform. All supplied vectors are copied so that the
   * caller can keep editing them without silently changing this transform.
   * @param {object} [options]
   * @param {{x?: number, y?: number, z?: number}} [options.position] Local position.
   * @param {{x?: number, y?: number, z?: number}} [options.rotation] Radians per axis.
   * @param {{x?: number, y?: number, z?: number}} [options.scale] Multiplier per axis.
   */
  constructor({ position = {}, rotation = {}, scale = {} } = {}) {
    // Nullish defaults preserve zero, which is also a valid scale multiplier.
    this.position = { x: position.x ?? 0, y: position.y ?? 0, z: position.z ?? 0 };
    this.rotation = { x: rotation.x ?? 0, y: rotation.y ?? 0, z: rotation.z ?? 0 };
    this.scale = { x: scale.x ?? 1, y: scale.y ?? 1, z: scale.z ?? 1 };
  }

  /** @returns {Transform} An independent copy with its own three vectors. */
  clone() {
    // Reuse the constructor's copy semantics instead of sharing mutable vectors.
    return new Transform(this);
  }
}

/** Find a live camera target by stable node identity without editing the tree.
 * @param {object} root Scene root.
 * @param {string} id Node identity.
 * @returns {object|null} The matching node, if present.
 */
export function findCameraTarget(root, id) {
  if (typeof id !== 'string' || !id) return null;
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findCameraTarget(child, id);
    if (found) return found;
  }
  return null;
}

/** Set the sole play camera target. An unknown id leaves the choice intact.
 * @param {object} root Scene root.
 * @param {string} id Identity of a live node.
 * @returns {boolean} Whether the camera choice changed.
 */
export function setCameraTarget(root, id) {
  if (root.cameraTargetId === id || !findCameraTarget(root, id)) return false;
  root.cameraTargetId = id;
  return true;
}

/** Clear the play camera, optionally only if it follows the supplied id.
 * @param {object} root Scene root.
 * @param {string} [id] Expected target identity.
 * @returns {boolean} Whether the camera choice changed.
 */
export function clearCameraTarget(root, id) {
  if (root.cameraTargetId === undefined || (id !== undefined && root.cameraTargetId !== id)) return false;
  delete root.cameraTargetId;
  return true;
}

/** Compute the fixed-scale play view in canvas pixels without mutating the world.
 * @param {object} root Scene root.
 * @param {number} width Viewport width in pixels.
 * @param {number} height Viewport height in pixels.
 * @returns {{zoom:number,x:number,y:number}|undefined} View, or identity by omission.
 */
export function playCameraView(root, width, height) {
  const target = findCameraTarget(root, root.cameraTargetId);
  if (!target) return undefined;
  // Map the target origin outward using the same local order as Canvas 2D.
  let x = 0, y = 0;
  function unwind(node) {
    if (node !== target && !node.children.some(unwind)) return false;
    const { position, rotation, scale } = node.transform;
    const c = Math.cos(rotation.z), s = Math.sin(rotation.z);
    [x, y] = [position.x + c * scale.x * x - s * scale.y * y,
      position.y + s * scale.x * x + c * scale.y * y];
    return true;
  }
  unwind(root);
  return { zoom: 1, x: width / 2 - x, y: height / 2 - y };
}

   * @param {object} [options]
   * @param {{x?: number, y?: number, z?: number}} [options.position] Local position.
   * @param {{x?: number, y?: number, z?: number}} [options.rotation] Radians per axis.
   * @param {{x?: number, y?: number, z?: number}} [options.scale] Multiplier per axis.
   */
  constructor({ position = {}, rotation = {}, scale = {} } = {}) {
    // Nullish defaults preserve zero, which is also a valid scale multiplier.
    this.position = { x: position.x ?? 0, y: position.y ?? 0, z: position.z ?? 0 };
    this.rotation = { x: rotation.x ?? 0, y: rotation.y ?? 0, z: rotation.z ?? 0 };
    this.scale = { x: scale.x ?? 1, y: scale.y ?? 1, z: scale.z ?? 1 };
  }

  /** @returns {Transform} An independent copy with its own three vectors. */
  clone() {
    // Reuse the constructor's copy semantics instead of sharing mutable vectors.
    return new Transform(this);
  }
}
