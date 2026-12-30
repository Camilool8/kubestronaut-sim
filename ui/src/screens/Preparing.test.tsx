import { afterEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Preparing } from "./Preparing";
import type { PreparingAttempt } from "../api";
import { strings } from "../strings";

const preparing = (over: Partial<PreparingAttempt> = {}): PreparingAttempt => ({
  jobId: "job-1",
  mode: "exam",
  questionCount: 17,
  startedAt: new Date(Date.now() - 5000).toISOString(),
  ...over,
});


describe("Preparing", () => {
  test("names the work, so the wait is not unexplained", () => {
    render(<Preparing preparing={preparing()} />);

    expect(screen.getByRole("heading", { name: strings.control.seedTitle })).toBeTruthy();
  });

  test("says how many tasks are being set up", () => {
    render(<Preparing preparing={preparing({ questionCount: 17 })} />);

    expect(screen.getByText(strings.preparing.body(17))).toBeTruthy();
  });

  test("promises the clock has not started, which is the candidate's real worry", () => {
    render(<Preparing preparing={preparing()} />);

    expect(screen.getByText(strings.control.hintSeed, { exact: false })).toBeTruthy();
  });

  test("reports progress to a screen reader without shouting every tick", () => {
    render(<Preparing preparing={preparing()} />);

    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
  });

  test("renders without the detail, which arrives a poll later than the screen", () => {
    render(<Preparing preparing={preparing()} />);

    expect(screen.getByText(strings.preparing.body(17))).toBeTruthy();
  });

  test("survives a startedAt the server has not filled in yet", () => {
    render(<Preparing preparing={preparing({ startedAt: "" })} />);

    expect(screen.getByRole("heading", { name: strings.control.seedTitle })).toBeTruthy();
  });
});

describe("Preparing progress", () => {
  test("is determinate once the job says which task it is on", () => {
    render(<Preparing preparing={preparing()} detail="question 5 of 17" />);

    const bar = screen.getByRole("progressbar", { name: strings.preparing.progressLabel });
    expect(bar.getAttribute("aria-valuenow")).toBe("5");
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("17");
    expect(screen.getByText("Task 5 of 17")).toBeTruthy();
    expect(screen.queryByText("question 5 of 17")).toBeNull();
  });

  test.each([undefined, "seeding", "question 0 of 0", "question 9 of 4"])(
    "stays indeterminate for the detail %s",
    (detail) => {
      const { container } = render(
        <Preparing preparing={preparing()} detail={detail} />,
      );

      expect(screen.queryByRole("progressbar")).toBeNull();
      expect(container.querySelector(".pending-bar-fill")).not.toBeNull();
    },
  );
});

function stubNotification(permission: string, answer: string) {
  const requestPermission = vi.fn(async () => answer);
  class FakeNotification {
    static permission = permission;
    static requestPermission = requestPermission;
    close() {}
  }
  vi.stubGlobal("Notification", FakeNotification);
  return requestPermission;
}

describe("Preparing notification", () => {
  afterEach(() => vi.unstubAllGlobals());

  const button = () => screen.queryByRole("button", { name: strings.preparing.notify });

  test("asks only when pressed, and confirms when granted", async () => {
    const request = stubNotification("default", "granted");
    const user = userEvent.setup();
    render(<Preparing preparing={preparing()} />);
    expect(request).not.toHaveBeenCalled();

    await user.click(button()!);

    expect(request).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(strings.preparing.notifyGranted)).toBeTruthy();
    expect(button()).toBeNull();
  });

  test("says the tab title will change when refused", async () => {
    stubNotification("default", "denied");
    const user = userEvent.setup();
    render(<Preparing preparing={preparing()} />);

    await user.click(button()!);

    expect(await screen.findByText(strings.preparing.notifyDenied)).toBeTruthy();
    expect(button()).toBeNull();
  });

  // Closing the prompt, or a browser that quietly suppresses it, answers "default".
  test("says so when the prompt is closed without an answer", async () => {
    stubNotification("default", "default");
    const user = userEvent.setup();
    render(<Preparing preparing={preparing()} />);

    await user.click(button()!);

    expect(await screen.findByText(strings.preparing.notifyDismissed)).toBeTruthy();
    expect(button()).toBeNull();
  });

  // The choice is per site, so a later exam inherits it and should say so.
  test.each([
    ["granted", strings.preparing.notifyGranted],
    ["denied", strings.preparing.notifyDenied],
  ])("says what to expect when permission is already %s", (permission, text) => {
    const request = stubNotification(permission, permission);
    render(<Preparing preparing={preparing()} />);
    expect(button()).toBeNull();
    expect(screen.getByText(text)).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });

  // Android Chrome has the API and permission, but its constructor throws.
  test("offers nothing where a notification cannot be constructed", () => {
    const requestPermission = vi.fn();
    class Illegal {
      static permission = "default";
      static requestPermission = requestPermission;
      constructor() {
        throw new TypeError("Illegal constructor");
      }
    }
    vi.stubGlobal("Notification", Illegal);
    render(<Preparing preparing={preparing()} />);
    expect(button()).toBeNull();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  test("offers nothing without the Notification API", () => {
    vi.stubGlobal("Notification", undefined);
    render(<Preparing preparing={preparing()} />);
    expect(button()).toBeNull();
  });
});

describe("Preparing cancel", () => {
  // Setup cannot stop halfway: cancelling there left the exam unable to start.
  test("is not offered", () => {
    render(<Preparing preparing={preparing()} />);
    expect(screen.queryByRole("button", { name: strings.cancelAttempt.button })).toBeNull();
  });
});
