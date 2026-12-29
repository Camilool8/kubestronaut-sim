import { afterEach, describe, expect, test, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { McqExam } from "./McqExam";
import { marksStore } from "../components/marksStore";
import { toastStore } from "../components/toastStore";
import { MCQ_COMPACT_QUERY } from "../lib/useMediaQuery";
import { matchMediaMock } from "../test/setup";
import type { SessionSnapshot } from "../api";
import { strings } from "../strings";
import { singleKeyShortcuts } from "../lib/singleKeyShortcuts";

const session: SessionSnapshot = {
  state: "running",
  bank: "kcna-mock",
  startedAt: "2026-07-31T12:00:00Z",
  durationSeconds: 5400,
  remainingSeconds: 5000,
  endReason: "",
  mode: "exam",
  untimed: false,
};

const examJSON = {
  name: "kcna-mock",
  title: "KCNA Mock Exam",
  examType: "mcq",
  durationSeconds: 5400,
  passingScore: 75,
  kubernetesVersion: "1.35",
  questions: [
    { id: "q01", domain: "Kubernetes Fundamentals", weight: 1, totalPoints: 1, hintCount: 0 },
    {
      id: "q02",
      domain: "Container Orchestration",
      weight: 1,
      totalPoints: 1,
      hintCount: 0,
      multi: true,
    },
  ],
};

const q01JSON = {
  id: "q01",
  domain: "Kubernetes Fundamentals",
  markdown: "Which component persists cluster state?",
  options: ["The kubelet", "etcd", "kube-proxy"],
  multi: false,
  optionOrder: undefined as number[] | undefined,
};

const q02JSON = {
  id: "q02",
  domain: "Container Orchestration",
  markdown: "Which are container interface standards? Choose all that apply.",
  options: ["CNI", "systemd", "CRI"],
  multi: true,
};

interface FetchLogEntry {
  url: string;
  method: string;
  body: unknown;
}

function stubFetch(
  stored: Record<string, number[]> = {},
  failPut = false,
  focusStatus = 200,
) {
  const log: FetchLogEntry[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      log.push({ url, method, body });

      if (url.includes("/api/session/focus")) {
        return new Response(focusStatus === 200 ? "{}" : JSON.stringify({ error: "no route" }), {
          status: focusStatus,
        });
      }

      if (method === "PUT" && url.includes("/answer")) {
        if (failPut) {
          return new Response(JSON.stringify({ error: "no attempt is running" }), { status: 409 });
        }
        const id = url.split("/")[3];
        const selected = [...((body as { selected: number[] }).selected)].sort((a, b) => a - b);
        return new Response(JSON.stringify({ id, selected }), { status: 200 });
      }

      const payload = url.includes("/api/exam")
        ? examJSON
        : url.includes("/api/answers")
          ? { answers: stored }
          : url.includes("/api/questions/q02")
            ? q02JSON
            : url.includes("/api/questions/")
              ? q01JSON
              : {};
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  return log;
}

async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: strings.header.menuLabel }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  toastStore.clear();
  marksStore.reset();
  delete q01JSON.optionOrder;

  window.sessionStorage.clear();
});

