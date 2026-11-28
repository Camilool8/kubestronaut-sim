import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { APP_VERSION, COURSE_URL } from "../lib/project";
import { InfoDrawer } from "./InfoDrawer";

const LINKS = [
  ["Course", COURSE_URL],
  ["Website", "https://camilool8.github.io/kubestronaut-sim/"],
  ["GitHub", "https://github.com/Camilool8/kubestronaut-sim"],
  ["Docs", "https://github.com/Camilool8/kubestronaut-sim/blob/main/docs/README.md"],
] as const;

describe("InfoDrawer project links", () => {
  it("shows the live course, website, GitHub, docs and the release version", () => {
    render(<InfoDrawer onClose={() => {}} />);

    expect(screen.getByRole("heading", { name: "Project" })).toBeInTheDocument();
    for (const [name, href] of LINKS) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    expect(screen.getByText(`Version ${APP_VERSION}`)).toBeInTheDocument();
    expect(APP_VERSION).toMatch(/^v\d+\.\d+\.\d+$/);
    expect(COURSE_URL).toBe("https://camilool8.github.io/kubestronaut-learn/");
  });
});
