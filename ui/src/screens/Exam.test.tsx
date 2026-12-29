import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Exam, ExamGateControls } from "./Exam";
import type { SessionSnapshot } from "../api";
import { clipboardSync } from "../lib/clipboardSync";
import { marksStore } from "../components/marksStore";
import { toastStore } from "../components/toastStore";
import { introSeen, markIntroSeen, resetIntroSeen } from "../components/ExamIntro";
import { strings } from "../strings";

const runningSession: SessionSnapshot = {
  state: "running",
  bank: "ckad-mock-01",
  startedAt: "2026-07-25T12:00:00Z",
  durationSeconds: 7200,
  remainingSeconds: 600,
  endReason: "",
  mode: "exam",
  untimed: false,
};

beforeEach(() => {
  markIntroSeen();
});

afterEach(() => {
  vi.unstubAllGlobals();
  toastStore.clear();
  marksStore.reset();
  window.sessionStorage.clear();
});

describe("ExamGateControls submit failures", () => {
  test("says why when the submit request cannot reach the facilitator", async () => {
    const user = userEvent.setup();
    const onSessionChange = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );

    render(
      <ExamGateControls
        session={runningSession}
        fetchedAt={Date.now()}
        onSessionChange={onSessionChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Submit exam" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Submit exam" }),
    );

    expect(await screen.findByText(/couldn't submit the exam/i)).toBeInTheDocument();
    expect(onSessionChange).not.toHaveBeenCalled();

    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Submit exam" }),
    ).not.toBeDisabled();
  });

  test("says why when the facilitator refuses the submit", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "no session is running" }), {
            status: 409,
          }),
      ),
    );

    render(
      <ExamGateControls
        session={runningSession}
        fetchedAt={Date.now()}
        onSessionChange={() => {}}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Submit exam" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Submit exam" }),
    );

    expect(await screen.findByText(/no session is running/)).toBeInTheDocument();
  });
});

describe("ExamGateControls in an untimed training attempt", () => {
  const trainingSession: SessionSnapshot = {
    ...runningSession,
    mode: "training",
    untimed: true,

    durationSeconds: 0,
    remainingSeconds: 0,
    startedAt: new Date(Date.now() - 90_000).toISOString(),
  };

  test("counts up instead of showing an expired-looking countdown", () => {
    render(
      <ExamGateControls
        session={trainingSession}
        fetchedAt={Date.now()}
        onSessionChange={() => {}}
      />,
    );

    expect(screen.queryByText("0:00:00")).not.toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(/1m 3\d s?|1m \d\ds/);

    expect(screen.getByText(/Time elapsed:/)).toBeInTheDocument();
    expect(screen.queryByText(/Time remaining:/)).not.toBeInTheDocument();
  });

  test("does not claim a clock is running out", () => {
    render(
      <ExamGateControls
        session={trainingSession}
        fetchedAt={Date.now()}
        onSessionChange={() => {}}
      />,
    );

    expect(screen.queryByText(/The clock keeps going/)).not.toBeInTheDocument();
    expect(screen.getByText(/no time limit/i)).toBeInTheDocument();
  });
});

describe("Exam clipboard sync wiring", () => {
  const idleSession: SessionSnapshot = {
    ...runningSession,
    state: "idle",
  };

  function stubExamFetch() {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ title: "CKAD Mock Exam 01", questions: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
  }

  test("starts clipboard sync on mount and stops it on unmount", async () => {
    stubExamFetch();
    const startSpy = vi.spyOn(clipboardSync, "start").mockImplementation(() => {});
    const stopSpy = vi.spyOn(clipboardSync, "stop").mockImplementation(() => {});

    try {
      const { unmount } = render(
        <Exam session={idleSession} fetchedAt={Date.now()} onSessionChange={() => {}} />,
      );

      await vi.waitFor(() => expect(startSpy).toHaveBeenCalledTimes(1));
      expect(stopSpy).not.toHaveBeenCalled();

      unmount();

      expect(stopSpy).toHaveBeenCalledTimes(1);
    } finally {
      startSpy.mockRestore();
      stopSpy.mockRestore();
    }
  });
});