describe("McqExam answering", () => {
  test("selecting an option PUTs it and marks the tile answered", async () => {
    const log = stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await user.click(await screen.findByRole("radio", { name: /etcd/ }));

    await waitFor(() => {
      const put = log.find((e) => e.method === "PUT" && e.url.endsWith("/answer"));
      expect(put?.url).toBe("/api/questions/q01/answer");
      expect(put?.body).toEqual({ selected: [1] });
    });
    expect(screen.getByRole("radio", { name: /etcd/ })).toBeChecked();
  });

  test("single-answer questions swap the selection instead of stacking it", async () => {
    const log = stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await user.click(await screen.findByRole("radio", { name: /etcd/ }));
    await user.click(screen.getByRole("radio", { name: /kube-proxy/ }));

    await waitFor(() => {
      const puts = log.filter((e) => e.method === "PUT" && e.url.endsWith("/answer"));
      expect(puts).toHaveLength(2);
      expect(puts[1].body).toEqual({ selected: [2] });
    });
    await waitFor(() => expect(screen.getByRole("radio", { name: /kube-proxy/ })).toBeChecked());
    expect(screen.getByRole("radio", { name: /etcd/ })).not.toBeChecked();
  });

  test("single-answer options are radios and multi-select options are checkboxes", async () => {
    stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    // q01 declares multi: false — a radio, which is what makes an answered
    // question unclearable: a second click cannot transition `checked`, so no
    // change event fires and the empty selection is unreachable by construction.
    expect(await screen.findByRole("radio", { name: /etcd/ })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /etcd/ })).toBeNull();

    // q02 declares multi: true — still a checkbox, still accumulating.
    await user.click(screen.getByRole("button", { name: /next question/i }));
    expect(await screen.findByRole("checkbox", { name: /CRI/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /CRI/ })).toBeNull();
  });

  test("multi-select accumulates selections", async () => {
    const log = stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await screen.findByText("Which component persists cluster state?");
    await user.click(screen.getByRole("button", { name: /next question/i }));
    await user.click(await screen.findByRole("checkbox", { name: /CRI/ }));
    await user.click(screen.getByRole("checkbox", { name: /CNI/ }));

    await waitFor(() => {
      const puts = log.filter((e) => e.method === "PUT" && e.url.endsWith("/answer"));
      expect(puts).toHaveLength(2);
      expect(puts[1].url).toBe("/api/questions/q02/answer");
      expect(puts[1].body).toEqual({ selected: [0, 2] });
    });
  });

  test("hydrates stored answers on mount, so a reload resumes", async () => {
    stubFetch({ q01: [1] });
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await waitFor(() =>
      expect(screen.getByRole("radio", { name: /etcd/ })).toBeChecked(),
    );
  });

  test("a reload comes back to the question that was open", async () => {
    stubFetch();
    const user = userEvent.setup();
    const first = render(<McqExam session={session} fetchedAt={0} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");
    await user.click(screen.getByRole("button", { name: /^Next/ }));
    await screen.findByText(/container interface standards/);
    first.unmount();

    render(<McqExam session={session} fetchedAt={0} onSessionChange={() => {}} />);
    expect(await screen.findByText(/container interface standards/)).toBeInTheDocument();
  });

  test("a remembered question that this attempt does not have opens the first one", async () => {
    stubFetch();
    marksStore.setScope(session.startedAt);
    marksStore.setPlace("q99");

    render(<McqExam session={session} fetchedAt={0} onSessionChange={() => {}} />);
    expect(await screen.findByText("Which component persists cluster state?")).toBeInTheDocument();
  });

  test("a failed save reverts the selection and says so", async () => {
    stubFetch({}, true);
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    const option = await screen.findByRole("radio", { name: /etcd/ });
    await user.click(option);

    await waitFor(() => expect(option).not.toBeChecked());
    expect(toastStore.list().length).toBeGreaterThan(0);
  });

  test("submit dialog counts unanswered questions from server state", async () => {
    stubFetch({ q01: [1] });
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await screen.findByText("Which component persists cluster state?");
    await openMenu(user);

    await user.click(screen.getByRole("button", { name: /submit exam/i }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/1 question is unanswered/)).toBeInTheDocument();

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Go to question 2" })).toBeInTheDocument();
    expect(within(dialog).queryByText(/q02/)).not.toBeInTheDocument();
  });

  test("a training attempt submits a session, not an exam", async () => {
    stubFetch();
    const user = userEvent.setup();
    const training: SessionSnapshot = { ...session, mode: "training", untimed: true };
    render(<McqExam session={training} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await screen.findByText("Which component persists cluster state?");

    await openMenu(user);
    expect(screen.queryByRole("button", { name: /submit exam/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /submit session/i }));
    expect(await screen.findByRole("dialog")).toHaveAccessibleName(/training/i);
    expect(screen.queryByText(/cannot be undone/i)).not.toBeInTheDocument();
  });

  test("Submit exam is in the bar on every question, not just the last", async () => {
    stubFetch();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    // q01 is the first of two, so the footer still shows Next here.
    await screen.findByText("Which component persists cluster state?");
    expect(await screen.findByRole("button", { name: "Submit exam" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /next question/i })).toBeInTheDocument();
  });
});

