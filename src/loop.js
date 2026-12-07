/**
 * gKILN walking skeleton, pre-canon. The founding scene model ruling
 * may reshape or replace this module. Nothing here is canon.
 * Schedule one update followed by one draw per animation frame.
 * Variable delta is provisional; fixed versus variable timestep is open.
 * @param {{update:Function,draw:Function,requestFrame?:Function,cancelFrame?:Function}} options Callbacks and optional headless scheduler.
 * @returns {{start:Function,stop:Function}} Idempotent lifecycle controls.
 */
export function createLoop({ update, draw,
  requestFrame = callback => requestAnimationFrame(callback),
  cancelFrame = handle => cancelAnimationFrame(handle),
}) {
  let active = null;
  return {
    start() {
      if (active) return;
      // Each start has its own state so a stale callback cannot restart it.
      const run = { previous: undefined, handle: undefined };
      active = run;
      function frame(now) {
        if (active !== run) return;
        // The first frame establishes a clock; guard against clock reversal.
        const dt = run.previous === undefined ? 0 : Math.max(0, (now - run.previous) / 1000);
        run.previous = now;
        update(dt);
        if (active !== run) return;
        draw(dt);
        if (active === run) run.handle = requestFrame(frame);
      }
      run.handle = requestFrame(frame);
    },
    stop() {
      if (!active) return;
      cancelFrame(active.handle);
      active = null;
    },
  };
}
