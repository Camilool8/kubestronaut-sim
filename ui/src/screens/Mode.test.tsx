import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Mode } from "./Mode";
import type { CatalogExam, ControlActionResponse, ExamInfo, SessionSnapshot } from "../api";
import { setHostedDeployment } from "../lib/deployment";
import { NARROW_QUERY } from "../lib/useMediaQuery";
import { TOUCH_ONLY_QUERY } from "../lib/deviceCapability";
import { matchMediaMock } from "../test/setup";
import { strings } from "../strings";

const modes = [
  {
    id: "training" as const,
    durationSeconds: 0,
    untimed: true,
    helpAllowed: true,
    gradesPerTask: true,
    recorded: false,
    recommended: false,
  },
  {
    id: "speed" as const,
    durationSeconds: 3600,
    untimed: false,
    helpAllowed: false,
    gradesPerTask: false,
    recorded: true,
    recommended: true,
  },
  {
    id: "exam" as const,
    durationSeconds: 7200,
    untimed: false,
    helpAllowed: false,
    gradesPerTask: false,
    recorded: true,
    recommended: false,
  },
];

const question = (id: string, domain: string) => ({
  id,
  instance: "instance-1",
  domain,
  weight: 5,
  totalPoints: 5,
  hintCount: 0,
});

const ckad: ExamInfo = {
  name: "ckad-mock-01",
  title: "CKAD Mock Exam 01",
  certification: "CKAD",
  examType: "hands-on",
  durationSeconds: 7200,
  passingScore: 66,
  kubernetesVersion: "1.35",
  questionCount: 3,
  questions: [
    question("q01", "Application Design and Build"),
    question("q02", "Application Design and Build"),
    question("q03", "Services and Networking"),
  ],

  domains: [
    { name: "Application Design and Build", weightPct: 20, questionCount: 8 },
    { name: "Services and Networking", weightPct: 20, questionCount: 5 },
    { name: "Observability", weightPct: 15, questionCount: 4 },
  ],
  modes,
};

const twentyQuestions: Pick<ExamInfo, "questions" | "domains"> = {
  questions: [
    ...Array.from({ length: 10 }, (_, i) =>
      question(`d${i}`, "Application Design and Build"),
    ),
    ...Array.from({ length: 6 }, (_, i) => question(`s${i}`, "Services and Networking")),
    ...Array.from({ length: 4 }, (_, i) => question(`o${i}`, "Observability")),
  ],
  domains: [
    { name: "Application Design and Build", weightPct: 50, questionCount: 10 },
    { name: "Services and Networking", weightPct: 30, questionCount: 6 },
    { name: "Observability", weightPct: 20, questionCount: 4 },
  ],
};

// null: the server has no exam loaded, and answers 503.
let exam: ExamInfo | null = ckad;
let catalogStatus = 200;
// Holds back the answer to /api/exam, so the catalog is the first to arrive.
let examGate: Promise<void> | null = null;
let examStatus = 200;
let switchCalls: string[] = [];

const catalogExam = (id: string, certification: string, more: Partial<CatalogExam> = {}) => ({
  id,
  title: `${certification} Mock Exam`,
  certification,
  examType: "hands-on" as const,
  available: true,
  progress: { attempts: 0, counted: 0, passed: false, weakDomains: [] },
  ...more,
});
const catalogExams = [
  catalogExam("ckad-mock-01", "CKAD"),
  catalogExam("kcna-mock", "KCNA", { examType: "mcq" }),
  catalogExam("cks-mock", "CKS", { available: false, comingSoon: true }),
];
let startStatus = 200;
let startCode: string | undefined;
let resets = 0;
let startCalls: string[] = [];

let startBodies: { mode: string; domains?: string[]; awaitStart?: boolean; language?: string }[] = [];
const runningSession: SessionSnapshot = {
  state: "running",
  bank: "ckad-mock-01",
  startedAt: "2026-08-01T10:00:00Z",
  durationSeconds: 7200,
  remainingSeconds: 7200,
  endReason: "",
  mode: "exam",
  untimed: false,
};

