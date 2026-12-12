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

/**
 * Compose the Canvas local translation, rotation and scale with a parent matrix.
 * Rendering and collision call this one implementation for every ancestor,
 * including the root. The optional context receives the same local operations
 * while its save/restore stack supplies the parent matrix. Camera transforms
 * are deliberately outside this world-space contract.
 * @param {number[]} parent Canvas affine matrix [a,b,c,d,x,y].
 * @param {object} transform Local Transform data, with rotation in radians.
 * @param {object} [context] Canvas-compatible transform sink for rendering.
 * Z translation and scale travel as non-enumerable z and scaleZ properties.
 * The six Canvas entries stay byte-for-byte compatible with planar consumers.
 * @returns {number[]} Detached composed affine matrix with Z chain metadata.
 */
export function composeWorldTransform(parent, transform, context) {
  const { position: p, rotation, scale } = transform;
  const [a,b,c,d,x,y] = parent;
  const u = Math.cos(rotation.z), v = Math.sin(rotation.z);
  if (context) {
    context.translate(p.x, p.y);
    context.rotate(rotation.z);
    context.scale(scale.x, scale.y);
  }
  // Postmultiplication matches Canvas: local scale, rotation, translation.
  const matrix = [(a*u+c*v)*scale.x, (b*u+d*v)*scale.x,
    (c*u-a*v)*scale.y, (d*u-b*v)*scale.y,
    a*p.x+c*p.y+x, b*p.x+d*p.y+y];
  // A missing parent Z chain is the identity, including a valid zero scale.
  Object.defineProperties(matrix, {
    z: { value: (parent.z ?? 0) + (parent.scaleZ ?? 1) * (p.z ?? 0) },
    scaleZ: { value: (parent.scaleZ ?? 1) * (scale.z ?? 1) },
  });
  return matrix;
}

/**
 * Compose a Z-up affine chain without projecting height out of the geometry.
 * Matrices are row-major 3 by 4 records [xx,xy,xz,x, yx,yy,yz,y, zx,zy,zz,z].
 * The transported planar angular axis is +Y. Rotation X and Z retain their
 * previous dormant semantics; this is the 2.5D contract, not a new Euler order.
 * For B(x,y,z)=(x,z,-y), this computes B * oldLocal * inverse(B), then
 * postmultiplies the parent. No schema, project flag or Canvas state is read.
 * @param {number[]} parent Parent Z-up affine matrix, or null for identity.
 * @param {object} transform Authored Z-up position, rotation and scale.
 * @returns {number[]} Detached composed Z-up affine matrix.
 */
export function composeZUpWorldTransform(parent, transform) {
  const { position: p = {}, rotation = {}, scale = {} } = transform;
  const u = Math.cos(rotation.y ?? 0), v = Math.sin(rotation.y ?? 0);
  const sx = scale.x ?? 1, sy = scale.y ?? 1, sz = scale.z ?? 1;
  const local = [u*sx, 0, v*sz, p.x ?? 0,
    0, sy, 0, p.y ?? 0,
    -v*sx, 0, u*sz, p.z ?? 0];
  if (!parent) return local;
  const out = [];
  // Rotate before scaling, as in the old Canvas chain. Distributing a scale
  // across the sum would change rounding and invalidate frozen state traces.
  for (let r = 0; r < 3; r++) {
    const i = r*4;
    out[i] = (parent[i]*u - parent[i+2]*v)*sx;
    out[i+1] = parent[i+1]*sy;
    out[i+2] = (parent[i+2]*u + parent[i]*v)*sz;
    const planar = parent[i]*local[3] + parent[i+2]*local[11] + parent[i+3];
    const depth = parent[i+1]*local[7];
    out[i+3] = depth === 0 ? planar : planar + depth;
  }
  return out;
}

/** Apply the full affine chain to a point or a displacement, without mutation.
 * A displacement omits translation. In particular Z contributes to X through
 * xz, rather than travelling alongside a Canvas matrix as unrelated metadata.
 * @param {number[]} matrix Row-major Z-up 3 by 4 affine matrix.
 * @param {object} point Finite x/y/z point or vector.
 * @param {boolean} [displacement=false] Omit translation for vectors.
 * @returns {{x:number,y:number,z:number}} Detached transformed value.
 */
export function transformZUpPoint(matrix, point, displacement = false) {
  const {x = 0, y = 0, z = 0} = point;
  const row = i => {
    const planar = matrix[i]*x + matrix[i+2]*z;
    const depth = matrix[i+1]*y;
    const linear = depth === 0 ? planar : planar + depth;
    return displacement ? linear : linear + matrix[i+3];
  };
  return {x:row(0),y:row(4),z:row(8)};
}
