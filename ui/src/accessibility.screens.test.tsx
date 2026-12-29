import { afterEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "./App";
import { NavBar } from "./components/NavBar";
import { Exams } from "./screens/Exams";
import { Review } from "./screens/Review";
import { BootProgress } from "./screens/BootProgress";
import { HEADER_COMPACT_QUERY } from "./lib/useMediaQuery";
import { matchMediaMock } from "./test/setup";
import { setHostedDeployment } from "./lib/deployment";
import { strings } from "./strings";

afterEach(() => {
  vi.unstubAllGlobals();
  matchMediaMock([]);
  setHostedDeployment(false);
});

const hang = () => vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
const fail = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ error: "dial tcp: refused" }), { status: 502 })),
  );

const h1 = () => screen.getByRole("heading", { level: 1 });
const noop = () => {};
const exams = () => (
  <Exams catalogVersion={0} onControlStart={noop} onBanksLoaded={noop} />
);

function rawErrorIsTuckedAway() {
  const details = document.querySelector("details.error-details") as HTMLDetailsElement;
  expect(details.open).toBe(false);
  expect(details.querySelector("summary")?.textContent).toBe(strings.app.details);
  expect(details.textContent).toContain("dial tcp: refused");
}

describe("every loading and error screen has a main heading", () => {
  test("app start", () => {
    hang();
    render(<App />);
    expect(h1()).toBeTruthy();
    expect(screen.getByText(strings.app.loading)).toBeTruthy();
  });

  test("exam list loading", () => {
    hang();
    render(exams());
    expect(h1()).toHaveTextContent(strings.exams.title);
  });

  test("exam list failed", async () => {
    fail();
    render(exams());
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(h1()).toHaveTextContent(strings.exams.catalogErrorTitle);
    expect(screen.getByText("docker compose ps").tagName).toBe("CODE");
    expect(document.body.textContent).not.toContain("`");
    rawErrorIsTuckedAway();
  });

  test("past attempt loading and failed", async () => {
    fail();
    render(<Review attemptId="a1" questionId={null} />);
    expect(h1()).toBeTruthy();
    await screen.findByRole("alert");
    expect(h1()).toBeTruthy();
  });

  test("a failed boot keeps the raw error under Details", () => {
    render(
      <BootProgress
        onRetry={noop}
        boot={{
          state: "failed",
          phase: "create-cluster",
          label: "",
          detail: "",
          error: "dial tcp: refused",
          step: 3,
          totalSteps: 8,
          startedAt: "",
        }}
      />,
    );
    expect(screen.getByText("docker compose logs k8s-env").tagName).toBe("CODE");
    expect(screen.getByRole("alert")).toHaveTextContent(strings.boot.failedHint(false));
    rawErrorIsTuckedAway();
  });
});

describe("the phone back button", () => {
  test("is named with the words it shows", () => {
    matchMediaMock([HEADER_COMPACT_QUERY]);
    render(<NavBar trail={[{ label: "Exams", to: "/exams" }, { label: "CKAD" }]} />);
    const back = screen.getByRole("button", { name: "CKAD, back to Exams" });
    expect(back).toHaveTextContent("CKAD");
  });
});
