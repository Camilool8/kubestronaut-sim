import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import { reloadOnStaleChunk } from "./lib/staleChunk";
import { strings } from "./strings";
import type { ControlJob, ControlStatus, SessionSnapshot } from "./api";
import { toastStore } from "./components/toastStore";
import { NARROW_QUERY } from "./lib/useMediaQuery";
import { TOUCH_ONLY_QUERY } from "./lib/deviceCapability";
import { matchMediaMock } from "./test/setup";

const idleSession: SessionSnapshot = {
  state: "idle",
  bank: "ckad-mock-01",
  startedAt: "",
  durationSeconds: 7200,
  remainingSeconds: 0,
  endReason: "",
  mode: "exam",
  untimed: false,
};

const readyBoot = {
  state: "ready",
  phase: "ready",
  label: "Environment ready",
  detail: "",
  error: "",
  step: 8,
  totalSteps: 8,
  startedAt: "",
};

const exam = {
  name: "ckad-mock-01",
  title: "CKAD Mock Exam 01",
  durationSeconds: 7200,
  passingScore: 66,
  kubernetesVersion: "1.35",
  questions: [],
};

const noProgress = { attempts: 0, counted: 0, passed: false, weakDomains: [] };
const catalog = {
  active: "ckad-mock-01",
  exams: [
    {
      id: "ckad-mock-01",
      title: "CKAD Mock Exam 01",
      examType: "hands-on",
      available: true,
      progress: noProgress,
    },
    {
      id: "cka-mock-01",
      title: "CKA Mock Exam 01",
      examType: "hands-on",
      available: true,
      progress: noProgress,
    },
  ],
  summary: { attempts: 0, passedCount: 0, trackCount: 6, weakDomains: [] },
};

const freshJob: ControlJob = {
  id: "job-1",
  op: "switch",
  bank: "cka-mock-01",
  startedAt: "2026-07-25T12:00:00Z",
  phase: "",
  phases: [
    { id: "end-session", label: "End session and lock desktop", state: "pending" },
    { id: "recreate-cluster", label: "Recreate Kubernetes cluster", state: "pending" },
  ],
};

const runningStatus: ControlStatus = {
  busy: true,
  job: {
    ...freshJob,
    phase: "recreate-cluster",
    phases: [
      {
        id: "end-session",
        label: "End session and lock desktop",
        state: "done",
        startedAt: "2026-07-25T12:00:00Z",
        finishedAt: "2026-07-25T12:00:02Z",
      },
      {
        id: "recreate-cluster",
        label: "Recreate Kubernetes cluster",
        state: "running",
        startedAt: "2026-07-25T12:00:02Z",
      },
    ],
  },
};

let controlStatus: ControlStatus;
let statusPolls: number;

function stubFetch() {
  statusPolls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), { status });

      if (url.endsWith("/api/control/switch") && init?.method === "POST") {
        return json({ job: freshJob }, 202);
      }
      if (url.endsWith("/api/control/status")) {
        statusPolls++;
        return json(controlStatus);
      }

      if (url.endsWith("/api/me")) return json({ error: "not found" }, 404);
      if (url.endsWith("/api/boot")) return json(readyBoot);
      if (url.endsWith("/api/session")) return json(idleSession);
      if (url.endsWith("/api/exam")) return json(exam);
      if (url.endsWith("/api/catalog")) return json(catalog);
      return json({});
    }),
  );
}

