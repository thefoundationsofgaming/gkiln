/**
 * Play camera math and shared game-feel settings. No DOM, clock, or engine ticks.
 * Smoothing is a time constant in play seconds: after that time, the remaining
 * distance to a stationary target is divided by Math.E. Zero locks exactly.
 * Pure advanceCamera accepts and returns plain values for deterministic tests.
 * Runtime cameras live in a WeakMap, never on the serializable scene tree.
 */
export const MIN_PLAY_ZOOM = 0.25;
export const MAX_PLAY_ZOOM = 4;
const sessions = new WeakMap();

/** @param {number} value Finite zoom. @returns {number} Bounded multiplier. */
export function clampPlayZoom(value) {
  if (!Number.isFinite(value)) throw new Error('Play zoom must be finite.');
  return Math.max(MIN_PLAY_ZOOM, Math.min(MAX_PLAY_ZOOM, value));
}

/** Read detached project defaults, including projects predating play settings.
 * @param {object} root Project or scene. @returns {object} Normalized settings.
 */
export function readPlaySettings(root) {
  const { cameraSmoothing = 0, defaultPlayZoom = 1 } = root.playSettings ?? {};
  if (!Number.isFinite(cameraSmoothing) || cameraSmoothing < 0) {
    throw new Error('Camera catch-up must be a nonnegative number of seconds.');
  }
  return { cameraSmoothing, defaultPlayZoom: clampPlayZoom(defaultPlayZoom) };
}

/** Shared project setter used by code and the visual field.
 * @param {object} root Scene. @param {number} seconds Catch-up time constant.
 * @returns {boolean} Whether the project changed.
 */
export function setCameraSmoothing(root, seconds) {
  const next = readPlaySettings({ playSettings: { ...readPlaySettings(root), cameraSmoothing: seconds } });
  if (readPlaySettings(root).cameraSmoothing === seconds) return false;
  root.playSettings = next;
  return true;
}

/** Set the creator's starting zoom, not an active player's temporary zoom.
 * @param {object} root Scene. @param {number} value Zoom multiplier.
 * @returns {boolean} Whether project data changed.
 */
export function setDefaultPlayZoom(root, value) {
  const next = { ...readPlaySettings(root), defaultPlayZoom: clampPlayZoom(value) };
  if (readPlaySettings(root).defaultPlayZoom === next.defaultPlayZoom) return false;
  root.playSettings = next;
  return true;
}

/** Pure follow integration. A null target immediately restores the fixed view.
 * @param {{x:number,y:number}} position Previous camera center in world pixels.
 * @param {{x:number,y:number}|null} target Current world target origin.
 * @param {number} seconds Elapsed unpaused play seconds.
 * @param {number} smoothing Nonnegative time constant in seconds.
 * @returns {{x:number,y:number}} New center; inputs are never changed.
 */
export function advanceCamera(position, target, seconds, smoothing) {
  if (!target) return { x: 0, y: 0 };
  if (smoothing === 0) return { ...target };
  // expm1 avoids losing precision for very small play steps.
  const amount = -Math.expm1(-Math.max(0, seconds) / smoothing);
  return { x: position.x + (target.x - position.x) * amount,
    y: position.y + (target.y - position.y) * amount };
}

/** Get one disposable camera per play world. Initial center is the fixed view.
 * @param {object} root Disposable play scene. @returns {object} Session state.
 */
export function playCameraSession(root) {
  if (!sessions.has(root)) sessions.set(root, { position: { x: 0, y: 0 },
    zoom: readPlaySettings(root).defaultPlayZoom });
  return sessions.get(root);
}

/** Set temporary player zoom through the same path used by wheel and keys.
 * @param {object} root Play scene. @param {number} value Multiplier.
 * @returns {number} Clamped session value; project defaults remain untouched.
 */
export function setPlayZoom(root, value) {
  return playCameraSession(root).zoom = clampPlayZoom(value);
}

/** Pure render view. Zoom pivots on the target even during catch-up.
 * @param {object} position Smoothed world center.
 * @param {object|null} target World origin of follow target, or null.
 * @param {number} width Canvas width. @param {number} height Canvas height.
 * @param {number} zoom Session multiplier. @returns {object} Canvas transform.
 */
export function cameraView(position, target, width, height, zoom) {
  return { zoom, x: target ? width / 2 - position.x + target.x * (1 - zoom) : width / 2 * (1 - zoom),
    y: target ? height / 2 - position.y + target.y * (1 - zoom) : height / 2 * (1 - zoom) };
}
