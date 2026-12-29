import { expect, test, vi } from "vitest";

const { reloadOnStaleChunk } = vi.hoisted(() => ({ reloadOnStaleChunk: vi.fn() }));
vi.mock("./lib/staleChunk", () => ({ reloadOnStaleChunk, setClockRunning: vi.fn() }));
vi.mock("react-dom/client", () => ({ createRoot: () => ({ render: vi.fn() }) }));
vi.mock("./App", () => ({ default: () => null }));
vi.mock("./components/MarkdownRenderer", () => ({}));

test("the entry point watches for chunks an upgrade removed", async () => {
  document.body.innerHTML = '<div id="root"></div>';
  await import("./main");
  expect(reloadOnStaleChunk).toHaveBeenCalledTimes(1);
});