beforeEach(() => {
  controlStatus = { busy: false };
  stubFetch();

  toastStore.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("App control polling", () => {
  test("re-polls immediately when a job starts instead of waiting out the idle timer", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText("Exams", { selector: "h1" });

    await waitFor(() => expect(statusPolls).toBeGreaterThan(0));
    const pollsBeforeSwitch = statusPolls;
    controlStatus = runningStatus;

    // The page title is there before the catalogue has answered.
    const title = await screen.findByRole("heading", { name: "CKA Mock Exam 01" });
    const card = title.closest("article") as HTMLElement;
    await user.click(within(card).getByRole("button", { name: /^Load CKA Mock Exam 01 / }));
    await user.click(screen.getByRole("button", { name: "Load CKA Mock Exam 01" }));

    await waitFor(
      () => {
        const row = screen.getByText("Recreate Kubernetes cluster").closest("li");
        expect(row).toHaveClass("phase-running");
      },
      { timeout: 3_000 },
    );
    expect(statusPolls).toBeGreaterThan(pollsBeforeSwitch);
  });
});

const endedSession: SessionSnapshot = {
  state: "ended",
  bank: "ckad-mock-01",
  startedAt: "2026-07-25T12:00:00Z",
  durationSeconds: 7200,
  remainingSeconds: 0,
  endReason: "submitted",
  mode: "exam",
  untimed: false,
};

const results = {
  percent: 0,
  passed: false,
  earned: 0,
  total: 17,
  passingScore: 66,
  questions: [],
};

describe("App control failures", () => {
  test("tells the user when a control action is refused instead of doing nothing", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });

        if (url.endsWith("/api/control/reset") && init?.method === "POST") {
          return new Response("", { status: 502 });
        }
        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) return json(endedSession);
        if (url.endsWith("/api/results")) return json(results);
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );

    render(<App />);
    const button = await screen.findByRole("button", { name: "New attempt" });
    await user.click(button);
    await user.click(screen.getByRole("button", { name: "Start new attempt" }));

    const alert = await screen.findByText(/control plane/i);
    expect(alert).toBeInTheDocument();
  });

  test("tells the user when the control request itself fails, not just when it resolves ok:false", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });

        if (url.endsWith("/api/control/reset") && init?.method === "POST") {
          throw new TypeError("Failed to fetch");
        }
        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) return json(endedSession);
        if (url.endsWith("/api/results")) return json(results);
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );

    render(<App />);
    const button = await screen.findByRole("button", { name: "New attempt" });
    await user.click(button);
    await user.click(screen.getByRole("button", { name: "Start new attempt" }));

    const alert = await screen.findByText(/control plane/i);
    expect(alert).toBeInTheDocument();
  });

  test("tells the user when the bank switch request itself fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });

        if (url.endsWith("/api/control/switch") && init?.method === "POST") {
          throw new TypeError("Failed to fetch");
        }
        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) return json(idleSession);
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );

    render(<App />);
    const card = (await screen.findByRole("heading", { name: "CKA Mock Exam 01" })).closest(
      "article",
    ) as HTMLElement;
    await user.click(within(card).getByRole("button", { name: /^Load CKA Mock Exam 01 / }));
    await user.click(screen.getByRole("button", { name: "Load CKA Mock Exam 01" }));

    expect(await screen.findByText(/control plane/i)).toBeInTheDocument();

    const confirm = screen.getByRole("button", { name: "Load CKA Mock Exam 01" });
    expect(confirm).toBeInTheDocument();
    await waitFor(() => expect(confirm).not.toBeDisabled());
  });
});

