import { afterEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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

const noop = () => {};

describe("Preparing", () => {
  test("names the work, so the wait is not unexplained", () => {
    render(<Preparing onSessionChange={noop} preparing={preparing()} />);

    expect(screen.getByRole("heading", { name: strings.control.seedTitle })).toBeTruthy();
  });

  test("says how many tasks are being set up", () => {
    render(<Preparing onSessionChange={noop} preparing={preparing({ questionCount: 17 })} />);

    expect(screen.getByText(strings.preparing.body(17))).toBeTruthy();
  });

  test("promises the clock has not started, which is the candidate's real worry", () => {
    render(<Preparing onSessionChange={noop} preparing={preparing()} />);

    expect(screen.getByText(strings.control.hintSeed, { exact: false })).toBeTruthy();
  });

  test("reports progress to a screen reader without shouting every tick", () => {
    render(<Preparing onSessionChange={noop} preparing={preparing()} />);

    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
  });

  test("renders without the detail, which arrives a poll later than the screen", () => {
    render(<Preparing onSessionChange={noop} preparing={preparing()} />);

    expect(screen.getByText(strings.preparing.body(17))).toBeTruthy();
  });

  test("survives a startedAt the server has not filled in yet", () => {
    render(<Preparing onSessionChange={noop} preparing={preparing({ startedAt: "" })} />);

    expect(screen.getByRole("heading", { name: strings.control.seedTitle })).toBeTruthy();
  });
});

describe("Preparing progress", () => {
  test("is determinate once the job says which task it is on", () => {
    render(<Preparing onSessionChange={noop} preparing={preparing()} detail="question 5 of 17" />);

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
        <Preparing onSessionChange={noop} preparing={preparing()} detail={detail} />,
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
    render(<Preparing onSessionChange={noop} preparing={preparing()} />);
    expect(request).not.toHaveBeenCalled();

    await user.click(button()!);

    expect(request).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(strings.preparing.notifyGranted)).toBeTruthy();
    expect(button()).toBeNull();
  });

  test("says the tab title will change when refused", async () => {
    stubNotification("default", "denied");
    const user = userEvent.setup();
    render(<Preparing onSessionChange={noop} preparing={preparing()} />);

    await user.click(button()!);

    expect(await screen.findByText(strings.preparing.notifyDenied)).toBeTruthy();
    expect(button()).toBeNull();
  });

  test.each(["granted", "denied"])("offers nothing when permission is already %s", (permission) => {
    stubNotification(permission, permission);
    render(<Preparing onSessionChange={noop} preparing={preparing()} />);
    expect(button()).toBeNull();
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
    render(<Preparing onSessionChange={noop} preparing={preparing()} />);
    expect(button()).toBeNull();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  test("offers nothing without the Notification API", () => {
    vi.stubGlobal("Notification", undefined);
    render(<Preparing onSessionChange={noop} preparing={preparing()} />);
    expect(button()).toBeNull();
  });
});

describe("Preparing cancel", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.location.hash = "";
  });

  const idle = { state: "idle", bank: "cka-mock-01" };

  function stub(status = 204) {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? "GET";
        calls.push(`${method} ${String(input)}`);
        if (method === "DELETE") {
          return status === 204
            ? new Response(null, { status })
            : new Response(JSON.stringify({ error: "disk full" }), { status });
        }
        return new Response(JSON.stringify(idle), { status: 200 });
      }),
    );
    return calls;
  }

  async function open(onSessionChange: () => void) {
    const user = userEvent.setup();
    render(<Preparing onSessionChange={onSessionChange} preparing={preparing()} />);
    await user.click(screen.getByRole("button", { name: strings.cancelAttempt.button }));
    return { user, dialog: screen.getByRole("dialog", { name: strings.cancelAttempt.title }) };
  }

  test("asks first, and keeping the attempt sends nothing", async () => {
    const calls = stub();
    const { user, dialog } = await open(noop);

    await user.click(within(dialog).getByRole("button", { name: strings.cancelAttempt.keep }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls).toEqual([]);
  });

  test("confirming deletes the session and returns to the mode screen", async () => {
    const calls = stub();
    const onSessionChange = vi.fn();
    const { user, dialog } = await open(onSessionChange);

    await user.click(within(dialog).getByRole("button", { name: strings.cancelAttempt.confirm }));

    await waitFor(() => expect(onSessionChange).toHaveBeenCalledWith(idle));
    expect(calls).toEqual(["DELETE /api/session", "GET /api/session"]);
    expect(window.location.hash).toBe("#/exams/cka-mock-01/mode");
  });

  test("a failure stays on screen and says why", async () => {
    stub(500);
    const onSessionChange = vi.fn();
    const { user, dialog } = await open(onSessionChange);

    await user.click(within(dialog).getByRole("button", { name: strings.cancelAttempt.confirm }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(strings.cancelAttempt.failed);
    expect(dialog.querySelector("details")?.textContent).toContain("disk full");
    expect(onSessionChange).not.toHaveBeenCalled();
  });
});