describe("McqExam option order", () => {
  const shown = async () => {
    await screen.findByRole("radio", { name: /etcd/ });
    return screen.getAllByRole("radio").map((r) => r.closest("label")?.textContent);
  };

  test("shows the options in the attempt's order, with the letters in place", async () => {
    q01JSON.optionOrder = [2, 0, 1];
    stubFetch({ q01: [1] });
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    expect(await shown()).toEqual(["AA. kube-proxy", "BB. The kubelet", "CC. etcd"]);
    await waitFor(() => expect(screen.getByRole("radio", { name: /etcd/ })).toBeChecked());
  });

  test("saves the option that was picked, not the place it stood at", async () => {
    q01JSON.optionOrder = [2, 0, 1];
    const log = stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await user.click(await screen.findByRole("radio", { name: /etcd/ }));
    await user.keyboard("a");

    await waitFor(() => {
      const puts = log.filter((e) => e.method === "PUT" && e.url.endsWith("/answer"));
      expect(puts.map((p) => p.body)).toEqual([{ selected: [1] }, { selected: [2] }]);
    });
    expect(screen.getByRole("radio", { name: /kube-proxy/ })).toBeChecked();
  });

  test("an order that does not fit the options is ignored, so none goes missing", async () => {
    q01JSON.optionOrder = [2, 2];
    stubFetch();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    expect(await shown()).toEqual(["AA. The kubelet", "BB. etcd", "CC. kube-proxy"]);
  });
});

describe("McqExam attempt state", () => {
  test("the menu counts answered, flagged and unseen", async () => {
    stubFetch({ q01: [1] });
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");

    await openMenu(user);
    await waitFor(() =>
      expect(screen.getByText(/Answered 1 · Flagged 0 · Unseen 1/)).toBeInTheDocument(),
    );
  });

  test("F flags the question on screen and the tally follows", async () => {
    stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");

    await user.keyboard("f");

    expect(screen.getByRole("button", { name: /mark for review/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await openMenu(user);
    expect(screen.getByText(/Flagged 1/)).toBeInTheDocument();
  });

  test("the question on screen is reported for the server's timing", async () => {
    const log = stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");

    await waitFor(() => {
      const focus = log.filter((e) => e.url === "/api/session/focus");
      expect(focus[focus.length - 1]?.body).toEqual({ question: "q01" });
    });

    await user.click(screen.getByRole("button", { name: /next question/i }));

    await waitFor(() => {
      const focus = log.filter((e) => e.url === "/api/session/focus");
      expect(focus[focus.length - 1]?.body).toEqual({ question: "q02" });
    });
  });

  test("a facilitator with no focus route is a no-op, not a warning", async () => {
    stubFetch({}, false, 404);
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await screen.findByText("Which component persists cluster state?");
    expect(toastStore.list()).toHaveLength(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("with no questions and no practice scoring, the attempt section still has keyboard settings", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/exam")) {
          return new Response(JSON.stringify({ error: "exam failed" }), { status: 500 });
        }
        if (url.includes("/api/answers")) {
          return new Response(JSON.stringify({ answers: {} }), { status: 200 });
        }
        return new Response("{}", { status: 200 });
      }),
    );
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await openMenu(user);
    expect(screen.getByText(strings.header.menuExam)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: strings.focus.keyboardSettings }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: strings.practice.scoreNow })).toBeNull();
  });
});