describe("App leaving the results screen", () => {
  const stubEnded = (onReset: () => void) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });

        if (url.endsWith("/api/control/reset") && init?.method === "POST") {
          onReset();
          return json({ ok: true, job: { id: "job-1", op: "reset", bank: "", phases: [] } });
        }
        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) return json(endedSession);
        if (url.endsWith("/api/results")) return json(results);
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );

  afterEach(() => {
    window.location.hash = "";
  });

  test("the menu offers a new attempt, so results are not a dead end", async () => {
    let reset = 0;
    stubEnded(() => { reset += 1; });
    const user = userEvent.setup();

    render(<App />);
    await screen.findByRole("button", { name: "New attempt" });

    await user.click(screen.getByRole("button", { name: "Menu" }));
    const menu = screen.getByRole("group", { name: "Menu" });
    await user.click(within(menu).getByRole("button", { name: "New attempt" }));
    expect(reset).toBe(0);
    await user.click(screen.getByRole("button", { name: "Start new attempt" }));

    await waitFor(() => expect(reset).toBe(1));
  });

  test("the wordmark is not a link on results, because it cannot go anywhere", async () => {
    stubEnded(() => {});

    render(<App />);
    await screen.findByRole("button", { name: "New attempt" });

    expect(screen.queryByRole("link", { name: /kubestronaut/i })).not.toBeInTheDocument();

    const wordmark = screen.getByText(/kubestronaut/i);
    expect(wordmark.closest(".navbar-home-static")).not.toBeNull();
  });

  test("the menu's new attempt also escapes #/results/<qid>, clearing the stale sub-route hash", async () => {
    let reset = 0;
    stubEnded(() => { reset += 1; });
    const user = userEvent.setup();
    window.location.hash = "#/results/q01";

    render(<App />);
    await screen.findByText(/isn't part of this attempt/i);
    expect(screen.queryByRole("button", { name: "New attempt" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Menu" }));
    const menu = screen.getByRole("group", { name: "Menu" });
    await user.click(within(menu).getByRole("button", { name: "New attempt" }));
    expect(reset).toBe(0);
    await user.click(screen.getByRole("button", { name: "Start new attempt" }));

    await waitFor(() => expect(reset).toBe(1));
    expect(window.location.hash).toBe("#/exams");
  });
});

describe("App in a hosted seat, browsing history after an attempt ended", () => {
  const hostedMe = {
    authenticated: true,
    authMode: "github",
    user: { id: "u1", login: "octocat" },
    session: {
      kind: "practical",
      bank: "ckad-mock-01",
      pod: "pod-1",
      state: "ready",
      startedAt: "2026-07-25T12:00:00Z",
      expiresAt: "2026-07-25T14:00:00Z",
      lastSeen: "2026-07-25T12:00:00Z",
    },
  };

  const historyResults = {
    bank: "ckad-mock-01",
    gradedAt: "2026-07-24T12:00:00Z",
    ...results,
  };

  const stubHostedEndedReviewing = () =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });

        if (url.endsWith("/api/me")) return json(hostedMe);
        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) return json(endedSession);
        if (url.endsWith("/api/history/a1")) return json(historyResults);
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );

  afterEach(() => {
    window.location.hash = "";
  });

  test("the wordmark stays a working link out of #/history/<id>, even though the live attempt ended", async () => {
    window.location.hash = "#/history/a1";
    stubHostedEndedReviewing();

    render(<App />);

    // Land on <Review>, not <Score>: the ended attempt must not override the
    // review route.
    await screen.findByText(/this is a record, not a live session/i);
    expect(screen.queryByRole("button", { name: "New attempt" })).not.toBeInTheDocument();

    expect(await screen.findByRole("link", { name: /kubestronaut/i })).toBeInTheDocument();
    expect(screen.queryByText(/kubestronaut/i)?.closest(".navbar-home-static")).toBeNull();
  });
});

describe("App session polling", () => {
  test("warns when the session poll fails after the first success, and withdraws it on recovery", async () => {
    let sessionDown = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });

        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) {
          if (sessionDown) throw new TypeError("Failed to fetch");
          return json(idleSession);
        }
        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );

    render(<App />);
    await screen.findByText("Exams", { selector: "h1" });

    sessionDown = true;
    window.dispatchEvent(new Event("focus"));

    expect(await screen.findByText(/can.t reach the simulator/i)).toBeInTheDocument();

    sessionDown = false;
    window.dispatchEvent(new Event("focus"));
    await waitFor(() =>
      expect(screen.queryByText(/can.t reach the simulator/i)).toBeNull(),
    );
  });
});

describe("App control retry", () => {
  test("retrying a failed job through the overlay also reports failure (handleRetry)", async () => {
    const user = userEvent.setup();
    const failedJob: ControlJob = {
      id: "job-failed-1",
      op: "switch",
      bank: "cka-mock-01",
      startedAt: "2026-07-25T12:00:00Z",
      finishedAt: "2026-07-25T12:00:05Z",
      phase: "recreate-cluster",
      error: "conductor: rebuild failed",
      phases: [
        {
          id: "end-session",
          label: "End session and lock desktop",
          state: "done",
          startedAt: "2026-07-25T12:00:00Z",
          finishedAt: "2026-07-25T12:00:02Z",
        },
        {
          id: "recreate-cluster",
          label: "Recreate Kubernetes cluster",
          state: "failed",
          startedAt: "2026-07-25T12:00:02Z",
          finishedAt: "2026-07-25T12:00:05Z",
        },
      ],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });

        if (url.endsWith("/api/control/switch") && init?.method === "POST") {
          return new Response("", { status: 502 });
        }

        if (url.endsWith("/api/control/status")) {
          return json({ busy: false, lastJob: failedJob });
        }
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) return json(idleSession);
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );

    render(<App />);
    const retryButton = await screen.findByRole("button", { name: "Retry" });
    await user.click(retryButton);

    const alert = await screen.findByText(/control plane/i);
    expect(alert).toBeInTheDocument();
  });
});

