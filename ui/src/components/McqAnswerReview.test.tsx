import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { McqAnswerReview } from "./McqAnswerReview";
import type { QuestionResult } from "../api";

const question: QuestionResult = {
  id: "q02",
  instance: "",
  domain: "Container Orchestration",
  earned: 0,
  total: 1,
  checks: [],
  options: ["El kubelet", "`etcd`"],
  correct: [1],
  selected: [0],
};

describe("McqAnswerReview", () => {
  test("shows the question above the options, marked with its language", async () => {
    render(
      <McqAnswerReview
        question={{ ...question, prompt: "Which one needs **quorum**?", language: "es" }}
      />,
    );

    const bold = await screen.findByText("quorum");
    expect(bold.tagName).toBe("STRONG");
    expect(bold.closest("[lang]")).toHaveAttribute("lang", "es");
    expect(screen.getByText("El kubelet").closest("[lang]")).toHaveAttribute("lang", "es");
    expect(
      bold.compareDocumentPosition(screen.getByRole("list")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  test("a result graded before prompts were kept still reviews", () => {
    const { container } = render(<McqAnswerReview question={question} />);

    expect(screen.getByText("El kubelet")).toBeInTheDocument();
    expect(container.querySelector(".md")).toBeNull();
    expect(container.querySelector("[lang]")).toBeNull();
  });
});
