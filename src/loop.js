/**
 * gKILN walking skeleton, pre-canon. The founding scene model ruling
 * may reshape or replace this module. Nothing here is canon.
 * Schedule one update followed by one draw per animation frame.
 * Variable delta is provisional; fixed versus variable timestep is open.
 * @param {{update:Function,draw:Function,requestFrame?:Function,cancelFrame?:Function}} options Callbacks and optional headless scheduler.
 * @returns {{start:Function,stop:Function,pause:Function,resume:Function,isPaused:Function}} Idempotent lifecycle controls for the current run. Pause holds both passes
 * and discards wall time; the first resumed frame has zero delta.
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
      const run = { paused: false, previous: undefined, handle: undefined };
      active = run;
      function frame(now) {
        if (active !== run) return;
        if (run.paused) {
          // Keep the scheduler alive without advancing or drawing the world.
          run.handle = requestFrame(frame);
          return;
        }
        // The first frame establishes a clock; guard against clock reversal.
        const dt = run.previous === undefined ? 0 : Math.max(0, (now - run.previous) / 1000);
        run.previous = now;
        update(dt);
        if (active !== run) return;
        if (!run.paused) draw(dt);
        if (active === run) run.handle = requestFrame(frame);
      }
      run.handle = requestFrame(frame);
    },
    pause() {
      if (active) active.paused = true;
    },
    resume() {
      if (!active?.paused) return;
      // Rebase the frame clock rather than accounting for time spent paused.
      active.previous = undefined;
      active.paused = false;
    },
    isPaused() {
      return active?.paused ?? false;
    },
    stop() {
      if (!active) return;
      cancelFrame(active.handle);
      active = null;
    },
  };
}