describe("App boot gate", () => {
  const bootingBoot = {
    ...readyBoot,
    state: "booting",
    phase: "seed",
    label: "Setting up the exam questions",
    detail: "question 7 of 22",
    step: 7,
  };

  function stubBoot(boot: unknown, session: SessionSnapshot = idleSession) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });
        if (url.endsWith("/api/boot")) return json(boot);
        if (url.endsWith("/api/session")) return json(session);
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );
  }

  test("shows build progress instead of the lobby while the environment is still starting", async () => {
    stubBoot(bootingBoot);
    render(<App />);

    await screen.findByText("Building your exam environment");
    expect(screen.getByText("question 7 of 22")).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: /start/i })).not.toBeInTheDocument();
  });

  test("shows the lobby once the environment reports ready", async () => {
    stubBoot(readyBoot);
    render(<App />);

    await screen.findByText("Exams", { selector: "h1" });
    expect(screen.queryByText("Building your exam environment")).not.toBeInTheDocument();
  });

  test("a running attempt wins over a not-ready environment", async () => {
    stubBoot(bootingBoot, {
      state: "running",
      bank: "ckad-mock-01",
      startedAt: "2026-07-25T12:00:00Z",
      durationSeconds: 7200,
      remainingSeconds: 3600,
      endReason: "",
      mode: "exam",
      untimed: false,
    });
    render(<App />);

    await waitFor(() =>
      expect(screen.queryByText("Building your exam environment")).not.toBeInTheDocument(),
    );
  });

  test("reports a failed boot with its error and a retry", async () => {
    stubBoot({
      ...bootingBoot,
      state: "failed",
      phase: "cni",
      label: "Installing the pod network",
      error: "step failed: kubectl apply -f /opt/sim/calico.yaml (exit 1)",
    });
    render(<App />);

    await screen.findByText("The exam environment failed to start");

    expect(screen.getByText(/calico\.yaml/).closest("details.error-details")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Try building again" })).toBeInTheDocument();
  });
});

describe("App preparing an attempt", () => {
  const preparingSession: SessionSnapshot = {
    ...idleSession,
    preparing: {
      jobId: "job-7",
      mode: "exam",
      questionCount: 16,
      startedAt: "2026-08-02T10:14:03Z",
      seed: "a1b2c3",
    },
  };

  const runningSession: SessionSnapshot = {
    ...idleSession,
    state: "running",
    startedAt: "2026-08-02T10:16:00Z",
    remainingSeconds: 7200,
  };

  const seedJob: ControlJob = {
    id: "job-7",
    op: "seed",
    bank: "ckad-mock-01",
    startedAt: "2026-08-02T10:14:03Z",
    phase: "seed-questions",
    phases: [
      {
        id: "seed-questions",
        label: "Set up the exam questions",
        state: "running",
        detail: "question 3 of 16",
        startedAt: "2026-08-02T10:14:03Z",
      },
    ],
  };

  function stubSessions(queue: SessionSnapshot[]) {
    let served = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });
        if (url.endsWith("/api/control/status")) return json(controlStatus);
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) {
          const next = queue[Math.min(served, queue.length - 1)];
          served++;
          return json(next);
        }
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );
  }

  test("names the seed for what it is, and says the clock is not running", async () => {
    controlStatus = { busy: true, job: seedJob };
    stubSessions([preparingSession]);
    render(<App />);

    await screen.findByText("Setting up your tasks");
    expect(screen.getByText(/clock has not started/)).toBeInTheDocument();
    expect(screen.queryByText("Rebuilding your exam environment")).not.toBeInTheDocument();
  });

  test("routes into the exam when the preparation clears", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    controlStatus = { busy: true, job: seedJob };
    stubSessions([preparingSession, preparingSession, runningSession]);
    render(<App />);

    await screen.findByText("Setting up your tasks");

    expect(await screen.findByRole("timer", {}, { timeout: 4000 })).toBeInTheDocument();
  });

  test("says a failed preparation cost no time", async () => {
    controlStatus = { busy: false };
    stubSessions([{ ...idleSession, prepareError: "seeding q03 failed (exit 1)" }]);
    render(<App />);

    expect(await screen.findByText(/no time was used/)).toBeInTheDocument();
    expect(screen.getByText(/seeding q03 failed/)).toBeInTheDocument();
  });
});