describe("Exam topbar and focus reporting", () => {
  const idleSession: SessionSnapshot = { ...runningSession, state: "idle" };

  const exam = {
    name: "ckad-mock-01",
    title: "CKAD Mock Exam 01",
    examType: "hands-on",
    durationSeconds: 7200,
    passingScore: 66,
    kubernetesVersion: "1.35",
    questionCount: 2,
    questions: [
      {
        id: "q01",
        title: "Namespaces & quotas",
        instance: "instance-1",
        domain: "Config",
        weight: 9,
        totalPoints: 9,
        hintCount: 0,
      },
      {
        id: "q02",
        title: "Expose a Deployment",
        instance: "instance-2",
        domain: "Networking",
        weight: 9,
        totalPoints: 9,
        hintCount: 0,
      },
    ],
  };

  interface Call {
    url: string;
    method: string;
    body: unknown;
  }

  function stubFetch(focusStatus = 200) {
    const calls: Call[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (url.includes("/api/session/focus")) {
          return new Response(focusStatus === 200 ? "{}" : JSON.stringify({ error: "no route" }), {
            status: focusStatus,
          });
        }
        const payload = url.includes("/api/exam")
          ? exam
          : { id: "q01", markdown: "Create a Namespace `aurora-staging`." };
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
    return calls;
  }

  test("the topbar names the cluster and the boxes the drawn tasks are graded on", async () => {
    stubFetch();
    render(<Exam session={idleSession} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    const env = await screen.findByText(/Kubernetes 1\.35/);
    expect(env).toHaveTextContent("instance-1, instance-2");
    expect(env).toHaveTextContent(/reachable over ssh/);
  });

  test("progress counts what was VIEWED, and says so, never what was answered", async () => {
    stubFetch();
    render(<Exam session={idleSession} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    expect(await screen.findByText(/1 of 2 tasks viewed/)).toBeInTheDocument();
    expect(screen.queryByText(/answered/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/complete/i)).not.toBeInTheDocument();
  });

  test("the task on screen is reported to the server, once, and again on a step", async () => {
    const calls = stubFetch();
    const user = userEvent.setup();
    render(<Exam session={idleSession} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await screen.findByRole("button", { name: /next question/i });
    await vi.waitFor(() => {
      const focus = calls.filter((c) => c.url === "/api/session/focus");
      expect(focus).toHaveLength(1);
      expect(focus[0].method).toBe("PUT");
      expect(focus[0].body).toEqual({ question: "q01" });
    });

    await user.click(screen.getByRole("button", { name: /next question/i }));

    await vi.waitFor(() => {
      const focus = calls.filter((c) => c.url === "/api/session/focus");
      expect(focus[focus.length - 1]?.body).toEqual({ question: "q02" });
    });
  });

  test("a reload comes back to the task that was open", async () => {
    stubFetch();
    const user = userEvent.setup();
    const first = render(<Exam session={idleSession} fetchedAt={0} onSessionChange={() => {}} />);
    await screen.findByText("Namespaces & quotas");
    await user.keyboard("]");
    await screen.findByRole("heading", { level: 2, name: "Expose a Deployment" });
    first.unmount();

    render(<Exam session={idleSession} fetchedAt={0} onSessionChange={() => {}} />);
    expect(await screen.findByRole("heading", { level: 2, name: "Expose a Deployment" })).toBeInTheDocument();
  });

  test("a remembered task that this attempt does not have opens the first one", async () => {
    stubFetch();
    marksStore.setScope(idleSession.startedAt);
    marksStore.setPlace("q99");

    render(<Exam session={idleSession} fetchedAt={0} onSessionChange={() => {}} />);
    expect(await screen.findByText("Namespaces & quotas")).toBeInTheDocument();
  });

  test("a facilitator with no focus route changes nothing on screen", async () => {
    stubFetch(404);
    render(<Exam session={idleSession} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    expect(await screen.findByText("Namespaces & quotas")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(toastStore.list()).toHaveLength(0);
  });

  test("the submit review shows the clock and turns every unviewed task into a way back", async () => {
    stubFetch();
    const user = userEvent.setup();
    render(<Exam session={idleSession} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Namespaces & quotas");
    expect(screen.queryByText("Expose a Deployment")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Submit exam" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText(/10:00 left on the clock/)).toBeInTheDocument();
    expect(within(dialog).getByText(/1 task was never viewed/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Go to task 2" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const title = await screen.findByRole("heading", { level: 2, name: "Expose a Deployment" });
    await waitFor(() => expect(title).toHaveFocus());
  });

  test("a flagged task is listed as a way back too", async () => {
    stubFetch();
    marksStore.setScope(idleSession.startedAt);
    marksStore.toggleMark("q01");
    const user = userEvent.setup();
    render(<Exam session={idleSession} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Namespaces & quotas");

    await user.click(screen.getByRole("button", { name: "Submit exam" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText(/1 task is marked for review/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Go to task 1" })).toBeInTheDocument();
  });

  test("Submit exam is in the bar, not behind the menu", async () => {
    // runningSession (state: "running") mounts the lazy DesktopViewport,
    // which needs a real ResizeObserver; stub one so its connect effect
    // doesn't throw mid-test once userEvent's extra async work gives its
    // dynamic import time to resolve. See App.test.tsx's identical stub for
    // the same reason.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    const user = userEvent.setup();
    render(<Exam session={runningSession} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    const submit = await screen.findByRole("button", { name: "Submit exam" });
    expect(submit).toBeInTheDocument();

    // Open the menu and confirm Submit isn't duplicated there — modeled on
    // McqExam.test.tsx's "the menu holds the attempt's progress, and no
    // longer its irreversible action", which opens the panel rather than
    // asserting on it unopened.
    await user.click(screen.getByRole("button", { name: strings.header.menuLabel }));
    const panel = screen.getByRole("group", { name: strings.header.menuLabel });
    expect(within(panel).queryByRole("button", { name: "Submit exam" })).toBeNull();
  });
});

describe("Exam first-time walkthrough", () => {
  const quietSession: SessionSnapshot = { ...runningSession, state: "idle" };
  test("is marked seen when it is dismissed, not when it renders", async () => {
    resetIntroSeen();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "nope" }), { status: 500 })),
    );
    const user = userEvent.setup();
    render(<Exam session={quietSession} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    const dialog = await screen.findByRole("dialog", { name: strings.intro.title });
    expect(introSeen()).toBe(false);

    await user.click(within(dialog).getByRole("button", { name: strings.intro.done }));
    expect(screen.queryByRole("dialog", { name: strings.intro.title })).toBeNull();
    expect(introSeen()).toBe(true);
  });

  test("stays closed for a candidate who has already seen it", () => {
    markIntroSeen();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "nope" }), { status: 500 })),
    );
    render(<Exam session={quietSession} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    expect(screen.queryByRole("dialog", { name: strings.intro.title })).toBeNull();
  });
});

describe("ExamGateControls confirmation", () => {
  function stubFetch() {
    const fetch = vi.fn(async () => {
      return new Response(JSON.stringify({ ...runningSession, state: "ended" }), { status: 202 });
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  test("one tap on a phone does not end the attempt", async () => {
    const fetch = stubFetch();
    const user = userEvent.setup();
    render(
      <ExamGateControls session={runningSession} fetchedAt={Date.now()} onSessionChange={() => {}} />,
    );

    await user.click(screen.getByRole("button", { name: "Submit exam" }));

    const dialog = screen.getByRole("dialog", { name: strings.exam.confirmTitle("exam") });
    expect(within(dialog).getByText(strings.exam.confirmBody("exam"))).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: strings.exam.cancel }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  test("confirming ends it", async () => {
    stubFetch();
    const onSessionChange = vi.fn();
    const user = userEvent.setup();
    render(
      <ExamGateControls session={runningSession} fetchedAt={Date.now()} onSessionChange={onSessionChange} />,
    );

    await user.click(screen.getByRole("button", { name: "Submit exam" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Submit exam" }),
    );

    await waitFor(() => expect(onSessionChange).toHaveBeenCalled());
  });
});