describe("McqExam navigator", () => {
  async function openNavigator(stored: Record<string, number[]> = {}) {
    stubFetch(stored);
    const user = userEvent.setup();
    const { container } = render(
      <McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />,
    );
    await screen.findByText("Which component persists cluster state?");
    await user.click(screen.getByRole("button", { name: /show all questions/i }));
    const grid = container.querySelector<HTMLElement>("#mcq-jump");
    if (!grid) throw new Error("the navigator did not open");
    return { user, grid: within(grid) };
  }

  test("G opens the navigator with an option focused", async () => {
    stubFetch();
    const user = userEvent.setup();
    const { container } = render(
      <McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />,
    );
    await screen.findByText("Which component persists cluster state?");

    await user.click(screen.getByRole("radio", { name: /etcd/i }));
    expect(document.activeElement?.tagName).toBe("INPUT");

    await user.keyboard("g");
    await waitFor(() => expect(container.querySelector("#mcq-jump")).not.toBeNull());
  });

  test("the tiles are attempt positions, never bank ids", async () => {
    const { grid } = await openNavigator();

    expect(grid.getByRole("button", { name: /^Q1\b/ })).toBeInTheDocument();
    expect(grid.getByRole("button", { name: /^Q2\b/ })).toBeInTheDocument();
    expect(grid.queryByRole("button", { name: /q0\d/ })).toBeNull();
  });

  test("a saved answer is a tile state, because here the UI genuinely knows", async () => {
    const { grid } = await openNavigator({ q01: [1] });
    await waitFor(() =>
      expect(grid.getByRole("button", { name: /^Q1\b/ })).toHaveAccessibleName(/(?<!un)answered/),
    );
    expect(grid.getByRole("button", { name: /^Q2\b/ })).toHaveAccessibleName(/unanswered/);
  });

  test("picking a tile moves the screen to that question", async () => {
    const { user, grid } = await openNavigator();
    await user.click(grid.getByRole("button", { name: /^Q2\b/ }));
    await screen.findByText("Which are container interface standards? Choose all that apply.");
    expect(document.querySelector("#mcq-jump")).toBeNull();
  });

  test("G opens and closes it, the same binding the hands-on panel carries", async () => {
    stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");

    await user.keyboard("g");
    expect(document.querySelector("#mcq-jump")).not.toBeNull();
    await user.keyboard("g");
    expect(document.querySelector("#mcq-jump")).toBeNull();
  });
});

describe("McqExam footer navigation", () => {
  test("Previous is disabled on the first question and steps back from later ones", async () => {
    stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    await screen.findByText("Which component persists cluster state?");
    expect(screen.getByRole("button", { name: /previous question/i })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /next question/i }));
    await screen.findByText("Which are container interface standards? Choose all that apply.");

    await user.click(screen.getByRole("button", { name: /previous question/i }));
    await screen.findByText("Which component persists cluster state?");
  });

  test("the last question's footer shows Submit exam instead of Next, and it opens the confirm dialog", async () => {
    stubFetch();
    const user = userEvent.setup();
    const { container } = render(
      <McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />,
    );

    await screen.findByText("Which component persists cluster state?");
    expect(screen.getByRole("button", { name: /next question/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /next question/i }));
    await screen.findByText("Which are container interface standards? Choose all that apply.");

    expect(screen.queryByRole("button", { name: /next question/i })).not.toBeInTheDocument();

    // The bar's Submit is present on every question (see the "on every
    // question" test above), so scope to the footer to find the one that
    // only appears here, at the end of the paper.
    const footer = within(container.querySelector(".mcq-footer")!);
    const submitButtons = footer.getAllByRole("button", { name: /submit exam/i });
    expect(submitButtons).toHaveLength(1);

    await user.click(submitButtons[0]);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  test("the reassurance line is on screen, not buried in a dialog", async () => {
    stubFetch();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    expect(
      await screen.findByText(/answers save as you go · nothing is graded until submit/i),
    ).toBeInTheDocument();
  });
});