describe("App choosing the exam screen", () => {
  const runningSession: SessionSnapshot = {
    ...idleSession,
    state: "running",
    startedAt: "2026-08-02T10:16:00Z",
    remainingSeconds: 7200,
  };

  const mcqExam = {
    ...exam,
    name: "kcna-mock-01",
    title: "KCNA Mock Exam",
    examType: "mcq",
    questions: [
      { id: "q01", domain: "Kubernetes Fundamentals", multi: false, hintCount: 0 },
    ],
  };

  function stubRunning(examBody: unknown) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });
        if (url.endsWith("/api/me")) return json({ error: "not found" }, 404);
        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) return json(runningSession);
        if (url.endsWith("/api/answers")) return json({});
        if (url.endsWith("/api/exam")) return json(examBody);
        if (url.includes("/api/questions/")) {
          return json({ markdown: "Which one?", options: ["A thing", "Another"] });
        }
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );
  }

  afterEach(() => {
    matchMediaMock([]);
  });

  test("a phone sitting a multiple-choice exam gets the exam, not the gate", async () => {
    matchMediaMock([NARROW_QUERY, TOUCH_ONLY_QUERY]);
    stubRunning(mcqExam);
    render(<App />);

    expect(await screen.findByText("Which one?")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /needs a desktop/i })).toBeNull();
  });

  test("a phone sitting a hands-on exam gets the gate, and can still submit", async () => {
    matchMediaMock([NARROW_QUERY, TOUCH_ONLY_QUERY]);
    stubRunning(exam);
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: /needs a desktop/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit exam" })).toBeInTheDocument();

    expect(screen.getByRole("timer")).toBeInTheDocument();
  });
});

describe("an attempt whose tasks are still being set up", () => {
  const preparingSession: SessionSnapshot = {
    ...idleSession,
    preparing: {
      jobId: "seed-1",
      mode: "exam",
      questionCount: 17,
      startedAt: "2026-07-25T12:00:00Z",
    },
  };

  function stubPreparing() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });

        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/me")) return json({ error: "not found" }, 404);
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) return json(preparingSession);
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );
  }

  beforeEach(() => {
    matchMediaMock([]);
    stubPreparing();
  });

  test("shows the setup screen instead of the lobby, without waiting on the control poll", async () => {
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Setting up your tasks" }),
    ).toBeInTheDocument();
  });

  test("says how many tasks, and that the clock has not started", async () => {
    render(<App />);

    expect(
      await screen.findByText("Preparing your 17 tasks. Your clock has not started."),
    ).toBeInTheDocument();
    expect(screen.getByText(/clock has not started/i)).toBeInTheDocument();
  });

  test("does not offer the exam list underneath it", async () => {
    render(<App />);

    await screen.findByRole("heading", { level: 1, name: "Setting up your tasks" });
    expect(screen.queryByRole("button", { name: /^Choose/ })).toBeNull();
  });
});

