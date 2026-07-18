export function createStopwatch(cb = {}) {
  let state = 'idle';
  let t0 = 0, elapsed = 0;
  let laps = [];        // split times (ms)
  let lastLapT = 0;
  let raf = null;
  let lapLock = false;

  function tick() {
    elapsed = Date.now() - t0;
    if (cb.onTick) cb.onTick(elapsed);
    raf = requestAnimationFrame(tick);
  }

  return {
    start() {
      if (state !== 'idle') return false;
      state = 'running';
      t0 = Date.now(); elapsed = 0;
      laps = []; lastLapT = 0;
      tick();
      if (cb.onStart) cb.onStart();
      return true;
    },

    lap() {
      if (state !== 'running' || lapLock) return false;
      const t = Date.now() - t0;
      const split = t - lastLapT;
      lastLapT = t;
      laps.push(split);
      lapLock = true;
      setTimeout(() => { lapLock = false; }, 300);
      if (cb.onLap) cb.onLap(laps.length, split);
      return true;
    },

    stop() {
      if (state !== 'running') return false;
      if (Date.now() - t0 < 1000) return false;
      state = 'stopped';
      cancelAnimationFrame(raf);
      const now = Date.now();
      elapsed = now - t0;
      const finalLaps = [...laps, elapsed - lastLapT];
      if (cb.onStop) cb.onStop({ totalMs: elapsed, laps: finalLaps });
      return true;
    },

    reset() {
      if (state === 'running') return false;
      state = 'idle';
      if (raf) cancelAnimationFrame(raf);
      elapsed = 0; laps = []; lastLapT = 0;
      if (cb.onReset) cb.onReset();
      return true;
    },

    getState() {
      return { state, elapsedMs: elapsed, laps: laps.slice(), lapCount: laps.length };
    }
  };
}
