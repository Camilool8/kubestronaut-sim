import { describe, expect, it } from "vitest";
import { COURSE_URL, projectLinks } from "./project";

describe("projectLinks", () => {
  it("lists website, GitHub and docs when there is no course", () => {
    expect(projectLinks("").map((l) => [l.id, l.href])).toEqual([
      ["website", "https://camilool8.github.io/kubestronaut-sim/"],
      ["repo", "https://github.com/Camilool8/kubestronaut-sim"],
      ["docs", "https://github.com/Camilool8/kubestronaut-sim/blob/main/docs/README.md"],
    ]);
  });

  it("puts the course first once it exists", () => {
    expect(projectLinks("https://example.org/learn/")[0]).toEqual({
      id: "course",
      label: "Course",
      href: "https://example.org/learn/",
    });
  });

  it("publishes the live course URL", () => {
    expect(COURSE_URL).toBe("https://camilool8.github.io/kubestronaut-learn/");
    expect(projectLinks(COURSE_URL)[0]).toEqual({
      id: "course",
      label: "Course",
      href: COURSE_URL,
    });
  });
});
