import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GRADING_POLL_MAX_ATTEMPTS, GRADING_POLL_MS, Score } from "./Score";
import { marksStore } from "../components/marksStore";
import { strings } from "../strings";

const results = {
  bank: "ckad-mock-01",
  gradedAt: "2026-08-01T09:00:00Z",
  percent: 40,
  passed: false,
  earned: 2,
  total: 5,
  passingScore: 66,
  questions: [
    {
      id: "q01",

      title: "Namespaces & quotas",
      instance: "instance-1",
      domain: "Application Environment",
      earned: 2,
      total: 5,

      checks: [
        { name: "10_ns.sh", desc: "Namespace exists", points: 2, earned: 2, passed: true, message: "" },
        { name: "20_quota.sh", desc: "Quota applied", points: 3, earned: 0, passed: false, message: "quota missing" },
        { name: "30_broken.sh", desc: "Labels match", points: 0, earned: 0, passed: false, message: "", skipped: true },
      ],
    },
  ],
};

const modernResults = {
  ...results,
  percent: 74,
  pointsPercent: 71,
  passed: true,
  earned: 12,
  total: 17,
  mode: "speed",
  seed: "7f3a91",
  durationSeconds: 3600,
  elapsedSeconds: 2592,
  domains: [
    {
      domain: "Application Environment",
      earned: 2,
      total: 5,
      weightPct: 25,
      questionCount: 1,
    },
    {
      domain: "Services and Networking",
      earned: 10,
      total: 12,
      weightPct: 75,
      questionCount: 1,
    },
  ],
  questions: [
    {
      ...results.questions[0],
      weightPct: 25,
      verdict: "partial",
      timeSpentSeconds: 521,
      targetSeconds: 360,
    },
    {
      id: "q02",
      title: "Expose a Deployment",
      instance: "instance-1",
      domain: "Services and Networking",
      earned: 10,
      total: 12,
      checks: [],
      weightPct: 75,
      verdict: "partial",
      timeSpentSeconds: 200,
      targetSeconds: 360,
    },
  ],
};

function stubResults(body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/results"))
        return new Response(JSON.stringify(body), { status: 200 });
      if (url.includes("/solution"))
        return new Response(
          JSON.stringify({ id: "q01", markdown: "```yaml\nkind: Pod\n```" }),
          { status: 200 },
        );
      return new Response(JSON.stringify({}), { status: 200 });
    }),
  );
}

beforeEach(() => {
  marksStore.reset();
  stubResults(results);
});

afterEach(() => {
  vi.unstubAllGlobals();

  window.location.hash = "";
});

describe("Score grading wait", () => {
  test("the wait reports elapsed time, and keeps reporting it", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-27T12:00:00.000Z"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ state: "grading" }), { status: 202 })),
    );

    render(<Score onNewAttempt={() => {}} endReason="" />);

    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByText(/elapsed 0\.0s/i)).toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(12_000);
    expect(screen.getByText(/elapsed 12s/i)).toBeInTheDocument();

    vi.useRealTimers();
  });

  test("the wait does not overstate how long grading takes", () => {
    expect(strings.score.gradingBody).toMatch(/well under a minute/i);
    expect(strings.score.gradingBody).not.toMatch(/can take a minute/i);
  });
});

