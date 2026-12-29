import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { CodeText } from "./CodeText";
import { strings } from "../strings";

describe("CodeText", () => {
  test.each([
    ["a failed action", strings.control.actionFailed("", false), "docker compose ps conductor"],
    ["a failed history", strings.progress.loadFailed("", false), "docker compose ps facilitator"],
    ["a failed retry", strings.score.retryFailed(false), "docker compose ps"],
    ["no exams", strings.exams.empty(false), "banks"],
  ])("shows the command in %s as code", (_, text, command) => {
    const { container } = render(<CodeText text={text} />);
    expect(screen.getByText(command).tagName).toBe("CODE");
    expect(container.textContent).not.toContain("`");
  });

  test("leaves a lone backtick alone", () => {
    const { container } = render(<CodeText text="a ` b" />);
    expect(container.textContent).toBe("a ` b");
    expect(container.querySelector("code")).toBeNull();
  });
});
