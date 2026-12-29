import { afterEach, describe, expect, test, vi } from "vitest";
import { reloadOnStaleChunk, setClockRunning } from "./staleChunk";

let stop: (() => void) | undefined;
const missingChunk = () => window.dispatchEvent(new Event("vite:preloadError"));

afterEach(() => {
  stop?.();
  setClockRunning(false);
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("a chunk an upgrade removed", () => {
  test("reloads the page once, and not again for the same build", () => {
    const reload = vi.fn();
    stop = reloadOnStaleChunk(reload);

    missingChunk();
    missingChunk();

    expect(reload).toHaveBeenCalledTimes(1);
  });

  test("leaves a running attempt alone, where the pane offers the reload itself", () => {
    const reload = vi.fn();
    stop = reloadOnStaleChunk(reload);
    setClockRunning(true);

    missingChunk();

    expect(reload).not.toHaveBeenCalled();
  });

  test("does not reload when it cannot remember that it did", () => {
    const reload = vi.fn();
    stop = reloadOnStaleChunk(reload);
    vi.spyOn(sessionStorage, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    missingChunk();

    expect(reload).not.toHaveBeenCalled();
  });
});