describe("Score grading failures", () => {
  test("a Retry that cannot reach the facilitator brings the failure back, not a permanent 'Grading…'", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/session/end") && init?.method === "POST") {
          throw new TypeError("Failed to fetch");
        }
        if (url.endsWith("/api/results")) {
          return new Response(JSON.stringify({ error: "grader: ssh timeout" }), {
            status: 500,
          });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    await user.click(await screen.findByRole("button", { name: "Retry" }));

    expect(
      await screen.findByText(/grading could not be started again/i),
    ).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByText(/evaluating your exam/i)).not.toBeInTheDocument();
  });

  test("a Retry the facilitator refuses is reported too", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/session/end") && init?.method === "POST") {
          return new Response(JSON.stringify({ error: "no session to end" }), {
            status: 409,
          });
        }
        if (url.endsWith("/api/results")) {
          return new Response(JSON.stringify({ error: "grader: ssh timeout" }), {
            status: 500,
          });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    await user.click(await screen.findByRole("button", { name: "Retry" }));

    expect(await screen.findByText(/no session to end/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("Score results poll", () => {
  test("says a poll could not reach the facilitator instead of rendering the wait as progress", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/results")) throw new TypeError("Failed to fetch");
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    expect(
      await screen.findByText(/still trying to reach the grader/i),
    ).toBeInTheDocument();

    expect(screen.getByText(/evaluating your exam/i)).toBeInTheDocument();
  });

  test("keeps polling after a failed poll, so a recovering facilitator renders the score", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/results")) {
          calls++;
          if (calls === 1) throw new TypeError("Failed to fetch");
          return new Response(JSON.stringify(results), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    expect(
      await screen.findByText(/still trying to reach the grader/i),
    ).toBeInTheDocument();

    await screen.findByText("q01", {}, { timeout: 6_000 });
    expect(screen.queryByText(/still trying to reach the grader/i)).toBeNull();
  }, 10_000);

  test("a grader that never finishes gives up in the end instead of spinning forever", async () => {
    vi.useFakeTimers();
    let polls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/results")) {
          polls++;

          return new Response(JSON.stringify({ state: "grading" }), { status: 202 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    await vi.advanceTimersByTimeAsync(GRADING_POLL_MS * (GRADING_POLL_MAX_ATTEMPTS + 5));

    expect(polls).toBe(GRADING_POLL_MAX_ATTEMPTS);

    // The screen has to say something, and offer a way on.
    expect(
      screen.getByRole("heading", { level: 1, name: strings.score.gradingFailedTitle }),
    ).toBeInTheDocument();
    // A first timeout has never asked for a grade twice, so it must not borrow
    // the retry copy and claim it failed to "grade again".
    expect(document.querySelector(".error-text")).toHaveTextContent(
      strings.score.gradingTimedOut(false).replace(/`/g, ""),
    );
    expect(screen.getByText("docker compose ps").tagName).toBe("CODE");
    expect(document.body.textContent).not.toContain("`");
    expect(screen.queryByText(/grade again/i)).toBeNull();
    expect(screen.getByRole("button", { name: strings.score.retry })).toBeInTheDocument();
    expect(screen.queryByText(/evaluating your exam/i)).toBeNull();

    // And the poll really has stopped: more time buys no more requests.
    await vi.advanceTimersByTimeAsync(GRADING_POLL_MS * 50);
    expect(polls).toBe(GRADING_POLL_MAX_ATTEMPTS);

    vi.useRealTimers();
  }, 20_000);

  test("the ceiling is generous enough for a slow grader, not just a wedged one", () => {
    // A full bank grades in well under a minute; anything that trips this cap
    // has stopped answering, not merely taken its time.
    expect(GRADING_POLL_MS * GRADING_POLL_MAX_ATTEMPTS).toBeGreaterThanOrEqual(5 * 60_000);
  });

  test("the poll pauses in a background tab and resumes when the candidate comes back", async () => {
    vi.useFakeTimers();
    let polls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/results")) {
          polls++;
          return new Response(JSON.stringify({ state: "grading" }), { status: 202 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    await vi.advanceTimersByTimeAsync(GRADING_POLL_MS * 3);
    expect(polls).toBe(4);
    const whileWatching = polls;

    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));

    await vi.advanceTimersByTimeAsync(GRADING_POLL_MS * 20);
    expect(polls).toBe(whileWatching);

    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(polls).toBe(whileWatching + 1);

    await vi.advanceTimersByTimeAsync(GRADING_POLL_MS * 2);
    expect(polls).toBe(whileWatching + 3);

    Reflect.deleteProperty(document, "hidden");
    vi.useRealTimers();
  });
});

describe("Score review rows", () => {
  test("a question's bank title shows beside its ssh-able id", async () => {
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    await screen.findByText("q01");
    expect(screen.getByText("Namespaces & quotas")).toBeInTheDocument();
  });

  test("a skipped check says it never ran instead of posing as a failure", async () => {
    const user = userEvent.setup();
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    await user.click(await screen.findByText("q01"));

    const skippedRow = screen.getByText("Labels match").closest("tr");
    expect(skippedRow).not.toBeNull();
    expect(skippedRow).toHaveTextContent(/not graded/i);
    expect(skippedRow).toHaveTextContent("Skipped:");

    const failedRow = screen.getByText("Quota applied").closest("tr");
    expect(failedRow).toHaveTextContent("Failed:");
    expect(failedRow).toHaveTextContent("quota missing");
  });
});

describe("Score heading", () => {
  test("the verdict is the screen's h1 and carries the threshold it was measured against", async () => {
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    const heading = await screen.findByRole("heading", { level: 1, name: /not passed/i });
    expect(heading).toHaveTextContent("40%");
    expect(heading).toHaveTextContent("66% threshold");
  });

  test("there is exactly one h1 on the scored screen", async () => {
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    await screen.findByRole("heading", { level: 1, name: /not passed/i });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});

describe("Score banner", () => {
  test("the pass mark's label sits under the mark, not in the middle of the bar", async () => {
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    expect(await screen.findByText(strings.score.meterPass(66))).toHaveStyle({ left: "66%" });
  });

  test("names the run, the date and the seed the draw came from", async () => {
    stubResults(modernResults);
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    const eyebrow = await screen.findByText(/ckad-mock-01/);
    expect(eyebrow).toHaveTextContent("Mastery run");

    expect(eyebrow).toHaveTextContent("1 Aug 2026");
    expect(eyebrow).toHaveTextContent("question set code 7f3a91");
  });

  test("renders without a seed, a mode or a clock", async () => {
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    const eyebrow = await screen.findByText(/ckad-mock-01/);
    expect(eyebrow).not.toHaveTextContent("question set code");
    expect(eyebrow).not.toHaveTextContent("run");

    const stat = screen.getByText(strings.score.statPoints).closest(".results-stat");
    expect(stat).toHaveTextContent("2/5");
  });

  test("reports the clock as used-of-total when the attempt recorded one", async () => {
    stubResults(modernResults);
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    await screen.findByRole("heading", { level: 1, name: /passed/i });

    expect(screen.getByText("43:12")).toBeInTheDocument();
    expect(screen.getByText("of 1 hour used")).toBeInTheDocument();
    expect(screen.getByText(/16:48 left out of 1 hour/)).toBeInTheDocument();
  });

  test("explains the weighted score when it differs from the raw one", async () => {
    stubResults(modernResults);
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    expect(await screen.findByText(/raw points come to 71%/i)).toBeInTheDocument();
  });

  test("says nothing about raw points when the two figures agree", async () => {
    stubResults({ ...modernResults, pointsPercent: 74 });
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    await screen.findByRole("heading", { level: 1, name: /passed/i });
    expect(screen.queryByText(/raw points come to/i)).toBeNull();
  });

  test("a filtered draw is never presented as a pass", async () => {
    stubResults({
      ...modernResults,
      domainFilter: ["Services and Networking", "Observability"],
    });
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    const heading = await screen.findByRole("heading", { level: 1, name: /selected domains/i });
    expect(heading).toHaveTextContent("74% on selected domains");
    expect(heading).not.toHaveTextContent(/passed/i);
    expect(
      screen.getByText(/only used questions from Services and Networking, Observability/),
    ).toBeInTheDocument();
    expect(screen.getByText(/no pass or fail here/)).toBeInTheDocument();
  });

  test("a mastery attempt says it is graded like an exam and kept, not that it does not count", async () => {
    stubResults(modernResults);
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    const note = await screen.findByText(/^Mastery attempt:/);
    expect(note).toHaveTextContent(/graded exactly like Exam mode/);
    expect(note).toHaveTextContent(/kept in your history/);
    expect(screen.queryByText(/not a comparable/)).toBeNull();
  });

  test("the pass threshold is spelled out, not only drawn", async () => {
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    expect(await screen.findByText("pass 66%")).toBeInTheDocument();
  });
});

describe("Score sidebar", () => {
  test("names the weak domains to study next", async () => {
    stubResults(modernResults);
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    const next = (await screen.findByText(strings.score.nextTitle)).closest("div");
    expect(next).toHaveTextContent("Application Environment");
  });

  test("the drill control writes the route, then asks for the rebuild", async () => {
    const user = userEvent.setup();
    stubResults(modernResults);
    let reset = 0;
    render(<Score onNewAttempt={() => (reset += 1)} endReason="submitted" />);

    await user.click(await screen.findByRole("button", { name: strings.score.nextDrill }));
    await user.click(screen.getByRole("button", { name: strings.control.newAttemptConfirm }));
    expect(window.location.hash).toContain("/mode?domain=");
    expect(window.location.hash).toContain("Application+Environment");
    expect(reset).toBe(1);
  });

  test("offers no drill on a run that was already filtered", async () => {
    stubResults({ ...modernResults, domainFilter: ["Application Environment, Configuration and Security"] });
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    await screen.findByText(strings.score.nextTitle);
    expect(screen.queryByRole("button", { name: strings.score.nextDrill })).toBeNull();
  });

  test("says so when nothing fell below the threshold", async () => {
    stubResults({
      ...modernResults,
      passingScore: 20,
      questions: [{ ...modernResults.questions[1] }],
      domains: undefined,
    });
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    expect(await screen.findByText(/nothing fell below the threshold/i)).toBeInTheDocument();
  });
});

describe("Score routing to the deep dive", () => {
  test("#/results/<id> opens that task in full instead of the verdicts table", async () => {
    window.location.hash = "#/results/q01";
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    expect(
      await screen.findByRole("heading", { level: 1, name: /namespaces & quotas/i }),
    ).toBeInTheDocument();

    expect(screen.queryByText(strings.score.verdictsTitle)).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  test("an id that is not in this attempt says so rather than blanking", async () => {
    window.location.hash = "#/results/q99";
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    expect(await screen.findByText(strings.explain.unknownTask)).toBeInTheDocument();
  });

  test("the bare #/results fragment is the verdicts table, as it always was", async () => {
    window.location.hash = "#/results";
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    expect(await screen.findByText(strings.score.verdictsTitle)).toBeInTheDocument();
  });

  test("an unrelated fragment renders the results body unchanged", async () => {
    window.location.hash = "#/exams";
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);
    expect(await screen.findByText(strings.score.verdictsTitle)).toBeInTheDocument();
    expect(screen.queryByText(strings.explain.unknownTask)).toBeNull();
  });

  test("a row's link opens the deep dive, and the deep dive gets back", async () => {
    const user = userEvent.setup();
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    await user.click(await screen.findByText("q01"));
    await user.click(screen.getByRole("link", { name: /full explanation/i }));

    expect(
      await screen.findByRole("heading", { level: 1, name: /namespaces & quotas/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: strings.explain.backToResults }));
    expect(await screen.findByText(strings.score.verdictsTitle)).toBeInTheDocument();
  });
});

describe("the exam tips opener", () => {
  function stubWithExam(exam: unknown) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/results"))
          return new Response(JSON.stringify(results), { status: 200 });
        if (url.endsWith("/api/exam/tips"))
          return new Response(JSON.stringify({ markdown: "## Pacing\n\nMove on." }), {
            status: 200,
          });
        if (url.endsWith("/api/exam")) return new Response(JSON.stringify(exam), { status: 200 });
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );
  }

  test("is absent when the bank ships no tips", async () => {
    stubWithExam({ name: "ckad-mock-01" });
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    await screen.findByRole("button", { name: strings.control.newAttempt });
    expect(screen.queryByRole("button", { name: strings.tips.open })).not.toBeInTheDocument();
  });

  test("opens the bank's tips when it does", async () => {
    stubWithExam({ name: "ckad-mock-01", hasTips: true });
    const user = userEvent.setup();
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    await user.click(await screen.findByRole("button", { name: strings.tips.open }));

    expect(screen.getByRole("dialog", { name: strings.tips.title })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Pacing" })).toBeInTheDocument();
  });

  test("a failed exam fetch costs the offer and nothing else", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/results"))
          return new Response(JSON.stringify(results), { status: 200 });
        if (url.endsWith("/api/exam"))
          return new Response(JSON.stringify({ error: "no exam" }), { status: 503 });
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    await screen.findByRole("button", { name: strings.control.newAttempt });
    expect(screen.queryByRole("button", { name: strings.tips.open })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Score new attempt", () => {
  const open = async (mode: "exam" | "training", onNewAttempt: () => void) => {
    stubResults({ ...modernResults, mode });
    const user = userEvent.setup();
    render(<Score onNewAttempt={onNewAttempt} endReason="submitted" mode={mode} />);
    await user.click(await screen.findByRole("button", { name: strings.control.newAttempt }));
    return user;
  };

  test("asks before the review is lost, and Cancel keeps it", async () => {
    const start = vi.fn();
    const user = await open("exam", start);

    const dialog = screen.getByRole("dialog", { name: strings.control.newAttemptTitle });
    expect(dialog).toHaveTextContent(/score stays in Progress/);
    expect(start).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: strings.lobby.cancel }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: strings.control.newAttempt })).toBeEnabled();
  });

  test("starts once confirmed", async () => {
    const start = vi.fn();
    const user = await open("exam", start);
    await user.click(screen.getByRole("button", { name: strings.control.newAttemptConfirm }));
    expect(start).toHaveBeenCalledTimes(1);
  });

  test("does not promise a training score a place in Progress", async () => {
    await open("training", () => {});
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(/not saved in Progress/);
    expect(dialog).not.toHaveTextContent(/score stays/);
  });

  test("the drill shortcut asks too, and does not leave the results first", async () => {
    stubResults(modernResults);
    const user = userEvent.setup();
    const start = vi.fn();
    render(<Score onNewAttempt={start} endReason="submitted" />);

    await user.click(await screen.findByRole("button", { name: strings.score.nextDrill }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(window.location.hash).toBe("");
    await user.click(screen.getByRole("button", { name: strings.control.newAttemptConfirm }));
    expect(start).toHaveBeenCalledTimes(1);
    expect(window.location.hash).not.toBe("");
  });
});

describe("Score wording", () => {
  test("a multiple-choice result is counted in questions", async () => {
    stubResults({
      ...results,
      questions: results.questions.map((q) => ({ ...q, options: ["a", "b"] })),
    });
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    expect(await screen.findByText(/0 of 1 questions fully correct/)).toBeInTheDocument();
    expect(screen.getByText(/1 of 1 questions ·/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d+ of \d+ tasks/);
  });

  test("a failed grading says the work is saved and tucks the raw error away", async () => {
    stubResults({ status: "error" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith("/api/results")
          ? new Response(JSON.stringify({ error: "grader: ssh timeout" }), { status: 500 })
          : new Response(JSON.stringify({}), { status: 200 }),
      ),
    );
    render(<Score onNewAttempt={() => {}} endReason="submitted" />);

    expect(await screen.findByText("Your work is saved. Try grading again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    const details = screen.getByText(/ssh timeout/).closest("details");
    expect(details).not.toBeNull();
    expect(details!.open).toBe(false);
  });
});
