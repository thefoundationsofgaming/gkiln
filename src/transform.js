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
