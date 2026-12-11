/**
 * Pure change-of-basis algebra for the Z core migration.
 *
 * The previous screen-oriented basis becomes X/Y ground with Z up:
 * old X -> X, old Y -> negative Z, old Z -> Y. This is a proper rotation,
 * not a reflection. Lengths, handedness and angular-vector direction survive.
 * Scale magnitudes change slots without acquiring a negative sign.
 *
 * These functions transport values, not entire projects. They are deliberately
 * not imported by the project codec yet. Calling them is not schema support,
 * a compatibility runtime, a floor pass or a claim of migrated-game acceptance.
 * The complete typed-field audit must be integrated before the schema changes.
 */

/** Read a detached finite vector with explicit defaults.
 * @param {object} value Input vector. @param {number} fallback Missing component.
 * @returns {{x:number,y:number,z:number}} Detached validated vector.
 */
function vector(value, fallback) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Coordinate basis requires a vector.');
  }
  const {x=fallback,y=fallback,z=fallback}=value;
  if (![x,y,z].every(Number.isFinite)) {
    throw new TypeError('Coordinate components must be finite numbers.');
  }
  return {x,y,z};
}

/** Rotate a point, displacement, acceleration or axial vector into Z-up space.
 * Do not use this for scale magnitudes, pixel coordinates or arbitrary variables.
 * @param {{x?:number,y?:number,z?:number}} value Previous basis vector.
 * @returns {{x:number,y:number,z:number}} New basis vector.
 */
export function toZUpVector(value) {
  const {x,y,z}=vector(value,0);
  // Keep the sign operation explicit. In particular a negative old-Y velocity
  // becomes upward positive Z. No rounding may hide a migration trace error.
  return {x,y:z,z:-y};
}

/** Inverse basis transport for mathematical verification and external adapters.
 * This is not an old-world runtime path and reads no project schema or flags.
 * @param {{x?:number,y?:number,z?:number}} value Z-up vector.
 * @returns {{x:number,y:number,z:number}} Vector in the previous basis.
 */
export function fromZUpVector(value) {
  const {x,y,z}=vector(value,0);
  return {x,y:-z,z:y};
}

/** Reassign local scale axes without reflecting or negating the vertical scale.
 * Negative and zero authored scales remain exact; absent components default one.
 * @param {{x?:number,y?:number,z?:number}} value Scale magnitudes.
 * @returns {{x:number,y:number,z:number}} Z-up scale magnitudes.
 */
export function toZUpScale(value) {
  const {x,y,z}=vector(value,1);
  return {x,y:z,z:y};
}

/** Transport ordered planar bounds, reversing the vertical endpoint order.
 * Absence stays absent. This is for world bounds, never a screen rectangle.
 * @param {object|null} value Optional minX/maxX/minY/maxY world bounds.
 * @returns {object|null|undefined} Detached minX/maxX/minZ/maxZ bounds.
 */
export function toZUpBounds(value) {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Coordinate bounds must be an object.');
  }
  const out={};
  for (const key of ['minX','maxX','minY','maxY']) {
    if (value[key] !== undefined && !Number.isFinite(value[key])) {
      throw new TypeError('Coordinate bounds must be finite.');
    }
  }
  if (value.minX > value.maxX || value.minY > value.maxY) {
    throw new RangeError('Coordinate bounds must be ordered.');
  }
  if (value.minX !== undefined) out.minX=value.minX;
  if (value.maxX !== undefined) out.maxX=value.maxX;
  if (value.maxY !== undefined) out.minZ=-value.maxY;
  if (value.minY !== undefined) out.maxZ=-value.minY;
  return out;
}
