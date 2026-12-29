import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ToastLayer } from "./Toast";
import { toastStore } from "./toastStore";
import { readThemeCss, ruleBody } from "../test/readCss";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  act(() => toastStore.clear());
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

function pushTimed() {
  act(() => void toastStore.push({ kind: "warning", message: "5 minutes remaining.", ttlMs: 8_000 }));
  return screen.getByText("5 minutes remaining.").closest(".toast")!;
}

describe("a timed toast", () => {
  test("is announced, then leaves", () => {
    render(<ToastLayer />);
    pushTimed();
    expect(screen.getByRole("alert")).toHaveTextContent("5 minutes remaining.");

    wait(8_000);

    expect(screen.queryByText("5 minutes remaining.")).toBeNull();
  });

  test("waits while the pointer is over it", () => {
    render(<ToastLayer />);
    const card = pushTimed();

    fireEvent.pointerEnter(card);
    wait(20_000);
    expect(screen.getByText("5 minutes remaining.")).toBeTruthy();

    fireEvent.pointerLeave(card);
    wait(8_000);
    expect(screen.queryByText("5 minutes remaining.")).toBeNull();
  });

  test("waits while it has focus, even after the pointer leaves", () => {
    render(<ToastLayer />);
    const card = pushTimed();

    act(() => screen.getByRole("button").focus());
    fireEvent.pointerEnter(card);
    fireEvent.pointerLeave(card);
    wait(20_000);
    expect(screen.getByText("5 minutes remaining.")).toBeTruthy();

    act(() => screen.getByRole("button").blur());
    wait(8_000);
    expect(screen.queryByText("5 minutes remaining.")).toBeNull();
  });
});

describe("toast layout", () => {
  test("the dismiss button is at least 24px square", async () => {
    const rule = ruleBody(await readThemeCss(), ".toast-dismiss")!;
    expect(rule).toContain("min-width: 24px");
    expect(rule).toContain("min-height: 24px");
  });

  test("on a phone toasts sit under the header, clear of the bottom bar", async () => {
    const css = await readThemeCss();
    expect(css).toMatch(
      /@media \(max-width: 640px\) \{\s*\.toast-layer \{[^}]*top: calc\(56px[^}]*bottom: auto/,
    );
  });
});