describe("App start gate and tab titles", () => {
  const certExam = { ...exam, name: "cka-mock-01", title: "CKA Mock Exam 01", certification: "CKA" };

  const preparingSession: SessionSnapshot = {
    ...idleSession,
    bank: "cka-mock-01",
    preparing: {
      jobId: "job-9",
      mode: "exam",
      questionCount: 16,
      startedAt: "2026-08-02T10:14:03Z",
      durationSeconds: 7200,
      awaitStart: true,
    },
  };

  const readySession: SessionSnapshot = {
    ...preparingSession,
    preparing: { ...preparingSession.preparing!, ready: true, readyAt: "2026-08-02T10:17:03Z" },
  };

  const runningSession: SessionSnapshot = {
    ...idleSession,
    bank: "cka-mock-01",
    state: "running",
    startedAt: new Date().toISOString(),
    remainingSeconds: 3377,
  };

  let sessions: SessionSnapshot[];
  let begins: number;

  function stubGate() {
    begins = 0;
    let served = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status });
        if (url.endsWith("/api/session/begin") && init?.method === "POST") {
          begins++;
          sessions = [runningSession];
          served = 0;
          return json(runningSession);
        }
        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/me")) return json({ error: "not found" }, 404);
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) {
          const next = sessions[Math.min(served, sessions.length - 1)];
          served++;
          return json(next);
        }
        if (url.endsWith("/api/exam")) return json(certExam);
        if (url.endsWith("/api/results")) return json({ state: "grading" }, 202);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );
  }

  function setHidden(hidden: boolean) {
    Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }

  beforeEach(() => {
    matchMediaMock([]);
    localStorage.setItem("sim.tourDone", "1");
    document.title = "kubestronaut-sim";
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    Reflect.deleteProperty(document, "hidden");
    localStorage.removeItem("sim.tourDone");
  });

  test("the lobby is titled for what it is", async () => {
    sessions = [{ ...idleSession, bank: "cka-mock-01" }];
    stubGate();
    render(<App />);

    await waitFor(() => expect(document.title).toBe("Exams · kubestronaut-sim"));
  });

  test("a preparation that finishes waits on the ready screen and does not start the clock", async () => {
    sessions = [preparingSession];
    stubGate();
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Setting up your tasks" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe("Preparing CKA · kubestronaut-sim"));
    sessions = [readySession];

    expect(
      await screen.findByRole(
        "heading",
        { level: 1, name: "Your 16 tasks are ready" },
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe("Ready to start · CKA"));
    expect(screen.queryByRole("timer")).toBeNull();
    expect(begins).toBe(0);
  });

  test("Start the clock begins the attempt, and the tab then counts down", async () => {
    sessions = [readySession];
    stubGate();
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole("button", { name: "Start the clock" }));

    expect(await screen.findByRole("timer")).toBeInTheDocument();
    expect(begins).toBe(1);
    await waitFor(() => expect(document.title).toMatch(/^0:5\d:\d\d · CKA$/));
  });

  test("a hidden tab still learns the environment is ready, and says so in its title", async () => {
    sessions = [preparingSession];
    stubGate();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<App />);

    await screen.findByRole("heading", { level: 1, name: "Setting up your tasks" });
    setHidden(true);
    sessions = [readySession];

    await vi.advanceTimersByTimeAsync(6_000);

    await waitFor(() => expect(document.title).toBe("Ready to start · CKA"));
    expect(begins).toBe(0);
  });

  test("a first-time candidate meets the walkthrough on the ready screen, before any clock", async () => {
    localStorage.removeItem("sim.tourDone");
    sessions = [readySession];
    stubGate();
    render(<App />);

    expect(await screen.findByRole("dialog", { name: "How this exam works" })).toBeInTheDocument();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(begins).toBe(0);
  });

  test("results are titled with the certification", async () => {
    sessions = [{ ...idleSession, bank: "cka-mock-01", state: "ended", endReason: "submitted" }];
    stubGate();
    render(<App />);

    await waitFor(() => expect(document.title).toBe("Results · CKA"));
  });
});

