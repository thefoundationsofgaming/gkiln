/**
 * The local position, rotation, and scale of a scene object.
 *
 * Position Z is authored height. Y is independent depth. The projected 2.5D
 * plane uses X/Z, rotation Y and scale X/Z. Stored old-chart records belong
 * at the project migration boundary, never at a runtime composition door.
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
  // The camera consumes the same canonical door as rendering and collision.
  // Its result is projected pixels, not a second authored world chart.
  function visit(node, parent) {
    const world = composeWorldTransform(parent, node.transform);
    if (node === target) return world;
    for (const child of node.children) {
      const found = visit(child, world);
      if (found) return found;
    }
    return null;
  }
  const world = visit(root, [1,0,0,1,0,0]);
  return { zoom: 1, x: width / 2 - world[4], y: height / 2 - world[5] };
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
 * The authoritative affine property is a conjugated Z-up 3 by 4 matrix.
 * The six Canvas entries are a screen projection of canonical geometry.
 * z and scaleZ remain projected-consumer aliases for independent depth.
 * @returns {number[]} Detached Canvas projection with the full affine chain.
 */
export function composeWorldTransform(parent, transform, context) {
  // Production and explicit canonical admission share one authored contract.
  // Schema conversion is exclusively the codec's responsibility.
  return composeCanonicalWorldTransform(parent, transform, context);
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
  parent ??= [1,0,-0,0, 0,1,0,0, -0,0,1,-0];
  const out = [];
  // Evaluate conjugated rows in the original multiply/add order. The sign
  // changes are exact, including signed zero; scales stay outside each sum.
  for (let r = 0; r < 3; r++) {
    const i = r*4, sign = r === 2 ? -1 : 1;
    if (r === 1) {
      // Depth is an independent one-dimensional affine map. Its absent plane
      // couplings are structural coefficients, not products of signed scales.
      out[i] = 0;
      out[i+1] = parent[i+1]*sy;
      out[i+2] = 0;
      out[i+3] = parent[i+3]+parent[i+1]*local[7];
      continue;
    }
    const a = sign*parent[i], c = -sign*parent[i+2];
    out[i] = sign*((a*u+c*v)*sx);
    // The plane has no depth-input coupling in this affine contract.
    out[i+1] = 0;
    out[i+2] = -sign*((c*u-a*v)*sz);
    const planar = a*local[3]+c*(-local[11])+sign*parent[i+3];
    const depth = sign*parent[i+1]*local[7];
    out[i+3] = sign*(depth === 0 ? planar : planar+depth);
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

/**
 * Solve an acceleration or velocity in the canonical parent's local frame.
 * The 2.5D affine contract couples X/Z and carries Y independently. A collapsed
 * plane or depth returns null for that subspace, never a fabricated inverse.
 * Callers decide whether partial representability is allowed before writing.
 * The sign order matches composition so old projected arithmetic stays exact.
 * @param {number[]} matrix Canonical row-major 3 by 4 parent affine matrix.
 * @param {{x:number,y:number,z:number}} vector Canonical world displacement.
 * @returns {{plane:object|null,depth:number|null}} Detached subspace solutions.
 */
export function solveZUpVector(matrix, vector) {
  const a = matrix[0], b = -matrix[8], c = -matrix[2], d = matrix[10];
  const det = a*d-b*c;
  const x = vector.x, y = -vector.z;
  return {
    plane: det ? {x:(d*x-c*y)/det,z:-((a*y-b*x)/det)} : null,
    depth: matrix[5] ? vector.y/matrix[5] : null,
  };
}

/**
 * Read the canonical geometry behind a projected consumer matrix.
 * The fallback is only the unannotated root/consumer matrix boundary. Authored
 * records still enter through composeWorldTransform until the whole cutover.
 * @param {number[]} matrix Six projected entries with optional affine geometry.
 * @returns {number[]} Canonical affine geometry, without mutating the input.
 */
export function worldTransformAffine(matrix) {
  const [a,b,c,d,x,y] = matrix;
  return matrix.affine ?? [a,0,-c,x, 0,matrix.scaleZ ?? 1,0,matrix.z ?? 0, -b,0,d,-y];
}

/**
 * Accept a canonical authored transform directly at the projected consumer door.
 * Position Z is height, rotation Y is the planar angular axis, and scale Z is
 * vertical scale. No authored vector is transported again at this door. The
 * ordinary Transform constructor and clone retain these same three vectors.
 * This is also the production transform door. Whole-record validation belongs
 * to typed authored admission, not to this geometry-only composition function.
 * @param {number[]} parent Projected parent carrying its canonical affine chain.
 * @param {object} transform Canonical local Transform data.
 * @param {object} [context] Canvas-compatible projection sink.
 * @returns {number[]} Detached projected matrix with canonical affine geometry.
 */
export function composeCanonicalWorldTransform(parent, transform, context) {
  const {position:p,rotation,scale} = transform;
  if (context) {
    // Screen projection is not an authored coordinate conversion.
    context.translate(p.x,-p.z);
    context.rotate(rotation.y);
    context.scale(scale.x,scale.z);
  }
  const affine = composeZUpWorldTransform(worldTransformAffine(parent),transform);
  const matrix = [affine[0],-affine[8],-affine[2],affine[10],affine[3],-affine[11]];
  // Retain the existing projected-consumer aliases for independent depth only.
  // Canonical consumers use affine, never these historically named aliases.
  Object.defineProperties(matrix, {
    affine:{value:affine}, z:{value:affine[7]}, scaleZ:{value:affine[5]},
  });
  return matrix;
}

/** Project canonical geometry into an oblique orthographic view.
 * Pitch tilts the view about world X. It never changes world geometry, zoom,
 * distance scale or authored rotation. Zero pitch returns the original entries
 * verbatim, including signed zero, rather than evaluating redundant products.
 * Local drawing coordinates are X and negative Z, with local depth zero.
 * @param {number[]} world Composed matrix carrying canonical affine geometry.
 * @param {number} pitch View pitch in radians.
 * @returns {number[]} Canvas matrix retaining the canonical affine chain.
 */
export function projectWorldTransform(world, pitch = 0) {
  if (!Number.isFinite(pitch)) throw new TypeError('View pitch must be finite.');
  if (Math.abs(pitch) >= Math.PI/2) throw new RangeError('View pitch collapses the drawing plane.');
  if (pitch === 0) return world;
  const m = worldTransformAffine(world), s = Math.sin(pitch), c = Math.cos(pitch);
  const projected = [m[0], s*m[4]-c*m[8], -m[2], c*m[10]-s*m[6],
    m[3], s*m[7]-c*m[11]];
  Object.defineProperties(projected, {
    affine:{value:m}, z:{value:world.z}, scaleZ:{value:world.scaleZ},
  });
  return projected;
}

/** Invert a projected drawing plane, not an invented depth coordinate.
 * Singular and nonfinite planes fail explicitly. No tolerance normalizes a
 * signed zero or silently accepts a collapsed projection.
 * @param {number[]} matrix Projected Canvas matrix.
 * @param {{x:number,y:number}} point Projected point before viewport transform.
 * @returns {{x:number,y:number}|null} Local drawing point, or no inverse.
 */
export function inverseProjectedPoint(matrix, point) {
  const [a,b,c,d,tx,ty] = matrix, det = a*d-b*c;
  if (![...matrix,point.x,point.y,det].every(Number.isFinite) || det === 0) return null;
  const dx = point.x-tx, dy = point.y-ty;
  const x = (d*dx-c*dy)/det, y = (a*dy-b*dx)/det;
  return [x,y].every(Number.isFinite) ? {x,y} : null;
}

/** Invert an orthographic view onto an explicitly chosen world-depth plane.
 * A screen point cannot determine three coordinates. The caller supplies Y;
 * the reference authoring/touch plane defaults to Y=0, never a guessed hit depth.
 * Singular quarter-turn views have no inverse and fail without fabrication.
 * @param {{x:number,y:number}} point Projected point before viewport transform.
 * @param {number} pitch View pitch in radians.
 * @param {number} depth Chosen canonical Y plane.
 * @returns {{x:number,y:number,z:number}|null} Native world point or no inverse.
 */
export function unprojectWorldPoint(point, pitch = 0, depth = 0) {
  if (![point?.x,point?.y,pitch,depth].every(Number.isFinite) || Math.abs(pitch) >= Math.PI/2) return null;
  // Keep the exact sign operation at the frozen zero-pitch door.
  const z = pitch === 0 ? -point.y : (Math.sin(pitch)*depth-point.y)/Math.cos(pitch);
  return Number.isFinite(z) ? {x:point.x,y:depth,z} : null;
}