describe("McqExam on a phone", () => {
  afterEach(() => {
    matchMediaMock([]);
  });

  const renderCompact = () => {
    matchMediaMock([MCQ_COMPACT_QUERY]);
    return render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
  };

  test("the bar keeps the clock, and the menu is the same one every screen has", async () => {
    stubFetch();
    renderCompact();
    await screen.findByText(/persists cluster state/);

    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: strings.header.menuLabel })).toBeInTheDocument();

    // Submit is in the bar at every width — that is the point of it being
    // there rather than one layer down in the menu.
    expect(screen.getByRole("button", { name: "Submit exam" })).toBeInTheDocument();
  });

  test("the menu holds the attempt's progress, and no longer its irreversible action", async () => {
    stubFetch({ q01: [1] });
    const user = userEvent.setup();
    renderCompact();
    await screen.findByText(/persists cluster state/);

    await openMenu(user);
    const panel = screen.getByRole("group", { name: strings.header.menuLabel });
    expect(within(panel).getByText(/Answered 1/)).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: /Theme/ })).toBeInTheDocument();

    expect(within(panel).queryByRole("button", { name: "Submit exam" })).toBeNull();
  });

  test("submitting from the bar opens the confirmation", async () => {
    stubFetch();
    const user = userEvent.setup();
    renderCompact();
    await screen.findByText(/persists cluster state/);

    await user.click(screen.getByRole("button", { name: "Submit exam" }));

    expect(await screen.findByRole("dialog", { name: /submit/i })).toBeInTheDocument();
  });

  test("the action bar drops its labels but keeps every accessible name", async () => {
    stubFetch();
    renderCompact();
    await screen.findByText(/persists cluster state/);

    const previous = screen.getByRole("button", { name: /previous/i });
    expect(previous).toBeInTheDocument();
    expect(previous.textContent).not.toMatch(/prev/i);

    expect(screen.getByText("1/2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /question 1 of 2/i })).toBeInTheDocument();
  });

  test("the navigator opens as a modal sheet, not an inline panel", async () => {
    stubFetch();
    const user = userEvent.setup();
    renderCompact();
    await screen.findByText(/persists cluster state/);

    await user.click(screen.getByRole("button", { name: /question 1 of 2/i }));

    const sheet = screen.getByRole("dialog", { name: /questions/i });
    expect(sheet).toHaveAttribute("aria-modal", "true");
    expect(within(sheet).getByRole("button", { name: /^Q1/ })).toBeInTheDocument();
  });

  test("and stays a plain disclosure on a desktop", async () => {
    stubFetch();
    const user = userEvent.setup();
    matchMediaMock([]);
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText(/persists cluster state/);

    await user.click(screen.getByRole("button", { name: /navigator/i }));

    expect(screen.queryByRole("dialog", { name: /questions/i })).toBeNull();
    expect(screen.getByRole("button", { name: /^Q1/ })).toBeInTheDocument();
  });
});