describe("App cancelling a ready hands-on attempt", () => {
  const readySession = {
    ...idleSession,
    bank: "ckad-mock-01",
    preparing: {
      jobId: "job-ready",
      mode: "exam" as const,
      questionCount: 16,
      startedAt: "2026-08-02T10:14:03Z",
      durationSeconds: 7200,
      awaitStart: true,
      ready: true,
    },
  };

  afterEach(() => {
    window.location.hash = "";
  });

  function stub(reset: Array<() => Response>, elsewhere?: { op: string }) {
    const calls: string[] = [];
    let cancelled = false;
    let rebuilding: object | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
        if (method !== "GET") calls.push(`${method} ${url}`);
        if (method === "DELETE") {
          cancelled = true;
          return new Response(null, { status: 204 });
        }
        if (url.endsWith("/api/control/reset")) {
          const answer = reset.shift()!();
          if (answer.status === 202) rebuilding = (await answer.clone().json()).job;
          return answer;
        }
        if (url.endsWith("/api/control/status")) {
          if (rebuilding) return json({ busy: true, job: rebuilding });
          // What another tab started, seen once this one has cancelled.
          if (elsewhere && cancelled) {
            const job = { id: "job-other", bank: "", state: "running", startedAt: "", phases: [] };
            return json({ busy: true, job: { ...job, ...elsewhere } });
          }
          return json({ busy: false });
        }
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) return json(cancelled ? idleSession : readySession);
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );
    return calls;
  }

  const accepted = () =>
    new Response(
      JSON.stringify({
        job: { id: "job-reset", op: "reset", bank: "", state: "running", startedAt: "", phases: [] },
      }),
      { status: 202 },
    );
  const refused = () =>
    new Response(JSON.stringify({ error: "The environment is busy with another change. Try again when it finishes." }), { status: 409 });

  async function cancel() {
    const user = userEvent.setup();
    localStorage.setItem("sim.tourDone", "1");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: strings.cancelAttempt.button }));
    await user.click(screen.getByRole("button", { name: strings.cancelAttempt.confirm }));
    return user;
  }

  test("ends the preparation, then rebuilds and shows the progress", async () => {
    const calls = stub([accepted]);
    await cancel();

    expect(
      await screen.findByRole("dialog", { name: strings.control.resetTitle }),
    ).toBeInTheDocument();
    expect(calls).toEqual(["DELETE /api/session", "POST /api/control/reset"]);
  });

  test("a refused rebuild says why and can be tried again", async () => {
    const calls = stub([refused, accepted]);
    const user = await cancel();

    const dialog = await screen.findByRole("dialog", { name: strings.rebuild.refusedTitle });
    expect(dialog).toHaveTextContent("The environment is busy with another change. Try again when it finishes.");

    await user.click(within(dialog).getByRole("button", { name: strings.rebuild.retry }));

    expect(
      await screen.findByRole("dialog", { name: strings.control.resetTitle }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: strings.rebuild.refusedTitle })).toBeNull();
    expect(calls.filter((c) => c.endsWith("/api/control/reset"))).toHaveLength(2);
  });

  test("a reset another tab already started is shown, not called a failure", async () => {
    stub([refused], { op: "reset" });
    await cancel();

    expect(
      await screen.findByRole("dialog", { name: strings.control.resetTitle }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: strings.rebuild.refusedTitle })).toBeNull();
  });

  test("some other job being in the way is still a refusal", async () => {
    stub([refused], { op: "seed" });
    await cancel();

    expect(
      await screen.findByRole("dialog", { name: strings.rebuild.refusedTitle }),
    ).toBeInTheDocument();
  });

  test("a rebuild that cannot be asked for says so too", async () => {
    stub([
      () => {
        throw new TypeError("Failed to fetch");
      },
    ]);
    const user = await cancel();

    const dialog = await screen.findByRole("dialog", { name: strings.rebuild.refusedTitle });
    expect(dialog).toHaveTextContent("Failed to fetch");
    await user.click(within(dialog).getByRole("button", { name: strings.rebuild.later }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("App and a chunk an upgrade removed", () => {
  test("holds the reload while the clock runs, and no longer once it is gone", async () => {
    const running: SessionSnapshot = {
      ...idleSession,
      state: "running",
      bank: "ckad-mock-01",
      mode: "exam",
      startedAt: new Date().toISOString(),
      durationSeconds: 7200,
      remainingSeconds: 7200,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
        if (url.endsWith("/api/control/status")) return json({ busy: false });
        if (url.endsWith("/api/boot")) return json(readyBoot);
        if (url.endsWith("/api/session")) return json(running);
        if (url.endsWith("/api/exam")) return json(exam);
        if (url.endsWith("/api/catalog")) return json(catalog);
        return json({});
      }),
    );
    localStorage.setItem("sim.tourDone", "1");
    sessionStorage.clear();
    const reload = vi.fn();
    const stop = reloadOnStaleChunk(reload);
    const missingChunk = () => window.dispatchEvent(new Event("vite:preloadError"));

    // At the moment the exam appears, not a tick later: its own panes load
    // their chunks from here on.
    const appears = new MutationObserver(() => {
      if (!screen.queryByRole("button", { name: "Submit exam" })) return;
      appears.disconnect();
      missingChunk();
    });
    appears.observe(document.body, { childList: true, subtree: true });

    const { unmount } = render(<App />);
    await screen.findByRole("button", { name: "Submit exam" });
    missingChunk();
    expect(reload).not.toHaveBeenCalled();

    unmount();
    missingChunk();
    expect(reload).toHaveBeenCalledTimes(1);

    stop();
    sessionStorage.clear();
  });
});
