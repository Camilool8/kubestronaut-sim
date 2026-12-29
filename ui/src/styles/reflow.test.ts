import { describe, expect, test } from "vitest";
import { readThemeCss, ruleBody } from "../test/readCss";
import { NARROW_QUERY } from "../lib/useMediaQuery";
import { strings } from "../strings";

describe("large text and small screens", () => {
  test("a multiple-choice question keeps a readable height and the screen scrolls", async () => {
    const css = await readThemeCss();
    expect(ruleBody(css, ".mcq-layout")).toContain("overflow-y: auto");
    expect(ruleBody(css, ".mcq-body")).toContain("min-height: 28rem");
  });

  test("the hands-on screen scrolls instead of squeezing the task away", async () => {
    const css = await readThemeCss();
    expect(ruleBody(css, ".exam-layout")).toContain("overflow-y: auto");
    expect(ruleBody(css, ".exam-body")).toContain("min-height: 28rem");
  });

  test("a screen that is short for its text size stops pinning the question and footer", async () => {
    expect(await readThemeCss()).toMatch(
      /@media \(max-height: 30em\) \{\s*\.mcq-body,\s*\.mcq-pane \{\s*flex: none;\s*min-height: auto;\s*overflow: visible;/,
    );
  });

  test("the exam header wraps rather than cutting Submit off", async () => {
    const css = await readThemeCss();
    const header = ruleBody(css, ".navbar.navbar-exam")!;
    expect(header).toContain("flex-wrap: wrap");
    expect(header).toContain("height: auto");
    expect(header).toContain("min-height: 56px");
  });

  test("the path box wraps at 320px", async () => {
    const css = await readThemeCss();
    expect(ruleBody(css, ".coverage")).toContain("flex-wrap: wrap");
  });

  test("a still pending bar does not look finished", async () => {
    const css = await readThemeCss();
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.top-progress-bar,\s*\.pending-bar-fill \{\s*width: 40%;\s*margin-inline: auto;/,
    );
  });

  test("the desktop notice states the width the gate really uses", () => {
    const narrow = Number(/max-width: (\d+)px/.exec(NARROW_QUERY)![1]);
    expect(strings.mobile.requirements).toContain(`A window at least ${narrow + 1}px wide`);
  });
});