function mockApi() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/exam/tips")) {
        return new Response(JSON.stringify({ markdown: "## Set the terminal up\n\nalias." }), {
          status: 200,
        });
      }
      if (url.endsWith("/api/exam")) {
        if (examGate) await examGate;
        if (examStatus !== 200) {
          return new Response(JSON.stringify({ error: "restarting" }), { status: examStatus });
        }
        return exam
          ? new Response(JSON.stringify(exam), { status: 200 })
          : new Response(JSON.stringify({ error: "no exam is loaded yet" }), { status: 503 });
      }
      if (url.endsWith("/api/catalog")) {
        return new Response(
          JSON.stringify({
            active: exam?.name ?? "",
            exams: catalogExams,
            summary: { attempts: 0, passedCount: 0, trackCount: 6, weakDomains: [] },
          }),
          { status: catalogStatus },
        );
      }
      if (url.endsWith("/api/control/switch") && init?.method === "POST") {
        switchCalls.push(JSON.parse(String(init.body)).bank);
        return new Response(JSON.stringify({ job: { id: "job-1" } }), { status: 202 });
      }
      if (url.endsWith("/api/control/reset") && init?.method === "POST") {
        resets += 1;
        return new Response(JSON.stringify({ error: "busy" }), { status: 409 });
      }
      if (url.endsWith("/api/session/start") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { mode: string; domains?: string[]; language?: string };
        startBodies.push(body);
        startCalls.push(body.mode);
        if (startStatus === 409) {
          return new Response(JSON.stringify({ error: "already running", code: startCode }), {
            status: 409,
          });
        }
        if (startStatus === 202) {
          return new Response(
            JSON.stringify({
              state: "preparing",
              jobId: "seed-1",
              mode: body.mode,
              questionCount: 17,
            }),
            { status: 202 },
          );
        }
        return new Response(JSON.stringify(runningSession), { status: 200 });
      }
      if (url.endsWith("/api/session")) {
        return new Response(JSON.stringify(runningSession), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    }),
  );
}

const runStart = async (start: () => Promise<ControlActionResponse>) => {
  await start();
};

const renderMode = (
  onSessionChange = () => {},
  bankId = "ckad-mock-01",
  onPreparing?: () => void,
) =>
  render(
    <Mode
      bankId={bankId}
      catalogVersion={0}
      onControlStart={runStart}
      onSessionChange={onSessionChange}
      onPreparing={onPreparing}
    />,
  );

const cardFor = (label: string) =>
  screen.getByRole("heading", { name: label }).closest("article") as HTMLElement;

beforeEach(() => {
  exam = ckad;
  catalogStatus = 200;
  examGate = null;
  examStatus = 200;
  switchCalls = [];
  startStatus = 200;
  startCalls = [];
  startBodies = [];
  window.history.replaceState(null, "", window.location.pathname);
  mockApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", window.location.pathname);
});