describe("McqExam focus and headings", () => {
  afterEach(() => {
    singleKeyShortcuts.setEnabled(true);
    window.localStorage.clear();
    matchMediaMock([]);
  });

  const renderExam = () =>
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

  test("Next moves focus to the new question's heading instead of dropping it on the body", async () => {
    stubFetch();
    const user = userEvent.setup();
    renderExam();
    await screen.findByText("Which component persists cluster state?");

    await user.click(screen.getByRole("button", { name: /next question/i }));

    const heading = await screen.findByRole("heading", { level: 2, name: "Question 2 of 2" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAttribute("tabindex", "-1");
  });

  test("the bracket keys and a grid pick land on the heading too", async () => {
    stubFetch();
    const user = userEvent.setup();
    renderExam();
    await screen.findByText("Which component persists cluster state?");

    await user.keyboard("]");
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 2, name: "Question 2 of 2" })).toHaveFocus(),
    );

    await user.click(screen.getByRole("button", { name: /show all questions/i }));
    await user.click(within(document.querySelector<HTMLElement>("#mcq-jump")!).getByRole("button", { name: /^Q1\b/ }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 2, name: "Question 1 of 2" })).toHaveFocus(),
    );
    expect(document.body).not.toHaveFocus();
  });

  test("a pick from the phone sheet lands on the heading and gives the page back", async () => {
    stubFetch();
    matchMediaMock([MCQ_COMPACT_QUERY]);
    const user = userEvent.setup();
    const { container } = renderExam();
    await screen.findByText(/persists cluster state/);

    await user.click(screen.getByRole("button", { name: /question 1 of 2/i }));
    const sheet = screen.getByRole("dialog", { name: /questions/i });
    expect(container).toHaveAttribute("inert");

    await user.click(within(sheet).getByRole("button", { name: /^Q2/ }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 2, name: "Question 2 of 2" })).toHaveFocus(),
    );
    expect(container).not.toHaveAttribute("inert");
  });

  test("the screen has one h1, the question is an h2, and the body starts below it", async () => {
    stubFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const payload = url.includes("/api/exam")
          ? examJSON
          : url.includes("/api/answers")
            ? { answers: {} }
            : url.includes("/api/questions/")
              ? { ...q01JSON, markdown: "## Scenario\n\nWhich component persists cluster state?" }
              : {};
        return new Response(JSON.stringify(payload), { status: 200 });
      }),
    );
    renderExam();
    await screen.findByText("Which component persists cluster state?");

    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("KCNA Mock Exam");
    expect(screen.getByRole("heading", { level: 2, name: "Question 1 of 2" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 3, name: "Scenario" })).toBeInTheDocument();
  });

  test("a session poll re-render leaves focus where it was inside the submit dialog", async () => {
    stubFetch();
    const user = userEvent.setup();
    const { rerender } = renderExam();
    await screen.findByText("Which component persists cluster state?");

    await user.click(screen.getAllByRole("button", { name: strings.exam.endAttempt("exam") })[0]);
    const dialog = await screen.findByRole("dialog");
    const end = within(dialog).getByRole("button", { name: strings.exam.endAttempt("exam") });
    end.focus();

    for (let i = 1; i <= 3; i++) {
      rerender(
        <McqExam session={session} fetchedAt={Date.now() + i * 10_000} onSessionChange={() => {}} />,
      );
    }
    expect(end).toHaveFocus();
  });

  test("with single-key shortcuts off, F, G and the brackets do nothing and their hints go", async () => {
    stubFetch();
    singleKeyShortcuts.setEnabled(false);
    const user = userEvent.setup();
    const { container } = renderExam();
    await screen.findByText("Which component persists cluster state?");

    expect(container.querySelector(".key-hint")).toBeNull();

    await user.keyboard("]");
    await user.keyboard("g");
    await user.keyboard("f");

    expect(screen.getByRole("heading", { level: 2, name: "Question 1 of 2" })).toBeInTheDocument();
    expect(document.querySelector("#mcq-jump")).toBeNull();
    expect(screen.getByRole("button", { name: strings.questionPanel.mark })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  test("the switch lives in the menu's keyboard settings and is remembered", async () => {
    stubFetch();
    const user = userEvent.setup();
    renderExam();
    await screen.findByText("Which component persists cluster state?");

    await openMenu(user);
    await user.click(screen.getByRole("button", { name: strings.focus.keyboardSettings }));
    const toggle = screen.getByRole("checkbox", { name: strings.focus.singleKeysToggle });
    expect(toggle).toBeChecked();

    await user.click(toggle);
    expect(singleKeyShortcuts.enabled).toBe(false);
    expect(window.localStorage.getItem("sim.singleKeyShortcuts")).toBe("false");
  });
});

describe("McqExam keyboard and review", () => {
  const putsFor = (log: FetchLogEntry[]) =>
    log.filter((e) => e.method === "PUT" && e.url.includes("/answer"));

  test("a letter key picks that option on the current question", async () => {
    const log = stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");

    await user.keyboard("b");

    await waitFor(() => expect(screen.getByRole("radio", { name: /etcd/i })).toBeChecked());
    expect(putsFor(log).slice(-1)[0]?.body).toEqual({ selected: [1] });
  });

  test("a digit key picks that option too, and a key past the last option does nothing", async () => {
    const log = stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");

    await user.keyboard("3");
    await waitFor(() => expect(screen.getByRole("radio", { name: /kube-proxy/i })).toBeChecked());

    await user.keyboard("4");
    await user.keyboard("d");
    expect(putsFor(log)).toHaveLength(1);
  });

  test("on a select-all question a letter toggles that option", async () => {
    const log = stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");
    await user.keyboard("]");
    await screen.findByText(/container interface standards/);

    await user.keyboard("a");
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /CNI/ })).toBeChecked());
    await user.keyboard("c");
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /CRI/ })).toBeChecked());
    await user.keyboard("a");
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /CNI/ })).not.toBeChecked());
    expect(putsFor(log).slice(-1)[0]?.body).toEqual({ selected: [2] });
  });

  test("a slow reply to an earlier pick does not undo a later one", async () => {
    const log = stubFetch();
    const answer = globalThis.fetch;
    const held: (() => void)[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await answer(input, init);
      if (init?.method === "PUT" && String(input).endsWith("/answer"))
        await new Promise<void>((release) => held.push(release));
      return response;
    });
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");
    await user.keyboard("]");
    await screen.findByText(/container interface standards/);

    await user.keyboard("a");
    await user.keyboard("c");
    await waitFor(() => expect(held).toHaveLength(2));
    await act(async () => held[0]());
    expect(screen.getByRole("checkbox", { name: /CRI/ })).toBeChecked();

    await user.keyboard("a");
    await waitFor(() => expect(held).toHaveLength(3));
    expect(putsFor(log).slice(-1)[0]?.body).toEqual({ selected: [2] });
    await act(async () => held.slice(1).forEach((release) => release()));
    expect(screen.getByRole("checkbox", { name: /CNI/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /CRI/ })).toBeChecked();
  });

  test("F still flags rather than picking a sixth option", async () => {
    const log = stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");

    await user.keyboard("f");
    expect(marksStore.isMarked("q01")).toBe(true);
    expect(putsFor(log)).toHaveLength(0);
  });

  test("answer keys stay out of the way while the question grid is open", async () => {
    const log = stubFetch();
    const user = userEvent.setup();
    const { container } = render(
      <McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />,
    );
    await screen.findByText("Which component persists cluster state?");

    await user.keyboard("g");
    await waitFor(() => expect(container.querySelector("#mcq-jump")).not.toBeNull());
    await user.keyboard("a");
    expect(putsFor(log)).toHaveLength(0);
  });

  test("? opens a shortcut sheet that lists the answer keys and no desktop section", async () => {
    stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");

    await user.keyboard("?");

    const sheet = await screen.findByRole("dialog", { name: strings.keyboard.helpTitle });
    expect(within(sheet).getByText(/Pick that answer/)).toBeInTheDocument();
    expect(within(sheet).queryByText(strings.keyboard.helpDesktop)).toBeNull();
  });

  test("the bar says how many are answered, as text a screen reader can reach", async () => {
    stubFetch({ q01: [1] });
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);

    const count = await screen.findByText("1 of 2 answered");
    expect(count.closest("[aria-hidden='true']")).toBeNull();
  });

  test("each unanswered question in the submit review is a way back to it", async () => {
    stubFetch({ q01: [1] });
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");
    await openMenu(user);
    await user.click(screen.getByRole("button", { name: /submit exam/i }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText(/left on the clock/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Go to question 2" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/container interface standards/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 2, name: "Question 2 of 2" })).toHaveFocus(),
    );
  });
});

describe("McqExam skip link", () => {
  test("is the first stop and moves focus to the question", async () => {
    stubFetch();
    const user = userEvent.setup();
    render(<McqExam session={session} fetchedAt={Date.now()} onSessionChange={() => {}} />);
    await screen.findByText("Which component persists cluster state?");

    await user.tab();
    const skip = screen.getByRole("button", { name: strings.mcq.skipToQuestion });
    expect(document.activeElement).toBe(skip);

    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2, name: /question 1 of 2/i }));
  });
});
