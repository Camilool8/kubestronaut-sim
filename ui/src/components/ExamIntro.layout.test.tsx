import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { ExamIntro } from "./ExamIntro";
import { readThemeCss, ruleBody } from "../test/readCss";
import { strings } from "../strings";

describe("ExamIntro on a short screen", () => {
  test("the walkthrough scrolls and Got it stays outside the scrolling part", () => {
    render(<ExamIntro onClose={() => {}} />);

    const done = screen.getByRole("button", { name: strings.intro.done });
    const body = screen.getByRole("region", { name: strings.intro.title });
    expect(body.contains(done)).toBe(false);
    expect(body.getAttribute("tabindex")).toBe("0");
    expect(document.activeElement).toBe(done);
  });

  test("the dialog is a column whose body is the part that scrolls", async () => {
    const css = await readThemeCss();
    expect(ruleBody(css, ".confirm-dialog.intro-dialog")).toContain("flex-direction: column");
    expect(ruleBody(css, ".intro-scroll")).toContain("overflow-y: auto");
    expect(ruleBody(css, ".intro-scroll")).toContain("min-height: 0");
  });
});
