import { copyCollisionParts } from './collision-parts.js';
import { composeWorldTransform } from './transform.js';

/**
 * Computed mass distribution, never serialized or cached on a node.
 * The visible primitive contributes body mass at (0,0), even when parts replace
 * its collider. Each rectangular part contributes its explicit mass or body
 * mass at its local center (x,y). There is no area weighting. This deliberately
 * uses exactly the same contributions as the established origin inertia.
 * @param {object} node Authored or live node.
 * @returns {{x:number,y:number,mass:number}} Local center and summed mass.
 * Zero total mass (no primitive and no parts) falls back to the node origin.
 */
export function centerOfMass(node) {
  const mass = node.behaviors?.physics?.mass ?? 1;
  const parts = copyCollisionParts(node.collisionParts) ?? [];
  let total = ['rect','circle'].includes(node.shape?.kind) ? mass : 0;
  let x = 0, y = 0;
  for (const p of parts) {
    const weight = p.mass ?? mass;
    total += weight; x += weight*p.x; y += weight*p.y;
  }
  return total > 0 && [total,x,y].every(Number.isFinite)
    ? {x:x/total,y:y/total,mass:total} : {x:0,y:0,mass:0};
}

/** The pivot changes only when both explicit opt-ins are true. */
export function usesMassCenter(node) {
  const p = node?.behaviors?.physics;
  return p?.angularResponse === true && p.centerOfMass === true;
}

/**
 * Compose the active angular pivot with the full parent affine transform.
 * Origin mode returns the original matrix translation without new arithmetic.
 * @param {object} node Body. @param {number[]} matrix Its composed world matrix.
 * @returns {number[]} Projected world pivot XY; screen Y is negative canonical Z.
 */
export function angularPivot(node,matrix) {
  if (!usesMassCenter(node)) return [matrix[4],matrix[5]];
  const c = centerOfMass(node);
  return [matrix[4]+matrix[0]*c.x+matrix[2]*c.y,
    matrix[5]+matrix[1]*c.x+matrix[3]*c.y];
}

/**
 * Parallel-axis inertia by shifting each contribution, not subtracting two
 * large totals. Box central moment is m*(|world X*w|^2+|world Y*h|^2)/12;
 * an ellipse uses m*r^2*(|world X|^2+|world Y|^2)/4. Add m*|world(p-C)|^2
 * for the base and every part, including sensors. Linear mass is unchanged.
 * @param {object} node Body. @param {number[]} parent Composed parent matrix.
 * @returns {number} Moment about the computed center in composed world geometry.
 */
export function centerMoment(node,parent=[1,0,0,1,0,0]) {
  const m = composeWorldTransform(parent,node.transform), c = centerOfMass(node);
  const mass = node.behaviors?.physics?.mass ?? 1, s = node.shape;
  const square = (x,y) => x*x+y*y;
  const box = (w,h) => (square(m[0]*w,m[1]*w)+square(m[2]*h,m[3]*h))/12;
  const offset = (x,y) => square(m[0]*(x-c.x)+m[2]*(y-c.y),m[1]*(x-c.x)+m[3]*(y-c.y));
  let inertia = s?.kind === 'rect' ? mass*(box(s.w,s.h)+offset(0,0))
    : s?.kind === 'circle' ? mass*(s.r*s.r*(square(m[0],m[1])+square(m[2],m[3]))/4+offset(0,0)) : 0;
  for (const p of copyCollisionParts(node.collisionParts) ?? []) {
    inertia += (p.mass ?? mass)*(box(p.w,p.h)+offset(p.x,p.y));
  }
  return inertia;
}

/**
 * Change local orientation without translating the world mass center. The node
 * origin must orbit C; Drift continues to translate C, not that orbit. Parent
 * transforms carry the local point normally, including reflection and scale.
 * Glides intentionally retain their existing origin-based authored channels.
 * @param {object} node Live body. @param {number} angle New local radians.
 * @returns {boolean} Whether finite orientation and position could be assigned.
 */
export function rotateAboutMassCenter(node,angle) {
  if (!Number.isFinite(angle)) return false;
  if (!usesMassCenter(node)) { node.transform.rotation.y = angle; return true; }
  const c = centerOfMass(node), t = node.transform, old = t.rotation.y;
  // Collider centers are asset-local raster points, not world vectors.
  const x = c.x*t.scale.x, y = c.y*t.scale.z;
  const px = t.position.x+Math.cos(old)*x-Math.sin(old)*y-Math.cos(angle)*x+Math.sin(angle)*y;
  const py = -t.position.z+Math.sin(old)*x+Math.cos(old)*y-Math.sin(angle)*x-Math.cos(angle)*y;
  if (![px,py].every(Number.isFinite)) return false;
  // Preserve independent Y while moving the origin around the XZ pivot.
  t.position.x = px; t.position.z = -py; t.rotation.y = angle;
  return true;
}