describe("the mode cards", () => {
  test("one card per mode the server offers, with its clock", async () => {
    renderMode();
    await screen.findByRole("heading", { name: "Training" });

    expect(within(cardFor("Training")).getByText("No limit")).toBeInTheDocument();
    expect(within(cardFor("Mastery")).getByText("1 hour")).toBeInTheDocument();
    expect(within(cardFor("Exam")).getByText("2 hours")).toBeInTheDocument();
  });

  test("a shortened clock names the real one; a full one does not", async () => {
    renderMode();
    await screen.findByRole("heading", { name: "Mastery" });

    expect(within(cardFor("Mastery")).getByText("2 hours in Exam mode")).toBeInTheDocument();
    expect(within(cardFor("Exam")).queryByText(/in Exam mode/)).not.toBeInTheDocument();
  });

  test("the capability rows follow the server's flags, and say yes or no in words", async () => {
    renderMode();
    await screen.findByRole("heading", { name: "Training" });

    const training = within(cardFor("Training")).getByRole("list", {
      name: "What this mode allows",
    });

    expect(within(training).getByText("Hints and reference solutions").textContent).toContain(
      "Yes:",
    );
    expect(within(training).getByText("Kept in your history").textContent).toContain("No:");

    const real = within(cardFor("Exam")).getByRole("list", { name: "What this mode allows" });
    expect(within(real).getByText("Hints and reference solutions").textContent).toContain("No:");
    expect(within(real).getByText("Kept in your history").textContent).toContain("Yes:");
  });

  test("exactly one card is recommended, and it says so", async () => {
    renderMode();
    await screen.findByRole("heading", { name: "Mastery" });

    expect(screen.getAllByText("Recommended")).toHaveLength(1);
    expect(within(cardFor("Mastery")).getByText("Recommended")).toBeInTheDocument();
  });

  test("falls back to a full set of cards when the server sends no modes", async () => {
    exam = { ...ckad, modes: undefined };
    renderMode();
    await screen.findByRole("heading", { name: "Training" });

    expect(screen.getByRole("heading", { name: "Mastery" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Exam" })).toBeInTheDocument();
  });
});

describe("starting", () => {
  test("starts the mode whose button was pressed and reports the session up", async () => {
    const user = userEvent.setup();
    const onSessionChange = vi.fn();
    renderMode(onSessionChange);
    await screen.findByRole("heading", { name: "Training" });

    await user.click(screen.getByRole("button", { name: "Start Training" }));
    await waitFor(() => expect(startCalls).toEqual(["training"]));
    await waitFor(() => expect(onSessionChange).toHaveBeenCalledWith(runningSession));
  });

  test("a 409 refetches the authoritative session, and says why the click did nothing", async () => {
    const user = userEvent.setup();
    const onSessionChange = vi.fn();
    startStatus = 409;
    renderMode(onSessionChange);
    await screen.findByRole("heading", { name: "Exam" });

    await user.click(screen.getByRole("button", { name: "Start Exam" }));

    // The refetch is the recovery: a 409 often means the attempt is already
    // running, and the fresh snapshot is what moves this tab onto it.
    await waitFor(() => expect(onSessionChange).toHaveBeenCalledWith(runningSession));

    // But not every 409 is that one. "the cluster still holds an earlier
    // draw" needs the candidate to go and reset, and was swallowed whole.
    expect(await screen.findByText("already running")).toBeInTheDocument();
  });

  test("a refused start unlocks the modes so it can be tried again", async () => {
    const user = userEvent.setup();
    startStatus = 409;
    renderMode();
    await screen.findByRole("heading", { name: "Exam" });

    await user.click(screen.getByRole("button", { name: "Start Exam" }));
    await screen.findByText("already running");

    expect(screen.getByRole("button", { name: "Start Exam" })).toBeEnabled();
  });

  test("a start that only draws the tasks keeps every mode locked", async () => {
    const user = userEvent.setup();
    const onPreparing = vi.fn();
    startStatus = 202;
    renderMode(() => {}, "ckad-mock-01", onPreparing);
    await screen.findByRole("heading", { name: "Exam" });

    await user.click(screen.getByRole("button", { name: "Start Exam" }));

    // The attempt has not begun; the cluster is still being seeded. Re-enabling
    // the buttons here is what made the wait look like nothing had happened.
    await waitFor(() => expect(onPreparing).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /Starting/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Start Training/ })).toBeDisabled();
  });
});

describe("a cluster that still holds another set of questions", () => {
  afterEach(() => {
    startCode = undefined;
  });

  const rebuild = () => screen.queryByRole("button", { name: strings.mode.rebuild });

  test("offers to rebuild the environment, and asks for a reset", async () => {
    const user = userEvent.setup();
    resets = 0;
    startStatus = 409;
    startCode = "environment_needs_reset";
    renderMode();
    await screen.findByRole("heading", { name: "Exam" });
    expect(rebuild()).toBeNull();

    await user.click(screen.getByRole("button", { name: "Start Exam" }));
    await user.click(await screen.findByRole("button", { name: strings.mode.rebuild }));

    await waitFor(() => expect(resets).toBe(1));
    // A refused reset is reported by App; the button is still there to try again.
    expect(rebuild()).toBeEnabled();
  });

  test("is not offered for any other refusal", async () => {
    const user = userEvent.setup();
    startStatus = 409;
    renderMode();
    await screen.findByRole("heading", { name: "Exam" });

    await user.click(screen.getByRole("button", { name: "Start Exam" }));
    await screen.findByText("already running");

    expect(rebuild()).toBeNull();
  });
});

describe("what the exam will ask", () => {
  test("an unpooled bank says the set does not change; a pooled one says it does", async () => {
    renderMode();
    expect(await screen.findByText(/All 3, every attempt/)).toBeInTheDocument();
  });

  test("a pooled bank names the draw and the pool it comes from", async () => {
    exam = { ...ckad, questionCount: 2 };
    renderMode();
    expect(await screen.findByText(/2 picked at random from 3/)).toBeInTheDocument();
  });

  test("a level-mixed bank says so, and one without a mix does not claim it", async () => {
    exam = { ...ckad, questionCount: 2, levelMixed: true };
    const { unmount } = renderMode();
    expect(await screen.findByText(/mixed across three levels/)).toBeInTheDocument();
    unmount();

    exam = { ...ckad, questionCount: 2 };
    renderMode();
    expect(await screen.findByText(/2 picked at random from 3/)).toBeInTheDocument();
    expect(screen.queryByText(/mixed across three levels/)).not.toBeInTheDocument();
  });

  test("the chips come from the declared curriculum, not from the drawn questions", async () => {
    renderMode();
    const chip = await screen.findByRole("button", { name: /Application Design and Build/ });

    expect(chip.textContent).toContain("8");
    expect(chip.textContent).not.toContain("2");

    expect(screen.getByRole("button", { name: /Observability/ })).toBeInTheDocument();
  });

  test("a bank that declares no domains falls back to read-only tags", async () => {
    exam = { ...ckad, domains: undefined };
    renderMode();
    await screen.findByText("Domains in this exam");

    expect(
      screen.queryByRole("group", { name: "Curriculum domains to draw from" }),
    ).not.toBeInTheDocument();
    const design = screen.getByText("Application Design and Build").closest("li") as HTMLElement;
    expect(design.textContent).toContain("2");
  });
});

describe("narrowing the draw", () => {
  test("with nothing chosen it starts a full-curriculum attempt", async () => {
    const user = userEvent.setup();
    renderMode();
    await screen.findByRole("heading", { name: "Exam" });

    expect(screen.getByRole("button", { name: "All domains" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(screen.getByRole("button", { name: "Start Exam" }));

    await waitFor(() => expect(startBodies).toEqual([{ mode: "exam", awaitStart: true }]));
  });

  test("choosing domains sends them, and says the run will not be a pass", async () => {
    const user = userEvent.setup();
    renderMode();
    await user.click(await screen.findByRole("button", { name: /Services and Networking/ }));

    expect(screen.getByText(/never reported as a pass/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All domains" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await user.click(screen.getByRole("button", { name: "Start Exam drill" }));
    await waitFor(() =>
      expect(startBodies).toEqual([{ mode: "exam", domains: ["Services and Networking"], awaitStart: true }]),
    );
  });

  test("the summary counts the narrowed draw, not the whole bank", async () => {
    const user = userEvent.setup();

    exam = { ...ckad, ...twentyQuestions, questionCount: 20 };
    renderMode();
    expect(await screen.findByText(/All 20, every attempt/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Services and Networking/ }));
    expect(screen.getByText("6 of 20, from the domain you picked.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Observability/ }));
    expect(screen.getByText("10 of 20, from the 2 domains you picked.")).toBeInTheDocument();
  });

  test("a pooled bank's declared length still caps the narrowed draw", async () => {
    const user = userEvent.setup();
    exam = { ...ckad, ...twentyQuestions, questionCount: 8 };
    renderMode();

    await user.click(await screen.findByRole("button", { name: /Services and Networking/ }));
    await user.click(screen.getByRole("button", { name: /Observability/ }));
    expect(screen.getByText("8 of 20, from the 2 domains you picked.")).toBeInTheDocument();
  });

  test("the All domains chip clears a filter that was already set", async () => {
    const user = userEvent.setup();
    renderMode();
    await user.click(await screen.findByRole("button", { name: /Observability/ }));
    await user.click(screen.getByRole("button", { name: "All domains" }));

    expect(screen.queryByText(/never reported as a pass/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start Exam" }));
    await waitFor(() => expect(startBodies).toEqual([{ mode: "exam", awaitStart: true }]));
  });
});

describe("a drill deep link", () => {
  test("preselects the domains the route names", async () => {
    window.location.hash = "#/exams/ckad-mock-01/mode?domain=Observability";
    const user = userEvent.setup();
    renderMode();

    const chip = await screen.findByRole("button", { name: /Observability/ });
    expect(chip).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Start Exam drill" }));
    await waitFor(() =>
      expect(startBodies).toEqual([{ mode: "exam", domains: ["Observability"], awaitStart: true }]),
    );
  });

  test("a domain name containing a comma survives the round trip", async () => {
    exam = {
      ...ckad,
      domains: [{ name: "Config, Security", weightPct: 25, questionCount: 6 }],
    };
    const params = new URLSearchParams();
    params.append("domain", "Config, Security");
    window.location.hash = `#/exams/ckad-mock-01/mode?${params.toString()}`;
    const user = userEvent.setup();
    renderMode();

    await user.click(await screen.findByRole("button", { name: "Start Exam drill" }));
    await waitFor(() =>
      expect(startBodies).toEqual([{ mode: "exam", domains: ["Config, Security"], awaitStart: true }]),
    );
  });

  test("a domain this bank does not have is dropped rather than sent", async () => {
    window.location.hash =
      "#/exams/ckad-mock-01/mode?domain=Observability&domain=Cluster+Setup";
    const user = userEvent.setup();
    renderMode();

    await user.click(await screen.findByRole("button", { name: "Start Exam drill" }));
    await waitFor(() =>
      expect(startBodies).toEqual([{ mode: "exam", domains: ["Observability"], awaitStart: true }]),
    );
  });
});

describe("a link to an exam that is not loaded", () => {
  const link = "#/exams/ckad-mock-01/mode?domain=Observability";

  afterEach(() => {
    setHostedDeployment(false);
    matchMediaMock([]);
  });

  test("with nothing loaded, offers to set it up instead of an error", async () => {
    exam = null;
    window.location.hash = link;
    const user = userEvent.setup();
    renderMode();

    expect(
      await screen.findByRole("heading", { level: 1, name: "CKAD isn't loaded yet" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(/builds its Kubernetes cluster/i)).toBeInTheDocument();
    expect(screen.getByText(strings.mode.notLoadedTopic)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Set up CKAD" }));
    await waitFor(() => expect(switchCalls).toEqual(["ckad-mock-01"]));
    expect(window.location.hash).toBe(link);
  });

  test("once it is loaded, opens the modes with the linked topic picked", async () => {
    exam = null;
    window.location.hash = link;
    const { rerender } = renderMode();
    await screen.findByRole("button", { name: "Set up CKAD" });

    exam = ckad;
    rerender(
      <Mode bankId="ckad-mock-01" catalogVersion={1} onControlStart={runStart} onSessionChange={() => {}} />,
    );

    expect(await screen.findByRole("heading", { name: "Training" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Observability/ })).toHaveAttribute("aria-pressed", "true");
  });

  describe("after replacing another exam", () => {
    const kcna: ExamInfo = { ...ckad, name: "kcna-mock", certification: "KCNA", examType: "mcq" };
    const reloaded = (
      <Mode bankId="ckad-mock-01" catalogVersion={1} onControlStart={runStart} onSessionChange={() => {}} />
    );

    // The server already has the new exam while this screen still holds the old one.
    const switched = async () => {
      exam = kcna;
      window.location.hash = link;
      const view = renderMode();
      await screen.findByRole("button", { name: "Load CKAD" });
      exam = ckad;
      return view;
    };

    test("keeps the link when the catalog answers before the exam does", async () => {
      const { rerender } = await switched();
      let open = () => {};
      examGate = new Promise((resolve) => (open = resolve));
      rerender(reloaded);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(window.location.hash).toBe(link);

      open();
      expect(await screen.findByRole("heading", { name: "Training" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Observability/ })).toHaveAttribute("aria-pressed", "true");
    });

    test("offers a retry when the exam does not answer at first", async () => {
      const user = userEvent.setup();
      const { rerender } = await switched();
      examStatus = 503;
      rerender(reloaded);
      const retry = await screen.findByRole("button", { name: strings.exams.catalogRetry });
      expect(window.location.hash).toBe(link);

      examStatus = 200;
      await user.click(retry);
      expect(await screen.findByRole("heading", { name: "Training" })).toBeInTheDocument();
    });
  });

  test("cannot be asked to load twice while a job runs", async () => {
    exam = null;
    render(
      <Mode bankId="ckad-mock-01" catalogVersion={0} busy onControlStart={runStart} onSessionChange={() => {}} />,
    );
    expect(await screen.findByRole("button", { name: "Set up CKAD" })).toBeDisabled();
  });

  test("with another exam loaded, says that loading replaces it", async () => {
    renderMode(() => {}, "kcna-mock");

    expect(await screen.findByRole("button", { name: "Load KCNA" })).toBeInTheDocument();
    expect(screen.getByText(/Only one exam is loaded at a time/)).toBeInTheDocument();
    expect(screen.queryByText(strings.mode.notLoadedTopic)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Start/ })).toBeNull();
    expect(switchCalls).toEqual([]);
  });

  test.each(["cks-mock", "no-such-exam"])("goes to the exam list for %s", async (id) => {
    exam = null;
    renderMode(() => {}, id);
    await waitFor(() => expect(window.location.hash).toBe("#/exams"));
  });

  test("keeps the error when the server cannot be asked at all", async () => {
    exam = null;
    catalogStatus = 500;
    renderMode();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  test("a phone is told the exam needs a desktop, with nothing to load", async () => {
    matchMediaMock([TOUCH_ONLY_QUERY]);
    exam = null;
    renderMode();
    expect(await screen.findByRole("heading", { level: 1, name: /needs a desktop/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /CKAD/ })).toBeNull();
  });

  test("a hosted seat goes back to the exam list, since its exam is fixed", async () => {
    setHostedDeployment(true);
    renderMode(() => {}, "kcna-mock");
    await waitFor(() => expect(window.location.hash).toBe("#/exams"));
    expect(screen.queryByRole("button", { name: "Load KCNA" })).toBeNull();
  });
});

describe("the exam tips opener", () => {
  test("is absent when the bank ships no tips", async () => {
    renderMode();
    await screen.findByRole("heading", { name: "Training" });

    expect(screen.queryByRole("button", { name: strings.tips.open })).not.toBeInTheDocument();
  });

  test("opens the bank's own tips when it does", async () => {
    exam = { ...ckad, hasTips: true };
    const user = userEvent.setup();
    renderMode();

    await user.click(await screen.findByRole("button", { name: strings.tips.open }));

    expect(screen.getByRole("dialog", { name: strings.tips.title })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Set the terminal up" })).toBeInTheDocument();
  });

  test("shares a group with the layout card's opener", async () => {
    exam = { ...ckad, hasTips: true };
    renderMode();

    const tips = await screen.findByRole("button", { name: strings.tips.open });
    const group = tips.closest(".mode-fine-actions") as HTMLElement;
    expect(group).not.toBeNull();
    expect(within(group).getByRole("button", { name: strings.intro.open })).toBeInTheDocument();
  });
});

describe("a device that cannot sit this exam", () => {
  afterEach(() => {
    matchMediaMock([]);
  });

  test("replaces the whole screen rather than greying three cards", async () => {
    matchMediaMock([TOUCH_ONLY_QUERY]);
    renderMode();

    expect(
      await screen.findByRole("heading", { level: 2, name: /needs a desktop/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);

    expect(screen.queryByRole("heading", { name: strings.modes.exam.label })).toBeNull();
    expect(screen.queryByRole("button", { name: /start/i })).toBeNull();
  });

  test("a multiple-choice exam is offered exactly as before", async () => {
    matchMediaMock([TOUCH_ONLY_QUERY]);
    exam = { ...ckad, examType: "mcq" };
    renderMode();

    expect(await screen.findByRole("heading", { name: strings.modes.exam.label })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: /needs a desktop/i })).toBeNull();
  });

  test("a narrowed desktop window still gets the mode cards", async () => {
    matchMediaMock([NARROW_QUERY]);
    renderMode();

    expect(await screen.findByRole("heading", { name: strings.modes.exam.label })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: /needs a desktop/i })).toBeNull();
  });

  test("no attempt can be started from it", async () => {
    matchMediaMock([TOUCH_ONLY_QUERY]);
    renderMode();

    await screen.findByRole("heading", { level: 2, name: /needs a desktop/i });
    expect(startCalls).toEqual([]);
  });
});

describe("what starting will actually do", () => {
  test("a pooled bank warns that the tasks are set up before the clock starts", async () => {
    exam = { ...ckad, questionCount: 2 };
    renderMode();

    expect(await screen.findByText(strings.mode.seedNotice(2))).toBeInTheDocument();
  });

  test("an unpooled bank starts immediately and does not warn", async () => {
    exam = ckad;
    renderMode();
    await screen.findByRole("heading", { name: "Exam" });

    expect(screen.queryByText(/sets them up on the cluster/i)).not.toBeInTheDocument();
  });

  test("a multiple-choice bank has no cluster to set anything up on", async () => {
    exam = { ...ckad, examType: "mcq", questionCount: 2 };
    renderMode();
    await screen.findByRole("heading", { name: "Exam" });

    expect(screen.queryByText(/sets them up on the cluster/i)).not.toBeInTheDocument();
  });
});

describe("choosing a language", () => {
  const mcq: ExamInfo = {
    ...ckad,
    name: "ckne-mock",
    title: "CKNE Theory Practice",
    certification: "CKNE",
    examType: "mcq",
    language: "en",
    translations: ["pt", "ar"],
  };

  test("a bank with translations offers them, the bank's own language pressed", async () => {
    exam = mcq;
    renderMode(() => {}, "ckne-mock");
    const group = await screen.findByRole("group", { name: "Language to sit the exam in" });
    const chips = within(group).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual(["English", "Português", "العربية"]);
    expect(chips[0]).toHaveAttribute("aria-pressed", "true");
    expect(chips[1]).toHaveAttribute("lang", "pt");
  });

  test("theory practice never promises the shape of the real exam", async () => {
    exam = mcq;
    renderMode(() => {}, "ckne-mock");
    await screen.findByRole("heading", { name: "Exam" });
    expect(screen.queryByText(/real exam, with|the day itself|on the day/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/The real exam is hands-on/).length).toBeGreaterThan(0);
  });

  test("a bank without translations shows no language control at all", async () => {
    renderMode();
    await screen.findByRole("heading", { name: "Exam" });
    expect(
      screen.queryByRole("group", { name: "Language to sit the exam in" }),
    ).not.toBeInTheDocument();
  });

  test("picking a translation sends it; the bank's own language sends nothing", async () => {
    exam = mcq;
    const user = userEvent.setup();
    renderMode(() => {}, "ckne-mock");
    await user.click(await screen.findByRole("button", { name: "Português" }));
    await user.click(screen.getByRole("button", { name: "Start Exam" }));
    await waitFor(() => expect(startBodies).toEqual([{ mode: "exam", awaitStart: true, language: "pt" }]));
  });

  test("switching back to the bank's own language drops the field", async () => {
    exam = mcq;
    const user = userEvent.setup();
    renderMode(() => {}, "ckne-mock");
    await user.click(await screen.findByRole("button", { name: "Português" }));
    await user.click(screen.getByRole("button", { name: "English" }));
    await user.click(screen.getByRole("button", { name: "Start Exam" }));
    await waitFor(() => expect(startBodies).toEqual([{ mode: "exam", awaitStart: true }]));
  });
});
