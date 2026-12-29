// An open tab outlives an upgrade, and the chunks it has not loaded yet are
// gone from the new build. Vite says so with an event.
const KEY = "sim.reloadedFor";

let clockRunning = false;

export function setClockRunning(running: boolean): void {
  clockRunning = running;
}

export function reloadOnStaleChunk(reload = () => window.location.reload()): () => void {
  const onMissing = () => {
    // Not under a running attempt: the pane that failed says so and offers it.
    if (clockRunning) return;
    try {
      // Once per build, so a chunk that stays missing cannot loop.
      if (sessionStorage.getItem(KEY) === __APP_VERSION__) return;
      sessionStorage.setItem(KEY, __APP_VERSION__);
    } catch {
      return;
    }
    reload();
  };
  window.addEventListener("vite:preloadError", onMissing);
  return () => window.removeEventListener("vite:preloadError", onMissing);
}
