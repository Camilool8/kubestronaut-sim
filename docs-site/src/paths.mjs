// Where this site lives, and which repository files become which page.
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

export const SITE = "https://camilool8.github.io";
export const BASE = "/kubestronaut-sim/docs";
export const LANDING = `${SITE}/kubestronaut-sim/`;
export const LEARN = "https://camilool8.github.io/kubestronaut-learn/";
export const REPO = "https://github.com/Camilool8/kubestronaut-sim";

// astro is always run from docs-site/.
export const REPO_ROOT = resolve(process.cwd(), "..");

/** Repository-relative Markdown paths that are published. */
export function sources() {
  const docs = readdirSync(resolve(REPO_ROOT, "docs"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => `docs/${f}`);
  return [...docs, "SECURITY.md", "CONTRIBUTING.md"];
}

/** docs/TROUBLESHOOTING.md -> troubleshooting, docs/README.md -> index (the home page). */
export function slugFor(source) {
  if (source === "docs/README.md") return "index";
  return source.split("/").pop().replace(/\.md$/, "").toLowerCase();
}

export function urlFor(slug) {
  return slug === "index" ? `${BASE}/` : `${BASE}/${slug}/`;
}
