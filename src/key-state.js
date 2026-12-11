/**
 * Track physical key codes without depending on a browser or the game loop.
 * Every reducer result owns its changed collections; do not mutate snapshots.
 */

/** @returns {{held: Set<string>, taps: string[]}} A fresh input state. */
export function createKeyState() {
  return { held: new Set(), taps: [] };
}

/**
 * Reduce a physical press or release without mutating the previous state.
 * @param {ReturnType<typeof createKeyState>} state Previous state.
 * @param {{type: 'press'|'release', code: string, repeat?: boolean}} event Input transition.
 * @returns {ReturnType<typeof createKeyState>} Next state.
 */
export function reduceKey(state, { type, code, repeat }) {
  if (!code) return state;
  if (type === 'press' && !repeat && !state.held.has(code)) {
    return { ...state, held: new Set([...state.held, code]), taps: [...state.taps, code] };
  }
  if (type === 'release' && state.held.has(code)) {
    const held = new Set(state.held);
    held.delete(code);
    // A quick press and release between frames still counts as a tap.
    return { ...state, held, taps: state.taps };
  }
  return state;
}

/**
 * Consume taps after the full rules pass so every node sees the same input.
 * @param {ReturnType<typeof createKeyState>} state Frame input.
 * @returns {ReturnType<typeof createKeyState>} Input for the next frame.
 */
export function consumeTaps(state) {
  return state.taps.length || state.uiClicks?.length ? { ...state, taps: [], ...(state.uiClicks && {uiClicks:[]}) } : state;
}
